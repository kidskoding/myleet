# myleet

## Goal

myleet is personalized preparation for LeetCode and data structures and algorithms, for anyone practicing them, whether or not they have an interview booked. Each learner's plan adapts to their strengths and weaknesses through a skill model fed by the diagnostic, their solves and their LeetCode history. Learners can shape it further with upcoming interviews, dream companies they want to crack, topics they want to focus on, or a no-deadline routine for staying sharp. Interviews are one reason to practice, never a requirement, so copy should never assume the reader has one.

Company practice sets cover Meta, Amazon, Microsoft, Apple, Google, Airbnb, Bloomberg, Coinbase, Palantir, Slack/Salesforce, TikTok/ByteDance, Oracle, NVIDIA, Snowflake, Databricks, Capital One, IBM, OpenAI, ServiceNow, Uber and similar companies.

The repo teaches concepts in depth inside numbered module folders, provides from-scratch implementations and templates, and gives guided practice that builds toward timed, mixed problem solving.

______________________________________________________________________

## Core Principles

- Structure the curriculum by interview pattern, not traditional CS taxonomy.
- Use the numbered module folders under `curriculum/` as the source of truth.
- Teach concepts explicitly with module READMEs, notes, examples, tests, and per-problem practice folders.
- Implement data structures from scratch when the structure itself is being learned.
- Use normal Python interview tools (`dict`, `set`, `list`, `heapq`, `deque`) in problem solutions unless the point of the problem is to implement that structure.
- Prioritize high-frequency interview patterns before low-frequency advanced algorithms.
- Keep each numbered module's problem set single-technique. A problem stays in a module if that module's technique solves it cleanly, even when another pattern (e.g. DP) is an alternative solution. A problem that genuinely requires chaining two or more patterns to solve belongs in `18_mixed_interview_practice/`, not a single-technique module.
- Company-specific drilling belongs in `playlists/`; do not claim those are exact interview question lists.

______________________________________________________________________

## Structure

```text
myleet/
├── Cargo.toml               Cargo workspace: the root `myleet` CLI plus crates/ (worker/ is excluded)
├── src/                     the `myleet` CLI (library + binary): everything that touches fs or processes
│   ├── main.rs, cli/        entry point and commands (validate, check, doctor, export, ...)
│   ├── app.rs               the loaded trainer (catalog, history, save file, runner)
│   ├── catalog/             loads curriculum, bank and playlists from disk; problem-ids.lock
│   ├── export.rs            `myleet export <dir>`: catalog.json, problems/, notes/, lib/ for the web app
│   ├── runner/              stages an attempt or solution and runs pytest
│   ├── savestate.rs, progress.rs progress.toml and events.jsonl on disk
│   └── testdata/            catalog (plus good.json, its export), runner and save-file fixtures
├── crates/
│   ├── core/                `myleet-core`: catalog model, schedule, session, placement, checkpoint,
│   │                        interview, stats, event lines, save-file text; no fs, builds for wasm32
│   └── wasm/                `myleet-wasm`: wasm-bindgen JSON API over core (`just wasm`); see its README
├── web/                     the web app (Astro + SolidJS islands + Bun); web/public/data (`just export`) and web/src/wasm are generated.
│                            New or reworked interactive UI is a Solid `.tsx` island; a src/scripts page script moves to
│                            Solid only when that screen is next worked on, with the full design pass (see Designing UI).
│                            `bun run dev` re-exports on content edits and proxies /api/statement to production.
│                            `just dev` serves the site and the Worker API on localhost:8787 with a local D1, live-reloading
│                            on edits (Astro on 8787 passes /api to wrangler on 8788), signed in as the demo learner
│                            (tools/demo/seed.py, reset each run; localhost only). `just dev-built` serves the
│                            production build instead: use it for the service worker, 404 page and caching.
│                            Personal copy lives in lib/coach.ts (Today), lib/plan-copy.ts (Plan), lib/sheet-note.ts
│                            (result sheet) and crates/core/src/reason.rs ("Why this one"); guest vs account rules in lib/access.ts
├── worker/                  workers-rs backend on Cloudflare (D1, KV): auth, sync, statements, interview reports,
│                            LeetCode profile import (alfa-leetcode-api first, LeetCode GraphQL fallback; public data only)
│                            and a 3-hourly cron that keeps connected learners' recent solves in D1
├── guide/                   start-here notes shown at the top of the map
├── curriculum/
│   ├── _lib/                shared Python helpers importable from every test
│   ├── 01_arrays_and_hashing/ … 18_mixed_interview_practice/
│   │   ├── module.toml      title, description
│   │   ├── README.md
│   │   ├── notes/           the notes book
│   │   ├── reference/       from-scratch structures + tests
│   │   └── techniques/NN_<technique>/
│   │       ├── technique.toml          title, linked note
│   │       └── NNN_<problem>/          problem.toml, starter.py, test_problem.py, [solution.py]
├── bank/                    playlist-only trackable problems (not on the map / Today new)
├── playlists/               company sets as TOML; the NNN_ prefix is display order, the slug after it is permanent
├── tools/evidence/          collects candidate-reported problems from public posts (see its README)
├── tools/demo/              seed.py: the demo learner `just dev` signs in as (or ?as=new, a fresh one)
├── tools/deploy.sh          what Workers Builds runs: production on master, a Preview (on the myleet-preview database) on other branches
├── tools/playlists/         audit.py lists sets whose focus names topics they lack; rebuild.py <slug> refits a set to its focus
└── tools/migrate/           one-time migration from the old multi-problem files
```

Interview prep: in the `PREP_DAYS` (21) before an interview with a company, `crates/core/src/planner.rs` turns the big topics its list leans on (modules, mixed practice excluded) into a checklist. Readiness comes from the skill model, which placement feeds, plus LeetCode history. A never-practiced topic ramps with its note, then a warm-up. New work goes breadth first to the least-covered topic, list problems easiest first, and dream companies wait. `Plan.prep` carries the checklist, and with no interview near, `Plan.dream` projects the same checklist for the dream companies over the plan's days without changing what it schedules; `web/src/lib/ui/prep-checklist.ts` renders it as a compact card beside the Plan headline and on the last onboarding step, and `prepChange` in `web/src/lib/sheet-note.ts` says what moved after a session. The onboarding job answer reaches the planner and Today as `job` (`crates/core/src/job.rs`): for internship and co-op, a new Hard problem waits until its topic is Strong, and a Plan note says how many are waiting. Reviews are never held back.

Progress lives outside the repo in `~/.local/share/myleet/` (or `state_dir` from
`~/.config/myleet/config.toml`): `progress.toml` is the learner's editable save file
(the source of truth for scheduling) and `events.jsonl` is history for stats. Never
commit progress into this public repo. Learner attempts and snapshots also live in
`~/.local/share/myleet/`. Progress tracking happens in the trainer; there is no Notion
board.

______________________________________________________________________

## Priority

Highest interview review priority:

1. Arrays, strings, hash maps, sets, prefix sums, two pointers, sliding window
2. Stacks/queues, binary search, trees
3. Heaps, backtracking, graphs/grids, intervals
4. Backtracking, DP, greedy
5. Linked lists and tries
6. Union find, shortest paths, sorting internals, and advanced structures after the core is reliable

For Google specifically, overweight trees, graphs, recursion, backtracking, DP, and binary search on answer.

______________________________________________________________________

## Chapter Quality Bar

Each chapter should eventually include:

- concept explanation: what it is, when to use it, pitfalls, and complexity
- implementation: clear Python code for the structure or algorithm
- tests: `reference/tests/` for the module's from-scratch structures; `test_problem.py` in every problem folder
- guided practice: warmups, core interview problems, follow-ups, and review problems, one folder each under `techniques/`

Each problem folder holds:

- `problem.toml`: `id` (globally unique slug), `title`, `difficulty` (`easy`/`medium`/`hard`), optional `leetcode`, `url`, `key_idea`, `hints`, `prompt` (markdown), `time_target` (default 25 minutes for every difficulty), `say_aloud`
- optional `[[follow_ups]]` in `problem.toml`: the twist an interviewer asks after a clean solve, shown on the result sheet. Each has `id` (a slug, never renamed, since answers are keyed by it), `ask`, 3 or 4 `choices` with the right one first (the app shuffles them), `why`, and optionally `module` (the module whose technique the answer uses) and `habit` (a mistake-profile habit such as `duplicates`). Check every answer by running it before saving
- `starter.py`: the signature, type hints, `# Problem N:` / blank `# Time:` / `# Space:` comments, and `raise NotImplementedError` (no key idea; it is a spoiler and lives in `problem.toml`)
- `test_problem.py`: imports from `solution` (the trainer stages the learner's attempt or the reference solution under that name); shared helpers come from `curriculum/_lib`
- large-input tests: where the intended solution is asymptotically faster than the natural brute force, add a `test_large_<what>` that the intended solution clears in about 150 ms in Pyodide and the brute force can't finish in the 10 second run limit. The `test_large_` prefix lets the web app tell a learner their approach is too slow when a run times out there. Build the input inside the test with an answer known by construction, and keep a natural recursive solution under about 600 frames deep (Pyodide's recursion limit is 1000)
- `solution.py`: optional reference solution; CI runs it against the tests

After adding or editing problems, run `myleet validate` and `myleet check --solutions <id>`. Saved progress is keyed by problem `id`, so never rename or remove an id; `myleet validate` fails if a locked id disappears. After adding problems, run `myleet validate --lock` and commit `problem-ids.lock` with them. Do not create a top-level `problems/` or `tests/` folder.

### Notes

The `notes/` files across all modules are one book, read in module order by someone with no DSA or LeetCode background who is preparing for live coding interviews at top tech companies. Notes teach; the problem sets drill. Use the `writing-notes` skill for any note work — it holds the full standard, and `writing-notes/ledger.md` records what each note establishes so a later note references earlier ones instead of re-teaching them.

The bar for a note is outcome-based: after reading it, could someone who had never heard of the technique recognize it in a disguised problem, code it under pressure, and explain why it works out loud? Section structure is flexible in service of that; six things are not:

1. Explain the concept before applying it.
2. Derive the technique, never just announce it — show the brute force and why it dies.
3. Real Python, executed and verified before saving.
4. A hand trace that includes a rejected or discarded step.
5. Never re-teach what an earlier note established.
6. Something on what to say out loud, since the interview is verbal.

A note near 50 lines is still a skeleton. Reference exemplar: `17_advanced/notes/03_mst.md`.

Size each technique (each `techniques/NN_<technique>/` folder) to the number of problems that actually builds mastery of that technique — enough coverage to go from warmup to hard and drill the pattern until it is automatic, not a fixed count. Do not leave a section thin (roughly, fewer than 4-5 problems is a smell); if migrating problems out leaves a section sparse, backfill it with more problems of that same technique. The number of problems is the lever that ensures mastery, so err toward more coverage per technique rather than a minimal set.

A playlist problem that no module teaches goes in `bank/<NN_topic>/<NNN_slug>/` (same files as a curriculum problem, plus a `solution.py`) so playlists can open it in the trainer. Those problems are playlist-only: not on the map, never offered as new on Today.

Company-specific drilling belongs in `playlists/<company>.toml`. These should be curated practice plans, not claims about exact company interview questions. Each playlist is `playlists/NNN_<company>.toml` with `title`, `group`, `focus`, `review_modules`, and one ordered list of `[[entries]]` (`title`, `url`) with the main high-signal LeetCode-style problems, the ones reports name first; every entry must be a real LeetCode problem with its `leetcode.com/problems/` URL, never a paraphrased or invented one, and that URL must match a curriculum or playlist-only (`bank/`) problem so it opens on our site; add a missing problem to `bank/` rather than leaving an entry that opens on LeetCode. Each playlist's `focus` is one sentence about live coding rounds only ("Live coding focuses on graphs, trees and heaps"), since that is what the product trains for; never online assessments, behavioral, design, debugging or culture rounds. The set's problems must match it: the first topic named gets the largest share. Set `checked` (the day someone last looked, YYYY-MM-DD) and `reports` (links to candidate interview reports, each with its date and place as a comment), preferring United States reports. These are for our own research and never show on the site. List only pages where candidates describe their own interview; with none, leave `reports` out. Use the `refresh-company` skill to research a set. Do not split playlists into warmup/core/stretch tiers. Do not force a fixed problem count; include enough problems to cover the company's core live-coding techniques. Avoid excessive cross-company overlap by repeating only deliberate anchor problems and otherwise choosing different high-signal problems from the same technique family.

Playlist `group` is one of Big Tech, AI & Startups, Consumer and Business Tech, Trading Firms, Fortune 500. Bucket by recruiting/interview shape, not industry taxonomy:

- Big Tech: the top FAANG-style loops and brands (Google, Amazon, Microsoft, Meta, Apple, NVIDIA, Netflix, ByteDance / TikTok)
- AI & Startups: AI labs and hot, fast-growing, mostly private companies (OpenAI, Anthropic, Stripe, Cursor)
- Consumer and Business Tech: established public tech companies, consumer and enterprise (Uber, Salesforce, Spotify, Intel)
- Trading Firms: trading interview track (Jane Street, HRT)
- Fortune 500: big companies outside the tech recruiting track (banks, retail, airlines, defense, pharma)

The `NNN_` file prefix sets display order: within a group, lower numbers come first, and the first nine show on the companies overview. Renumber freely to reorder, but never change the slug after the prefix, because pinned companies, plans and interview reports are keyed by it.

______________________________________________________________________

## CI and deploy

Every push to master runs CI (`.github/workflows/ci.yml`), and Cloudflare Workers Builds deploys the same push with `tools/deploy.sh` (build, D1 migrations, `wrangler deploy`). The deploy does not wait for CI, so a red check does not block the release: run the checks below before pushing, not after:

| You changed                                                         | Run before committing                                              |
| ------------------------------------------------------------------- | ------------------------------------------------------------------ |
| Rust in `src/`, `crates/` or `worker/`                              | `just ci-rust`                                                     |
| Anything in `web/`                                                  | `just ci-web` (export, wasm, build with type check, tests)         |
| Problems, notes, playlists, `bank/`                                 | `just ci-content`, then `just export` so the site sees it          |
| Python or Markdown anywhere (including `tools/`, notes and READMEs) | `just ci-python` (ruff check and format, ty, pytest, mdformat)     |
| The worker, migrations or deploy config                             | `just cd-check` (what `tools/deploy.sh` builds, without deploying) |

Run `just ci` (everything) before a push that touches more than one area. Run the formatters inside the repo so they pick up `pyproject.toml` settings: `uv run ruff format .` and `uv run mdformat <file>`, never a global install. When other sessions have uncommitted work in the tree, check the commit on its own before pushing: extract it with `git archive HEAD` into a temp folder and run the checks there. A local pass on files that aren't in the commit proves nothing.

## Designing UI

Every UI change, however small, goes through the design skills before it ships. The bar is Stripe and Linear polish in Catppuccin, with no italics, built from the tokens in `web/src/styles/tokens.css`. A screen that reads as generic AI output has failed, even when it works.

Pick the skill by the job, and invoke it before writing UI code:

| Job                                                                  | Skill                                                 |
| -------------------------------------------------------------------- | ----------------------------------------------------- |
| Change or polish an existing screen (Today, Plan, workspace, Skills) | `impeccable`, including its `impeccable detect` scan  |
| A new app screen or component                                        | `frontend-design`                                     |
| A new marketing page (landing, How it works, About)                  | `hallmark`, or `design-taste-frontend`                |
| Motion, sheets, drawers, transitions                                 | `apple-design`                                        |
| Review before committing                                             | an independent `design-critic` agent, on every change |

Before committing, check all of these:

- The copy is real myleet copy from the code and data (problem names, the ladder, time targets), and it passed `humanizer`.
- None of the generated-page tells: identical rounded cards with the same soft shadow, gradient washes, tracked all-caps eyebrow labels, 01/02/03 markers on things that aren't a sequence, a fade-up on every section, "→" on every link.
- Every state exists: loading, empty, error, a guest with no history, a long problem title, one item and many items.
- You rendered it with `just dev` and looked at it at 1440 and 390 wide, including focus states, contrast and reduced motion.
- `impeccable` and `design-critic` findings are fixed, and you looked again after fixing them.

For anything bigger than a one-line tweak, the `design-pass` workflow runs that whole loop with separate agents (see the global design rule). Here, give it a clean worktree off master as `workdir`, never the main folder, which often holds other sessions' unsaved work. Its render step serves the site with `just dev` on localhost:8787, signed in as the demo learner.

### Known and intentional

These look like bugs in a review but are deliberate. Don't report or "fix" them:

- Notes leave the final period off their paragraphs, as the `17_advanced/notes/03_mst.md` exemplar does.
- The UnitedHealth, VMware and D. E. Shaw marks are wordmarks, because neither Simple Icons nor any other source we can reach has a symbol version.
- Disabled buttons have low contrast, most visibly in light mode. WCAG exempts disabled controls, and the dimness is how they read as disabled.
- `/signin` and `/app` report a body `scrollWidth` near 2000px at 1440 wide. That is `overflow-x: clip` on a decoration, and nothing scrolls.
- The weekend daily time stepper starts at 1 hour and the weekday one at 30 minutes (`WEEKEND_STEPS` and `WEEKDAY_STEPS`), so the weekend "−" is disabled at 1 hour.
- Wide note diagrams and tables scroll sideways on phones, with a fade at the cut edge, rather than shrinking their text.

## Writing for people

Personalized copy (Today, Plan, reasons, notes, result sheet, onboarding) uses complete sentences and complete thoughts, never choppy fragments like "Due 19 days ago, still settling in". Run the `humanizer` skill on every piece of prose a person will read: web pages (How it works, About, Privacy, Terms, landing), UI copy and descriptions, notes, READMEs, commit messages and PR descriptions. Docs pages should be thorough and long enough to answer the reader's real questions, with concrete numbers and examples taken from the code (for example the ladder rungs, time targets and skill thresholds in `crates/core`), never invented. Use full sentences with periods, sentence-case headings, and no em dashes. Use the Oxford comma in lists of three or more ("3, 7, 14, and 30 days"). In UI copy, never end a text block with a trailing period, whether it is one sentence or several: periods go only between sentences, and the last sentence may end with "!" (at most one per block) where the voice calls for it. Long-form docs pages keep normal punctuation.

______________________________________________________________________

## Python Standards

- Python 3.11+
- pytest for testing
- type hints on all method signatures
- Files: `snake_case`
- Classes: `PascalCase`
- Methods: `snake_case`
- Constants: `UPPER_SNAKE_CASE`

______________________________________________________________________

## Comments

Add a comment only when the code cannot say it: a reason, a constraint, a workaround, or a non-obvious invariant. Keep it to one short line where you can. Delete comments that restate the code, narrate a change ("now uses X", "moved from Y"), label obvious sections, or repeat a name in a doc comment (`/** The user id. */ userId`). When you edit a file, remove the unnecessary comments in the code you touch.

These stay, because they carry information the code does not:

- `//!` module docs that explain how a part works, and doc comments that state a rule, a unit or an edge case
- `shortcut: <the limit>, <when to upgrade>` markers
- the `# Problem N:`, `# Time:` and `# Space:` lines in `starter.py`, and comments in `solution.py` and notes that teach the technique
- the date and place after each link in a playlist's `reports`, and the notes on evidence at the top of a playlist
