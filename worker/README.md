# myleet worker

The myleet backend: one Cloudflare Worker written in Rust ([workers-rs]). It serves
the Astro site's static files from `../web/dist`, and handles `/api/*`:

- accounts: sign in with GitHub, Google, a 6-digit code sent by email or an optional
  password, linked into one account by verified email
- sessions you can list and revoke, settings, account export and deletion
- LeetCode problem statements, fetched once and cached in KV
- progress sync: one versioned D1 row per user holding `events.jsonl` and the Notes
  reader's highlights
- opt-in public profiles for shareable progress cards
- the learner's computed plan and a private calendar feed (ICS) of it
- "I was asked this" reports: `POST /api/reports` adds or removes one, and
  `GET /api/reports?problem=<id>` returns per-company counts once 3 learners agree

It is a separate crate with its own `[workspace]`, so the root workspace does not
build it. Only `src/api.rs` uses the Workers runtime; everything else is plain Rust
with native unit tests.

## Layout

| Path               | What it holds                                                       |
| ------------------ | ------------------------------------------------------------------- |
| `src/api.rs`       | Routing, D1, KV and outbound fetches (wasm32 only)                  |
| `src/account.rs`   | Email and username rules, settings, account linking, public summary |
| `src/oauth.rs`     | GitHub and Google OAuth URLs, token exchange, profile parsing       |
| `src/magic.rs`     | Sign-in and sign-up email, rate-limit counters                      |
| `src/code.rs`      | One-time email codes: generation, hashing, tries and expiry         |
| `src/password.rs`  | Password hash format, length rules, attempt limits                  |
| `src/session.rs`   | Session tokens, cookies, CSRF origin check                          |
| `src/statement.rs` | LeetCode GraphQL reply to markdown, premium detection               |
| `src/sync.rs`      | Progress upload validation and version conflicts                    |
| `src/calendar.rs`  | Plan upload validation, feed tokens, subscribe links, ICS body      |
| `src/calsync.rs`   | Two-way sync: sealed tokens, event map, diff, moves and skips       |
| `src/gcal.rs`      | Google Calendar OAuth, event and free/busy request and reply shapes |
| `src/reports.rs`   | Interview report validation and the 3-reporter threshold            |
| `src/moved.rs`     | Moving off workers.dev: sign-in forwards and progress hand-off      |
| `build.rs`         | Bakes the company slugs from `../playlists` into the Worker         |
| `migrations/`      | D1 schema, applied with `wrangler d1 migrations apply`              |
| `wrangler.jsonc`   | Worker config: bindings, public vars, static assets                 |

## Tooling

Run everything inside the repo's dev shell (`devenv shell`), which has Rust with the
`wasm32-unknown-unknown` target and Bun. JS tooling uses Bun; wrangler is a pinned
dev dependency:

```sh
cd worker
bun install
```

`wrangler` builds the wasm with [`worker-build`], which the devenv shell provides from
nixpkgs. Its version has to match the `worker` crate in `Cargo.lock` (0.9.0). Outside
devenv, install that version yourself, for example:

```sh
cargo install --locked worker-build@0.9.0
```

## One-time setup

Do these once before the first deploy. All `wrangler` commands below need you to be
logged in (`bunx wrangler login`).

1. **Create the D1 database** and put its id in `wrangler.jsonc` (`database_id`):

   ```sh
   bunx wrangler d1 create myleet
   ```

2. **Create the KV namespace** and put its id in `wrangler.jsonc` (`kv_namespaces.id`):

   ```sh
   bunx wrangler kv namespace create STATEMENTS
   ```

3. **Apply the schema:**

   ```sh
   bun run migrate          # remote
   bun run migrate:local    # local dev database
   ```

4. **Set `SITE_ORIGIN`** in `wrangler.jsonc` to the site's origin, for example
   `https://myleet.dev` (scheme and host, no trailing slash). OAuth callbacks, magic
   links, CORS and the CSRF check all use it. The domain has to be a zone in the same
   Cloudflare account as the Worker: `routes` in `wrangler.jsonc` attaches it as a custom
   domain on deploy, and Cloudflare issues its certificate.

5. **Register a GitHub OAuth app** at GitHub, Settings, Developer settings, OAuth Apps,
   New OAuth App:

   - Homepage URL: `SITE_ORIGIN`
   - Authorization callback URL: `SITE_ORIGIN/api/auth/github/callback`

   Put the client id in `GITHUB_CLIENT_ID` and generate a client secret.

6. **Create a Google OAuth client** in Google Cloud Console, APIs & Services:
   configure the OAuth consent screen (scopes `openid`, `email`, `profile`), then
   Credentials, Create credentials, OAuth client ID, type Web application:

   - Authorized JavaScript origin: `SITE_ORIGIN`
   - Authorized redirect URIs: `SITE_ORIGIN/api/auth/google/callback` (sign-in) and
     `SITE_ORIGIN/api/calendar/google/callback` (Google Calendar sync)

   Put the client id in `GOOGLE_CLIENT_ID`. For calendar sync, also enable the Google
   Calendar API in the same project and add the scopes
   `https://www.googleapis.com/auth/calendar.app.created` and
   `https://www.googleapis.com/auth/calendar.freebusy` to the consent screen. Both are
   sensitive scopes: until Google verifies the app, people connecting see an
   "unverified app" warning and the project is capped at 100 users.

7. **Set up Resend** for sign-in code email: add and verify your sending domain at
   [resend.com](https://resend.com), create an API key with sending access, and set
   `EMAIL_FROM` in `wrangler.jsonc` to an address on that domain, for example
   `myleet <noreply@myleet.dev>`.

8. **Set the secrets.** Each command prompts for the value; secrets never go in the
   repo:

   ```sh
   bunx wrangler secret put GITHUB_CLIENT_SECRET
   bunx wrangler secret put GOOGLE_CLIENT_SECRET
   bunx wrangler secret put RESEND_API_KEY
   bunx wrangler secret put FEEDBACK_TO
   openssl rand -base64 32 | bunx wrangler secret put CALENDAR_TOKEN_KEY
   ```

   `CALENDAR_TOKEN_KEY` seals Google Calendar refresh tokens at rest. Changing it
   disconnects everyone's Google Calendar, so set it once.

### Config reference

| Name                   | Kind       | Purpose                                   |
| ---------------------- | ---------- | ----------------------------------------- |
| `SITE_ORIGIN`          | var        | Site origin: redirects, CORS, CSRF check  |
| `GITHUB_CLIENT_ID`     | var        | GitHub OAuth app client id                |
| `LEETCODE_API_BASE`    | var        | alfa-leetcode-api base URL, tried first   |
| `GOOGLE_CLIENT_ID`     | var        | Google OAuth client id                    |
| `EMAIL_FROM`           | var        | Sender for sign-in code email             |
| `GITHUB_CLIENT_SECRET` | secret     | GitHub OAuth app secret                   |
| `GOOGLE_CLIENT_SECRET` | secret     | Google OAuth client secret                |
| `RESEND_API_KEY`       | secret     | Resend API key                            |
| `FEEDBACK_TO`          | secret     | Optional; where feedback is emailed       |
| `CALENDAR_TOKEN_KEY`   | secret     | Base64 of 32 bytes; seals calendar tokens |
| `DB`                   | D1 binding | Accounts, sessions, settings, progress    |
| `STATEMENTS`           | KV binding | Statement cache and rate-limit counters   |

## Local development

```sh
cp .dev.vars.example .dev.vars   # fill in; gitignored
bun run migrate:local
bun run dev                      # http://localhost:8787
```

`wrangler dev` runs D1 and KV locally, so nothing touches your Cloudflare account. It
serves `../web/dist`, so build the site first (that directory must exist). `just dev`
needs no built site: from the repo root it runs Astro on port 8787 and the Worker on 8788, reloads
both when you edit them, and signs you in as the demo learner. Browsers
accept the `Secure` session cookie on `localhost`. The dev script passes
`--local-upstream localhost:8787` because otherwise wrangler rewrites the browser's `Origin`
header to the `myleet.dev` route, and the Worker refuses every sign-in and sync as cross-site.

### Google and GitHub sign-in on localhost

The Worker builds every OAuth redirect from `SITE_ORIGIN`, so with
`SITE_ORIGIN=http://localhost:8787` in `.dev.vars` the providers send you back to
`http://localhost:8787/api/auth/<provider>/callback`. The production OAuth apps don't list
that address, so each provider needs one change. The sign-in page shows a provider's
button only once its client id is set, and an empty value in `.dev.vars` hides it.

1. **GitHub.** An OAuth App takes one callback URL, and GitHub refuses a redirect to any
   other host, so the production app can't serve localhost. Register a second app at
   GitHub, Settings, Developer settings, OAuth Apps, New OAuth App, named for example
   "myleet (localhost)":

   - Homepage URL: `http://localhost:8787`
   - Authorization callback URL: `http://localhost:8787/api/auth/github/callback`

   Generate a client secret, then set `GITHUB_CLIENT_ID` and `GITHUB_CLIENT_SECRET` in
   `.dev.vars` to that app's values.

2. **Google.** One OAuth client can list several redirect URIs, and Google allows plain
   `http` for `localhost`, so the production client works. In Google Cloud Console, APIs
   & Services, Credentials, open the web client and add:

   - Authorized JavaScript origin: `http://localhost:8787`
   - Authorized redirect URIs: `http://localhost:8787/api/auth/google/callback` and
     `http://localhost:8787/api/calendar/google/callback` (calendar sync, which local dev
     always offers)

   Set `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` in `.dev.vars`. A separate dev client
   works too if you'd rather keep production's list short. While the consent screen is in
   Testing, only the test users it lists can sign in.

3. **Calendar sync** also needs `CALENDAR_TOKEN_KEY`. Any 32 random bytes will do for
   local dev: `openssl rand -base64 32`.

Restart `just dev` (or `bun run dev`) after editing `.dev.vars`, since wrangler reads it at
startup. Accounts made this way live in the local D1 database, so they never touch
production. Previews don't need their own OAuth apps: they borrow production's callback,
as described below. The demo sign-in is local dev only.

Tests and checks:

```sh
cargo test --manifest-path worker/Cargo.toml
cargo clippy --manifest-path worker/Cargo.toml --all-targets -- -D warnings
cargo clippy --manifest-path worker/Cargo.toml --target wasm32-unknown-unknown -- -D warnings
cargo fmt --manifest-path worker/Cargo.toml --check
```

## Deploy

```sh
bun run deploy
```

This builds the wasm (`worker-build --release`) and uploads the Worker and the
contents of `../web/dist`.

## API reference

Every response is JSON unless noted. Errors are `{"error": "<message>"}`. Requests
that change state (`POST`, `PUT`, `PATCH`, `DELETE`) with an `Origin` header other than
`SITE_ORIGIN` get `403`. CORS is allowed for `SITE_ORIGIN` only, with credentials.
"Signed in" means a valid `__Host-myleet_session` cookie; without one, those
endpoints return `401`.

### Statements

`GET /api/statement?slug=<leetcode-slug>`

```json
{"status": "fetched", "markdown": "Given an array ..."}
```

`status` is `fetched` (fetched now), `cached`, `premium` (LeetCode premium; markdown
is empty), `none` (no such problem) or `offline` (LeetCode failed; try later). A bad
slug is `400`. Results other than `offline` are cached in KV (90 days for statements
and premium, 7 days for `none`), so LeetCode sees at most one request per problem.

### Sign-in

| Endpoint                            | What it does                                                        |
| ----------------------------------- | ------------------------------------------------------------------- |
| `GET /api/auth/providers`           | `{"github", "google", "email"}`: which sign-in methods are set up   |
| `GET /api/auth/github`              | Redirects to GitHub (scope `user:email`)                            |
| `GET /api/auth/github/callback`     | OAuth callback                                                      |
| `GET /api/auth/google`              | Redirects to Google (scopes `openid email profile`)                 |
| `GET /api/auth/google/callback`     | OAuth callback                                                      |
| `GET /api/auth/relay?token=&state=` | Preview only: finishes a GitHub or Google sign-in (see below)       |
| `GET /api/auth/relay/<token>`       | Production only: hands a Preview the relayed profile, once          |
| `POST /api/auth/email`              | Body `{"email": "..."}`. Sends a sign-in code: `202 {"sent": true}` |
| `POST /api/auth/signup`             | Body `{"email", "password"}`. Sends a sign-up code: `202`           |
| `POST /api/auth/code`               | Body `{"email", "code", "purpose"}`. Signs in: `200` and the cookie |
| `POST /api/auth/password`           | Body `{"email", "password"}`. Signs in: `200` and the cookie        |
| `POST /api/auth/logout`             | Revokes this session and clears the cookie: `204`                   |

A successful sign-in redirects to `SITE_ORIGIN/` with the session cookie (30 days). A
failed one redirects to `SITE_ORIGIN/?auth_error=<reason>`, where reason is `denied`
(declined at the provider), `state` (stale or forged callback), `email` (the provider
has no verified email) or `upstream` (provider failed).

On a Preview, GitHub and Google sign-in borrow production's registered callback, since
the providers only accept registered addresses and each Preview has its own. The
Preview sends the browser to the provider with production's callback and a state that
names the Preview. Production exchanges the code, keeps the profile in KV for 120
seconds under a one-time token, and redirects to the Preview's `/api/auth/relay`. The
Preview checks the state against its own cookie, fetches the profile from production
once through the `PRODUCTION` service binding (a plain fetch of myleet.dev from a Preview
times out with Cloudflare error 522), and signs in against the Preview database. Production only redirects to an
address of the form `https://<name>-myleet.anirudhkonidala.workers.dev`. Google
Calendar sync still works on production only.

Accounts link by verified email: signing in with GitHub, Google or an email code for
an address that already has an account adds that sign-in method to it. GitHub
accounts with no verified email cannot sign in.

Email sign-in and sign-up use a 6-digit code that the learner types on the same page.
Its email leads with the code in the subject ("042917 is your myleet code"). Local dev
without Resend prints the code in the `wrangler dev` terminal instead.

- A code comes from `getrandom` by rejection sampling: 32-bit draws at or above
  4,294,000,000 are redrawn, so `x % 1,000,000` has no modulo bias. D1's `email_codes`
  keeps one row per email, keyed by the email's SHA-256, with the code's SHA-256 (bound
  to the email), its purpose (`signin` or `signup`), a sign-up's password hash, a tries
  count and the expiry. Nothing stores the code or a raw email there.
- A code lasts 10 minutes and allows 5 tries. A new request replaces the row, so only
  the latest code works. `POST /api/auth/code` counts the try in the same `UPDATE`
  that reads the row, so parallel guesses can't exceed the limit, then compares in
  constant time. The 5th wrong try deletes the code. A code only works for the purpose
  it was sent for, and only the request that deletes the row signs in, so it works once.
- Every failure (wrong, expired, used up, unknown or the other purpose) is the same
  `400 {"error": "wrong or expired code", "tries_left": n}`. `tries_left` is 0 once only
  a new code will do. It reveals nothing about accounts, since anyone can request a code
  for any address.
- `POST /api/auth/email` and `POST /api/auth/signup` answer the same `202` whether or not
  an account exists. Together they allow 5 emails per address and 20 per IP per hour
  (`429` beyond that).
- The counters live in D1, not KV, because KV is eventually consistent and could let
  guesses from different locations slip past the 5-try limit.

Passwords are optional; GitHub, Google and email codes never need one. Every row in
`users` keeps a verified email, so email sign-up waits for the code:

- `POST /api/auth/signup` checks the password (10 to 128 characters, no other rules),
  hashes it and stores the hash with the code.
- The right code creates the account with that password. Typing it proves the inbox
  and the page that chose the password belong to the same person. If the address
  already has an account, the code only signs in: an existing password is never
  replaced, and an account without one stays without until it is set in Settings.
- `POST /api/auth/password` answers `401 {"error": "wrong email or password"}` for an
  unknown email, an account with no password and a wrong password alike, and hashes in
  every case so the timing doesn't tell them apart. It allows 10 tries per address and
  30 per IP every 15 minutes (`429` beyond that). Success sets the session cookie and
  returns `{"signed_in": true}`; the page then loads `/?signed_in` like the other
  sign-ins.
- Hashes are PBKDF2-HMAC-SHA256 through WebCrypto (`crypto.subtle`), 15,000
  iterations with a random 16-byte salt, stored in `users.password_hash` as
  `pbkdf2-sha256$<iterations>$<salt>$<hash>` (base64). The count is sized for the
  Workers Free plan's 10 ms of CPU per request: 100,000 iterations measured 42 ms on a
  Preview. That is far below OWASP's 600,000, so the per-email and per-IP limits carry
  the defense against guessing. On the Paid plan, raise `password::ITERATIONS`; each hash
  keeps its own count, so older hashes still verify.
- There is no reset flow. A learner who forgets the password signs in with an email code
  and sets a new one in Settings.

### Account

`GET /api/me`

```json
{
  "user": {"id": "9f2c...", "email": "ann@example.com", "username": "ann",
           "display_name": "Ann", "avatar_url": "https://...", "created_at": 1794700000000},
  "providers": ["github", "email"],
  "settings": {"theme": "system", "night_flavor": "mocha", "accent": "mauve",
               "editor_keymap": "vim", "editor_font_size": 14,
               "new_per_day": 3, "interview_date": "2027-02-01",
               "target_companies": ["google"], "reminders": false, "public_profile": false,
               "daily_minutes": 60, "session_minutes": 45,
               "availability": [{"days": ["mon", "tue", "wed", "thu", "fri"], "start": "19:00", "end": "20:30"},
                                {"days": ["sat"], "start": "10:00", "end": "12:00"}],
               "days_off": ["2026-11-26"], "reminder_minutes": 15,
               "weekend_minutes": 120, "day_minutes": {"2026-11-20": 30},
               "moves": [{"from": "2026-11-17", "from_start": "19:00", "to": "2026-11-19",
                          "to_start": "07:00", "minutes": 60}],
               "reminder_time": "19:00", "reminder_lead": 15,
               "quiet_from": "23:00", "quiet_to": "08:00",
               "time_targets": {"easy": 15, "medium": 25, "hard": 40},
               "reduce_motion": false, "editor_ligatures": true, "editor_minimap": false,
               "editor_indent": 4, "editor_format_on_save": true, "editor_run_on_save": false,
               "goal": "newgrad", "plan_started_at": "2026-11-01", "onboarded": true}
}
```

Everything after `reminder_minutes` except `night_flavor` and `accent` is absent until
it is first set, so a device that already has a value keeps it (and uploads it) instead
of taking a default. They are stored in one JSON column (`user_settings.extra`), so
adding another needs no migration.

`PATCH /api/me` takes any subset of
`{"username": "...", "display_name": "..." | null, "settings": {...}}` (settings
fields as above, each optional; `interview_date: null` clears it). It returns the same
body as `GET /api/me`. Validation:

- `username`: 3-30 characters of `a-z 0-9 - _`, starting with a letter or digit,
  not a reserved word (`admin`, `api`, `u`, ...). Taken is `409`.
- `display_name`: up to 60 characters, no control characters; `null` or empty clears.
- `theme`: the theme showing now. `system` (the default, which the web app shows as
  Catppuccin Macchiato), `latte`, `frappe`, `macchiato`, `mocha`, `gruvbox-dark`,
  `gruvbox-light`, `solarized-dark`, `solarized-light`, `tokyo-night`, `tokyo-night-storm`,
  `tokyo-night-moon`, `tokyo-night-day`, `dracula`, `dracula-alucard`, `nord`, `nord-light`,
  `one-dark`, `one-light`, `rose-pine`, `rose-pine-moon`, `rose-pine-dawn`, `kanagawa-wave`,
  `kanagawa-dragon`, `kanagawa-lotus`, `everforest-dark`, `everforest-light`, `gruvbox-dark-hard`, `gruvbox-dark-soft`, `gruvbox-light-hard`, `gruvbox-light-soft`, `everforest-dark-hard`, `everforest-dark-soft`, `everforest-light-hard`, `everforest-light-soft`, `github-dark`, `github-dark-dimmed`, `github-light`, `ayu-dark`, `ayu-mirage`, `ayu-light`, `nightfox`, `duskfox`, `nordfox`, `terafox`, `carbonfox`, `dayfox`, `dawnfox`, `material-oceanic`, `material-darker`, `material-palenight`, `material-deep-ocean`, `material-lighter`, `flexoki-dark`, `flexoki-light`, `night-owl` `light-owl`, `dracula-soft`, `one-dark-darker`, `github-dark-high-contrast`, `github-dark-colorblind`, `github-dark-tritanopia`, `github-light-high-contrast`, `github-light-colorblind` or `github-light-tritanopia`. Legacy
  `light` and `dark` are accepted and read as `latte` and `mocha`. `dark_theme` and
  `light_theme` (same values, absent until set) are the variants the dark and light modes
  remember; the mode is whichever one `theme` is. `night_flavor` (`frappe`, `macchiato` or `mocha`) and `accent`
  (one of `rosewater flamingo pink mauve red maroon peach yellow green teal sky sapphire blue lavender`,
  default `mauve`) are still stored, but the web app no longer changes them. `editor_keymap`: `standard` or `vim`.
  `editor_font_size`: 10-28. `new_per_day`: 0-20. `interview_date`: `YYYY-MM-DD`.
  `target_companies`: up to 40 company slugs (a playlist id without its `NNN_` prefix,
  so `a-z 0-9 - _`).
- Planner: `daily_minutes` 15-600 (default 60), `session_minutes` 15-240 (default 45),
  `availability` up to 21 weekly windows (`days` from `mon`...`sun`, `HH:MM` times,
  start before end, `end` may be `24:00`; empty means "plan around the hour I usually
  practise"), `days_off` up to 366 dates, `reminder_minutes` 0-1440 or `null` for no
  calendar alarm (default 15). These names match `myleet-core`'s planner settings, so
  the client passes `settings` to the wasm `plan()` unchanged.
- Plan overrides: `weekend_minutes` 15-600 or `null` (same as weekdays),
  `day_minutes` up to 100 `YYYY-MM-DD` to 0-600 one-day budgets, `moves` up to 100
  dragged sessions (`from`/`to` dates, `from_start`/`to_start` `HH:MM`, `minutes` 1-1440).
- Browser reminders: `reminders` (on/off), `reminder_time`, `quiet_from`, `quiet_to`
  (`HH:MM`; quiet hours may wrap midnight), `reminder_lead` 0-1440. The calendar alarm
  is `reminder_minutes`.
- Device prefs: `time_targets` (`easy`, `medium`, `hard`, each 1-240 minutes),
  `reduce_motion`, `editor_ligatures`, `editor_minimap`, `editor_indent` (2 or 4),
  `editor_format_on_save`, `editor_run_on_save`; onboarding: `goal` (`internship`,
  `coop`, `newgrad` or `null`), `plan_started_at` (`YYYY-MM-DD` or `null`), `onboarded`.
- The body is at most 64 KB. Unknown fields are `400`.

`POST /api/me/password` with `{"password": "...", "current_password": "..."}` adds or
changes the password: `204`. Within 10 minutes of this session's sign-in it needs no
current password. After that, changing one needs `current_password`, and adding one to
an account without a password needs a fresh sign-in. A refusal is `403` with a `code`:
`current_password` (send it), `wrong_password` or `reauth` (sign in again). It counts
against the same per-address and per-IP limits as password sign-in. `GET /api/me`
reports `"password": true` when one is set; the hash itself never leaves the database.

`GET /api/me/export` downloads `myleet-export.json` with the profile, sign-in methods,
settings (all of the above), sessions, progress (with `notes_json`), the stored plan and the calendar feed's creation time
(never its token).

`DELETE /api/me` deletes the account and every row that belongs to it, then clears
the cookie: `204`.

### Sessions

`GET /api/sessions`

```json
{"sessions": [{"id": "271a...", "created_at": 1794700000000, "expires_at": 1797292000000,
               "user_agent": "Mozilla/5.0 ...", "current": true}]}
```

`DELETE /api/sessions/<id>` revokes one of your sessions: `204`, or `404` if it is
not yours. Revoking the current one also clears the cookie.

### Progress sync

`GET /api/progress`

```json
{"events_jsonl": "{\"t\":...}\n...", "version": 4, "updated_at": 1794700000000,
 "notes_json": "{\"v\":1,\"annotations\":[...],\"reads\":{...}}"}
```

Before the first sync it returns `version: 0`, empty events and `updated_at: null`.
`notes_json` is `null` until a client sends one.

`PUT /api/progress`

```json
{"base_version": 4, "events_jsonl": "...", "notes_json": "{...}",
 "summary": {"streak": 5, "mastered": 12, "solved": 40, "heatmap": {"2026-11-14": 3}}}
```

- `base_version` is the version the client last saw (0 if it has never synced).
- `events_jsonl` replaces the stored events; each non-blank line must be a JSON
  object. At most 1,750,000 bytes (D1 caps a row at 2 MB); larger is `413`.
- `notes_json` is optional: the Notes reader's highlights, margin notes and reading
  progress as one JSON object, `{"v": 1, "annotations": [{"id", "note", "updated", ...}], "reads": {"<note path>": {...}}}`. It shares the row and its version, so a
  sync that carries it is still one row write. The Worker checks the shape (at most
  2,000 annotations with 1-64 character ids and note paths up to 300 characters,
  2,000 reads) and stores it unchanged; at most 150,000 bytes, larger is `413`.
  Leaving it out keeps the stored copy. Deletions are tombstones
  (`"deleted": true`) so a merge never brings a removed highlight back.
- `summary` is optional and powers the public profile. The client computes it
  because it owns the scheduler. Leaving it out keeps the stored summary.

Success is `200 {"version": 5, "updated_at": ...}`. If another device synced first,
the response is `409` with the stored copy, so the client can merge (events by
union, annotations by id keeping the newer `updated`) and retry with the new `version`:

```json
{"error": "stale base_version: merge with current and retry",
 "current": {"events_jsonl": "...", "version": 5, "updated_at": 1794700000000, "notes_json": "..."}}
```

### Public profile

`GET /api/u/<username>` returns a profile only if its owner turned on
`settings.public_profile`; otherwise `404`, the same as for a missing user:

```json
{"username": "ann", "display_name": "Ann", "avatar_url": "https://...",
 "summary": {"streak": 5, "mastered": 12, "solved": 40, "heatmap": {"2026-11-14": 3}},
 "updated_at": 1794700000000}
```

### Plan

The client computes the plan in wasm (`Trainer.plan`) and uploads it so the
calendar feed can serve it while the browser is closed.

`PUT /api/plan` with `{"plan": <plan JSON from Trainer.plan>}` (at most 1 MB; a body
that is not a valid plan is `400`, larger is `413`) answers
`200 {"changed": true, "updated_at": ...}`. An identical plan writes nothing
(`changed: false`). Upload after each sync and whenever the plan changes; once a
day is plenty for the feed.

`GET /api/plan` returns `{"plan": {...} | null, "updated_at": ... | null}`.

### Calendar feed

| Endpoint                        | What it does                                                                            |
| ------------------------------- | --------------------------------------------------------------------------------------- |
| `GET /api/calendar`             | `{"enabled", "created_at", "plan_updated_at"}`                                          |
| `POST /api/calendar/token`      | Creates the feed, or rotates it (the old URL stops at once): `201` with the links below |
| `DELETE /api/calendar/token`    | Revokes the feed: `204`                                                                 |
| `GET /api/calendar/<token>.ics` | The feed. No cookie; the token is the credential                                        |

```json
{"https_url": "https://myleet.dev/api/calendar/<token>.ics",
 "webcal_url": "webcal://myleet.dev/api/calendar/<token>.ics",
 "google_url": "https://calendar.google.com/calendar/r?cid=webcal%3A%2F%2F...",
 "outlook_url": "https://outlook.live.com/calendar/0/addfromweb?url=...&name=myleet%20plan",
 "outlook365_url": "https://outlook.office.com/calendar/0/addfromweb?url=...&name=myleet%20plan",
 "created_at": 1794700000000}
```

- The token is 32 random bytes; D1 stores only its SHA-256, so the URL is shown once,
  in the `POST` reply. To see a URL again the learner rotates, which breaks the old
  subscription. There is no "feed enabled" setting: the feed row is the switch.
- The feed is `text/calendar` with `Cache-Control: private, max-age=3600`: one
  VEVENT per planned session (UTC times, UIDs stable per day and slot so updates
  replace events), a VALARM `reminder_minutes` before each when set, and problem
  titles, reasons and links. No email, username or account id.
- Before the first plan upload it is a valid empty calendar, so subscribing first
  works. Unknown and revoked tokens are `404`.
- Calendar apps refresh subscriptions on their own schedule, typically: Apple
  Calendar at the interval the subscriber picks in its settings, Outlook every
  few hours, Google within 12-24 hours with no manual refresh. `REFRESH-INTERVAL` and
  `X-PUBLISHED-TTL` ask for hourly, but Google ignores both. Google also ignores
  VALARMs in subscribed calendars and uses the calendar's own notification setting.
- Apple Calendar, Outlook and any other app use the feed. Google Calendar has the
  two-way sync below instead.

### Google Calendar sync

| Endpoint                               | What it does                                                                 |
| -------------------------------------- | ---------------------------------------------------------------------------- |
| `GET /api/calendar/google/connect`     | Redirects to Google for the calendar scopes (separate from sign-in)          |
| `GET /api/calendar/google/callback`    | Seals the refresh token, creates the "myleet" calendar, redirects to `/plan` |
| `POST /api/calendar/google/sessions`   | Body `{"sessions": [...]}` from the plan: writes the next 28 days            |
| `GET /api/calendar/google/state`       | `{"moves", "skips", "busy", "busy_complete", "last_synced_at"}`              |
| `POST /api/calendar/google/disconnect` | Deletes the myleet calendar, revokes the grant, drops the row: `204`         |

`GET /api/calendar` also returns `"google": {"connected", "last_synced_at"}`.

- The callback lands on `SITE_ORIGIN/plan?gcal=<outcome>`: `connected`, or `denied`,
  `state`, `scope` (a scope was unticked on the consent screen), `signin` or
  `upstream`.
- Scopes are `calendar.app.created` (only calendars this app creates) and
  `calendar.freebusy` (busy times on the primary calendar, never titles or
  attendees). The refresh token is sealed with AES-256-GCM (fresh random nonce, the
  user id as associated data) in `calendar_links`; it is never logged or returned.
- `sessions` diffs the plan against the event map (session key to event id and the
  times and wording we wrote): insert, patch or delete in the myleet calendar only,
  at most 40 writes per request (`"more": true` means call again). Event ids are
  base32hex of a SHA-256 of the session key, so a retried insert hits `409` and
  patches the event it made. Sessions that have started are never rewritten.
- `state` reads `events.list` with the stored sync token (a full listing again on
  `410`). An event whose times differ from what we wrote is a move, a deleted one is
  a skip; each is reported once. The client applies them as Plan drags and skips,
  re-plans, then sends `sessions`. Busy blocks come from `freeBusy` on `primary` for
  28 days, cached 15 minutes. If any of that answer can't be read, the whole 28 days
  come back busy with `busy_complete: false` and nothing is cached.
- A revoked or expired grant deletes the row, so the page offers Connect again.
- Sync runs when the app opens and when the tab comes back, never while it is
  closed (no `events.watch` push channel or cron).

### Reminders (web push)

Practice reminders reach a device while myleet is closed. The device works out when
its next reminders are and what they say, and uploads only the times. At each time
the cron sends an empty push, and the service worker shows the words it saved on the
device. The server never holds reminder text or anything about the learner, so a
guest can turn reminders on too.

| Endpoint            | What it does                                                                       |
| ------------------- | ---------------------------------------------------------------------------------- |
| `GET /api/push/key` | `{"key": "<base64url>"}`: the public key for `pushManager.subscribe`               |
| `PUT /api/push`     | Body `{"endpoint": "...", "times": [<unix ms>, ...]}`. Replaces the device's times |
| `DELETE /api/push`  | Body `{"endpoint": "..."}`. Forgets the device                                     |

- The endpoint must be `https://` on a known push service (FCM, Mozilla, Apple or
  Windows), so an upload can't make the Worker call anything else. Anything else is
  `400`.
- Times more than 8 days ahead or already past are dropped, and at most 40 are kept.
  A device that stops visiting stops getting reminders a week later.
- A device the server hasn't seen is stored only when it has times to send, and each
  IP can add 30 new devices an hour (`429` after that). Updates to a known device
  aren't counted.
- The VAPID key pair is made the first time it's needed and kept in the `push_keys`
  table, so there's no secret to set. Signed tokens are cached in KV for 6 hours.
- The `*/5 * * * *` cron sends whatever is due, one push per device even if several
  times passed, and drops a time more than 30 minutes late. A `404` or `410` from the
  push service deletes the device. A device with nothing queued that hasn't uploaded
  in 30 days is deleted.

### Daily email digest (designed, not built)

Not implemented; this is the shape when it is:

- Settings: `digest_email: bool` (default off) and `digest_hour: 0-23` local.
- A cron trigger (`[triggers] crons = ["0 * * * *"]`) runs hourly. It selects users
  with the digest on whose local hour (from the plan's `tz`) is `digest_hour` and
  whose stored plan has sessions today, renders today's sessions from the plan
  (same reasons as the feed, links to `/p/<id>`), and sends one Resend email each.
  The query reads `plans` and `user_settings` only; nothing is written except a
  `last_digest_day` column so a retried cron never double-sends.
- Resend's free tier is 3,000 emails a month and 100 a day, shared with sign-in
  code email. That caps the digest at well under 100 daily users; beyond that it
  needs the paid tier or a per-day budget that skips the digest before sign-in mail
  is starved. Phone and desktop reminders already come free through the feed's
  VALARMs.

## Free-tier limits

- **D1 writes (100,000 rows a day).** A sync writes one row; a plan upload writes
  one row and an unchanged plan none. Feed reads write nothing. Sign-in writes one
  session row, plus a user and identity row the first time. Settings and profile
  writes skip unchanged rows. Expired sessions are swept at sign-in and expired
  email codes when a new one is requested, so no cron job is needed.
- **KV writes (1,000 a day).** Each newly cached statement is one write and each
  email code request is two (the rate-limit counters). Cached statements are read,
  not written.
- **Cron.** Reminders run every 5 minutes and the LeetCode poll every 3 hours, as two
  expressions so each gets its own invocation and its own 50 subrequests. A reminder
  run sends at most 40 pushes. A run with nothing due is one indexed D1 read.
- **CPU (10 ms per request).** No password hashing; tokens are SHA-256. The largest
  cost is validating a large progress upload.

[workers-rs]: https://github.com/cloudflare/workers-rs
[`worker-build`]: https://crates.io/crates/worker-build
