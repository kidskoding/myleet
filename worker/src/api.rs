//! Workers runtime glue: routing, KV, D1 and outbound fetches. Decisions live in
//! the plain modules so they are unit tested natively.

use serde::de::DeserializeOwned;
use serde::{Deserialize, Serialize};
use worker::js_sys::{self, Array, Function, Object, Promise, Reflect, Uint8Array};
use worker::wasm_bindgen::{JsCast, JsValue};
use worker::wasm_bindgen_futures::JsFuture;
use worker::{
    Context, D1Database, D1PreparedStatement, Date, Env, Fetch, Headers, Method, Request,
    RequestInit, Response, Result, ScheduleContext, ScheduledEvent, console_error, console_log,
    console_warn, event,
};

use crate::account::{self, MePatch, PublicSummary, Resolution, Settings, SettingsRow};
use crate::calendar;
use crate::calsync::{self, EventMap, Op, Remote};
use crate::code::{self, Purpose};
use crate::feedback;
use crate::gcal;
use crate::leetcode::{self, Outcome};
use crate::magic;
use crate::moved;
use crate::oauth::{self, Failure, Profile, Provider};
use crate::password::{self, Stored};
use crate::push;
use crate::relay;
use crate::reports::{self, CompanyCount, ProblemCount};
use crate::session::{self, CAL_FIND_COOKIE, CAL_STATE_COOKIE, SESSION_COOKIE, STATE_COOKIE};
use crate::statement::{self, Cached};
use crate::sync::{self, Write};

// v3: the Custom Judge section is dropped and subscripts keep their index, so older entries are refetched.
const STATEMENT_KEY_PREFIX: &str = "stmt:v3:";
const USER_AGENT: &str = "myleet (personal study tool)";
const USER_ID_BYTES: usize = 16;
const SMALL_BODY_BYTES: usize = 16 * 1024;
/// Settings carry plan overrides (moves, one-day budgets) on top of the profile.
const ME_BODY_BYTES: usize = 64 * 1024;
const PUBLIC_PROFILE_MAX_AGE: &str = "public, max-age=300";

struct App {
    env: Env,
    site: String,
}

impl App {
    fn db(&self) -> Result<D1Database> {
        self.env.d1("DB")
    }

    fn var(&self, name: &str) -> Result<String> {
        Ok(self.env.var(name)?.to_string())
    }

    fn secret(&self, name: &str) -> Result<String> {
        Ok(self.env.secret(name)?.to_string())
    }
}

#[event(fetch)]
async fn fetch(mut req: Request, env: Env, _ctx: Context) -> Result<Response> {
    let origin = req.headers().get("Origin")?;
    let site = site_origin(&req, &env)?;
    let app = App { env, site };
    let res = if req.method() == Method::Options {
        Response::empty().map(|r| r.with_status(204))
    } else {
        route(&mut req, &app, origin.as_deref()).await
    };
    let mut res = match res {
        Ok(res) => res,
        Err(e) => {
            console_error!("{} {}: {e}", req.method(), req.path());
            json_error("internal error", 500)?
        }
    };
    if origin.as_deref() == Some(app.site.as_str()) {
        cors(res.headers_mut(), &app.site)?;
    }
    Ok(res)
}

/// `SITE_ORIGIN`, except on a Preview, which serves at its own address.
fn site_origin(req: &Request, env: &Env) -> Result<String> {
    let site = env.var("SITE_ORIGIN")?.to_string();
    if env.var("PREVIEW").is_ok_and(|v| v.to_string() == "on") {
        let here = req.url()?.origin().ascii_serialization();
        let workers_dev = env
            .var("LEGACY_ORIGIN")
            .map(|v| v.to_string())
            .unwrap_or_default();
        if magic::is_preview(&here, &workers_dev) {
            return Ok(here);
        }
    }
    Ok(site)
}

async fn route(req: &mut Request, app: &App, origin: Option<&str>) -> Result<Response> {
    let method = req.method();
    let path = req.path();
    let legacy = app.env.var("LEGACY_ORIGIN").ok().map(|v| v.to_string());
    if method == Method::Post && path == moved::HANDOFF_PATH {
        return store_handoff(req, app, origin, legacy.as_deref()).await;
    }
    let mutating = matches!(
        method,
        Method::Post | Method::Put | Method::Patch | Method::Delete
    );
    if mutating && !session::origin_allowed(origin, &app.site) {
        return json_error("cross-site request refused", 403);
    }
    if method == Method::Get {
        let url = req.url()?;
        if moved::on_legacy(url.host_str(), legacy.as_deref())
            && let Some(to) = moved::forward(&path, url.query(), &app.site)
        {
            return redirect(&to, &[]);
        }
    }
    if let Some(token) = path.strip_prefix(relay::OUT_PREFIX) {
        return match method {
            Method::Get => take_relay(app, token).await,
            _ => json_error("method not allowed", 405),
        };
    }
    if let Some(rest) = path.strip_prefix("/api/handoff/") {
        return match method {
            Method::Get => take_handoff(app, rest).await,
            _ => json_error("method not allowed", 405),
        };
    }
    if let Some(id) = path.strip_prefix("/api/sessions/") {
        return match method {
            Method::Delete => delete_session(req, app, id).await,
            _ => json_error("method not allowed", 405),
        };
    }
    if let Some(rest) = path.strip_prefix("/api/calendar/google/") {
        return match (method, rest) {
            (Method::Get, "connect") => gcal_connect(req, app).await,
            (Method::Get, "interviews") => gcal_interviews(req, app).await,
            (Method::Get, "callback") => gcal_callback(req, app).await,
            (Method::Get, "state") => gcal_state(req, app).await,
            (Method::Post, "sessions") => gcal_sessions(req, app).await,
            (Method::Post, "disconnect") => gcal_disconnect(req, app).await,
            _ => json_error("not found", 404),
        };
    }
    if let Some(rest) = path.strip_prefix(calendar::FEED_PREFIX) {
        return match (method, rest) {
            (Method::Post, "token") => create_feed(req, app).await,
            (Method::Delete, "token") => delete_feed(req, app).await,
            (Method::Get | Method::Head, _) => serve_feed(app, rest).await,
            _ => json_error("method not allowed", 405),
        };
    }
    if let Some(username) = path.strip_prefix("/api/u/") {
        return match method {
            Method::Get => public_profile(app, username).await,
            _ => json_error("method not allowed", 405),
        };
    }
    match (method, path.as_str()) {
        (Method::Get, "/api/statement") => get_statement(req, app).await,
        (Method::Get, "/api/leetcode/profile") => get_leetcode_profile(req, app).await,
        (Method::Get, "/api/auth/providers") => auth_providers(app),
        (Method::Get, "/api/auth/demo") => auth_demo(req, app).await,
        (Method::Get, "/api/auth/github") => auth_start(app, Provider::Github),
        (Method::Get, "/api/auth/google") => auth_start(app, Provider::Google),
        (Method::Get, "/api/auth/github/callback") => {
            auth_callback(req, app, Provider::Github).await
        }
        (Method::Get, "/api/auth/google/callback") => {
            auth_callback(req, app, Provider::Google).await
        }
        (Method::Get, relay::IN_PATH) => relay_in(req, app).await,
        (Method::Post, "/api/auth/email") => email_request(req, app).await,
        (Method::Post, "/api/auth/signup") => signup_request(req, app).await,
        (Method::Post, "/api/auth/password") => password_sign_in(req, app).await,
        (Method::Post, "/api/auth/code") => code_verify(req, app).await,
        (Method::Post, "/api/auth/logout") => logout(req, app).await,
        (Method::Get, "/api/me") => get_me(req, app).await,
        (Method::Patch, "/api/me") => patch_me(req, app).await,
        (Method::Delete, "/api/me") => delete_me(req, app).await,
        (Method::Post, "/api/me/reset") => reset_me(req, app).await,
        (Method::Post, "/api/me/password") => set_password(req, app).await,
        (Method::Get, "/api/me/export") => export_me(req, app).await,
        (Method::Get, "/api/sessions") => list_sessions(req, app).await,
        (Method::Get, "/api/progress") => get_progress(req, app).await,
        (Method::Put, "/api/progress") => put_progress(req, app).await,
        (Method::Get, "/api/plan") => get_plan(req, app).await,
        (Method::Put, "/api/plan") => put_plan(req, app).await,
        (Method::Get, "/api/calendar") => feed_status(req, app).await,
        (Method::Get, "/api/reports") => get_reports(req, app).await,
        (Method::Get, "/api/reports/company") => get_company_reports(req, app).await,
        (Method::Post, "/api/reports") => post_report(req, app).await,
        (Method::Post, "/api/feedback") => post_feedback(req, app).await,
        (Method::Get, "/api/github-stars") => github_stars(app).await,
        (Method::Get, "/api/push/key") => push_key(app).await,
        (Method::Put, "/api/push") => put_push(req, app).await,
        (Method::Delete, "/api/push") => delete_push(req, app).await,
        _ => json_error("not found", 404),
    }
}

fn cors(headers: &mut Headers, site: &str) -> Result<()> {
    headers.set("Access-Control-Allow-Origin", site)?;
    headers.set("Access-Control-Allow-Credentials", "true")?;
    headers.set(
        "Access-Control-Allow-Methods",
        "GET, POST, PUT, PATCH, DELETE",
    )?;
    headers.set("Access-Control-Allow-Headers", "Content-Type")?;
    headers.set("Access-Control-Max-Age", "86400")?;
    headers.append("Vary", "Origin")
}

fn json<T: Serialize>(value: &T, status: u16) -> Result<Response> {
    let mut res = Response::from_json(value)?.with_status(status);
    res.headers_mut().set("Cache-Control", "no-store")?;
    Ok(res)
}

fn json_error(message: &str, status: u16) -> Result<Response> {
    json(&serde_json::json!({ "error": message }), status)
}

fn no_content(cookies: &[String]) -> Result<Response> {
    let headers = Headers::new();
    headers.set("Cache-Control", "no-store")?;
    for c in cookies {
        headers.append("Set-Cookie", c)?;
    }
    Ok(Response::empty()?.with_status(204).with_headers(headers))
}

fn redirect(location: &str, cookies: &[String]) -> Result<Response> {
    let headers = Headers::new();
    headers.set("Location", location)?;
    headers.set("Cache-Control", "no-store")?;
    for c in cookies {
        headers.append("Set-Cookie", c)?;
    }
    Ok(Response::empty()?.with_status(302).with_headers(headers))
}

fn now_ms() -> u64 {
    Date::now().as_millis()
}

fn num(n: u64) -> JsValue {
    JsValue::from_f64(n as f64)
}

fn text(s: &str) -> JsValue {
    JsValue::from_str(s)
}

fn opt_text(s: Option<&str>) -> JsValue {
    s.map_or(JsValue::NULL, JsValue::from_str)
}

fn random_hex(bytes: usize) -> Result<String> {
    let mut buf = vec![0u8; bytes];
    getrandom::fill(&mut buf).map_err(|e| worker::Error::RustError(e.to_string()))?;
    Ok(session::hex(&buf))
}

fn query_param(req: &Request, name: &str) -> Result<Option<String>> {
    Ok(req
        .url()?
        .query_pairs()
        .find(|(k, _)| k == name)
        .map(|(_, v)| v.into_owned()))
}

fn cookie(req: &Request, name: &str) -> Result<Option<String>> {
    let header = req.headers().get("Cookie")?.unwrap_or_default();
    Ok(session::cookie_value(&header, name).map(str::to_string))
}

/// Reads at most `max` bytes of JSON. `Err(Response)` is the 4xx to send back.
async fn read_json<T: DeserializeOwned>(
    req: &mut Request,
    max: usize,
) -> Result<std::result::Result<T, Response>> {
    let declared = req
        .headers()
        .get("Content-Length")?
        .and_then(|n| n.parse::<usize>().ok());
    if declared.is_some_and(|n| n > max) {
        return Ok(Err(json_error("body too large", 413)?));
    }
    let body = req.bytes().await?;
    if body.len() > max {
        return Ok(Err(json_error("body too large", 413)?));
    }
    match serde_json::from_slice(&body) {
        Ok(value) => Ok(Ok(value)),
        Err(e) => Ok(Err(json_error(&format!("invalid body: {e}"), 400)?)),
    }
}

async fn send(url: &str, method: Method, headers: Headers, body: Option<String>) -> Result<String> {
    let mut init = RequestInit::new();
    init.with_method(method)
        .with_headers(headers)
        .with_body(body.map(|b| JsValue::from_str(&b)));
    let mut res = Fetch::Request(Request::new_with_init(url, &init)?)
        .send()
        .await?;
    let status = res.status_code();
    if !(200..300).contains(&status) {
        return Err(worker::Error::RustError(format!("{url} returned {status}")));
    }
    res.text().await
}

/// Like `send`, but hands back the status so callers can act on 404, 409 or 410.
/// The reply body is never logged: token replies carry secrets.
async fn call(
    url: &str,
    method: Method,
    headers: Headers,
    body: Option<String>,
) -> Result<(u16, String)> {
    let mut init = RequestInit::new();
    init.with_method(method)
        .with_headers(headers)
        .with_body(body.map(|b| JsValue::from_str(&b)));
    let mut res = Fetch::Request(Request::new_with_init(url, &init)?)
        .send()
        .await?;
    let status = res.status_code();
    Ok((status, res.text().await.unwrap_or_default()))
}

#[derive(Serialize)]
struct StatementReply<'a> {
    status: &'a str,
    markdown: &'a str,
}

fn statement_reply(status: &str, markdown: &str) -> Result<Response> {
    let mut res = json(&StatementReply { status, markdown }, 200)?;
    if status != statement::OFFLINE {
        // Same answer for everyone, so the browser and Cloudflare edge may reuse it.
        res.headers_mut()
            .set("Cache-Control", "public, max-age=86400")?;
    }
    Ok(res)
}

async fn get_statement(req: &Request, app: &App) -> Result<Response> {
    let Some(slug) = query_param(req, "slug")?.filter(|s| statement::valid_slug(s)) else {
        return json_error("slug must be a LeetCode problem slug", 400);
    };
    let kv = app.env.kv("STATEMENTS")?;
    let key = format!("{STATEMENT_KEY_PREFIX}{slug}");
    let hit = kv
        .get(&key)
        .text()
        .await?
        .and_then(|text| serde_json::from_str::<Cached>(&text).ok());
    if let Some(cached) = hit {
        return statement_reply(cached.status(true), &cached.markdown);
    }

    let headers = Headers::new();
    headers.set("Content-Type", "application/json")?;
    headers.set("Referer", &format!("https://leetcode.com/problems/{slug}/"))?;
    headers.set("User-Agent", USER_AGENT)?;
    let body = Some(statement::request_body(&slug));
    let fetched = match send(statement::ENDPOINT, Method::Post, headers, body).await {
        Ok(text) => statement::parse_reply(&text),
        Err(e) => Err(e.to_string()),
    };
    let cached = match fetched {
        Ok(cached) => cached,
        Err(e) => {
            console_warn!("statement {slug}: {e}");
            return statement_reply(statement::OFFLINE, "");
        }
    };
    let stored = kv
        .put(&key, serde_json::to_string(&cached)?)?
        .expiration_ttl(cached.ttl_secs())
        .execute()
        .await;
    if let Err(e) = stored {
        console_warn!("statement {slug}: cache write failed: {e}");
    }
    statement_reply(cached.status(false), &cached.markdown)
}

/// One GET with an overall deadline: a sleeping Render instance is aborted, not waited on.
async fn get_with_deadline(urls: &[String], secs: u64) -> Result<Vec<String>> {
    let ctl = worker::AbortController::default();
    let signal = ctl.signal();
    worker::wasm_bindgen_futures::spawn_local(async move {
        worker::Delay::from(std::time::Duration::from_secs(secs)).await;
        ctl.abort();
    });
    let mut out = Vec::with_capacity(urls.len());
    for url in urls {
        let headers = Headers::new();
        headers.set("User-Agent", USER_AGENT)?;
        let mut init = RequestInit::new();
        init.with_method(Method::Get).with_headers(headers);
        let mut res = Fetch::Request(Request::new_with_init(url, &init)?)
            .send_with_signal(&signal)
            .await?;
        if !(200..300).contains(&res.status_code()) {
            return Err(worker::Error::RustError(format!(
                "{url} returned {}",
                res.status_code()
            )));
        }
        out.push(res.text().await?);
    }
    Ok(out)
}

async fn alfa_profile(app: &App, user: &str) -> Result<Outcome> {
    let base = app.var("LEETCODE_API_BASE")?;
    let base = base.trim_end_matches('/');
    let urls = [
        format!("{base}/{user}/solved"),
        format!("{base}/{user}/skill"),
        format!(
            "{base}/{user}/acSubmission?limit={}",
            leetcode::RECENT_LIMIT
        ),
    ];
    let bodies = get_with_deadline(&urls, leetcode::ALFA_TIMEOUT_SECS).await?;
    leetcode::parse_alfa(user, &bodies[0], &bodies[1], &bodies[2]).map_err(worker::Error::RustError)
}

async fn graphql_profile(user: &str) -> Result<Outcome> {
    let headers = Headers::new();
    headers.set("Content-Type", "application/json")?;
    headers.set("Referer", "https://leetcode.com")?;
    headers.set("User-Agent", USER_AGENT)?;
    let text = send(
        leetcode::GRAPHQL,
        Method::Post,
        headers,
        Some(leetcode::graphql_body(user)),
    )
    .await?;
    leetcode::parse_graphql(user, &text).map_err(worker::Error::RustError)
}

async fn get_leetcode_profile(req: &Request, app: &App) -> Result<Response> {
    let Some(user) = query_param(req, "username")?.filter(|u| leetcode::valid_username(u)) else {
        return json_error("username must be a LeetCode username", 400);
    };
    let kv = app.env.kv("STATEMENTS")?;
    let key = leetcode::cache_key(&user);
    if let Some(hit) = kv.get(&key).text().await? {
        return match serde_json::from_str::<leetcode::Profile>(&hit) {
            Ok(p) => profile_response(req, app, p).await,
            Err(_) => {
                let mut res = Response::ok(hit)?;
                res.headers_mut().set("Content-Type", "application/json")?;
                Ok(res)
            }
        };
    }
    let ip = req
        .headers()
        .get("CF-Connecting-IP")?
        .unwrap_or_else(|| "unknown".to_string());
    let limit = [(
        magic::rate_key("leetcode", &ip, now_ms() / 1000),
        leetcode::PER_IP_LIMIT,
    )];
    if !rate_limit(app, &limit).await? {
        return json_error("too many lookups; try again later", 429);
    }
    let primary = alfa_profile(app, &user).await.map_err(|e| e.to_string());
    let outcome = if leetcode::needs_fallback(&primary) {
        if let Err(e) = &primary {
            console_warn!("leetcode {user}: alfa failed, using graphql: {e}");
        }
        match graphql_profile(&user).await {
            Ok(o) => o,
            Err(e) => {
                console_warn!("leetcode {user}: graphql failed: {e}");
                return json_error("LeetCode is not answering right now; try again soon", 502);
            }
        }
    } else {
        primary.unwrap_or(Outcome::NotFound)
    };
    let Outcome::Found(profile) = outcome else {
        return json_error("We couldn't find that LeetCode profile", 404);
    };
    let body = serde_json::to_string(&profile)?;
    if let Err(e) = kv
        .put(&key, body.clone())?
        .expiration_ttl(leetcode::TTL_SECS)
        .execute()
        .await
    {
        console_warn!("leetcode {user}: cache write failed: {e}");
    }
    profile_response(req, app, profile).await
}

#[derive(Deserialize)]
struct SolveRow {
    slug: String,
    solved_at: f64,
}

/// The profile, plus what the cron stored for the signed-in learner under this username.
async fn profile_response(req: &Request, app: &App, p: leetcode::Profile) -> Result<Response> {
    let Some(c) = current(req, app).await? else {
        return json(&p, 200);
    };
    let rows: Vec<SolveRow> = app
        .db()?
        .prepare("SELECT slug, solved_at FROM leetcode_solves WHERE user_id = ?1 AND username = ?2")
        .bind(&[text(&c.user_id), text(&p.username.to_ascii_lowercase())])?
        .all()
        .await?
        .results()?;
    let stored = rows
        .into_iter()
        .map(|r| leetcode::Recent {
            slug: r.slug,
            timestamp: r.solved_at as i64,
        })
        .collect();
    json(&leetcode::with_stored(p, stored), 200)
}

#[derive(Deserialize)]
struct DueRow {
    user_id: String,
    username: String,
}

/// Every few hours: reads connected learners' public profiles and keeps their recent
/// solves, so the next visit picks up work done while myleet was closed.
#[event(scheduled)]
async fn scheduled(e: ScheduledEvent, env: Env, _ctx: ScheduleContext) {
    let site = env
        .var("SITE_ORIGIN")
        .map(|v| v.to_string())
        .unwrap_or_default();
    let app = App { env, site };
    let cron = e.cron();
    if cron == push::CRON {
        if let Err(e) = send_reminders(&app).await {
            console_error!("reminders: {e}");
        }
    } else if cron == leetcode::POLL_CRON {
        if let Err(e) = poll_leetcode(&app).await {
            console_error!("leetcode poll: {e}");
        }
    } else {
        console_warn!("no job for cron {cron}");
    }
}

async fn poll_leetcode(app: &App) -> Result<()> {
    let db = app.db()?;
    let now = now_ms() / 1000;
    db.prepare("DELETE FROM leetcode_solves WHERE solved_at < ?1")
        .bind(&[num(now.saturating_sub(leetcode::KEEP_SECS as u64))])?
        .run()
        .await?;
    let due: Vec<DueRow> = db
        .prepare(leetcode::DUE_SQL)
        .bind(&[num(leetcode::POLL_BATCH.into())])?
        .all()
        .await?
        .results()?;
    let kv = app.env.kv("STATEMENTS")?;
    for d in due
        .into_iter()
        .filter(|d| leetcode::valid_username(&d.username))
    {
        let mut writes = vec![
            db.prepare("INSERT INTO leetcode_polls (user_id, checked_at) VALUES (?1, ?2) ON CONFLICT(user_id) DO UPDATE SET checked_at = ?2")
                .bind(&[text(&d.user_id), num(now)])?,
        ];
        // One subrequest per learner; a failure waits for the next run.
        match graphql_profile(&d.username).await {
            Ok(Outcome::Found(p)) => {
                let name = p.username.to_ascii_lowercase();
                for r in &p.recent {
                    writes.push(
                        db.prepare("INSERT OR IGNORE INTO leetcode_solves (user_id, username, slug, solved_at) VALUES (?1, ?2, ?3, ?4)")
                            .bind(&[text(&d.user_id), text(&name), text(&r.slug), num(r.timestamp.max(0) as u64)])?,
                    );
                }
                if let Ok(body) = serde_json::to_string(&p)
                    && let Err(e) = kv
                        .put(&leetcode::cache_key(&d.username), body)?
                        .expiration_ttl(leetcode::TTL_SECS)
                        .execute()
                        .await
                {
                    console_warn!("leetcode poll {}: cache write failed: {e}", d.username);
                }
            }
            Ok(Outcome::NotFound) => {}
            Err(e) => console_warn!("leetcode poll {}: {e}", d.username),
        }
        db.batch(writes).await?;
    }
    Ok(())
}

fn auth_failed(app: &App, f: Failure) -> Result<Response> {
    redirect(
        &format!("{}/?auth_error={}", app.site, f.as_str()),
        &[session::clear_cookie(STATE_COOKIE)],
    )
}

fn client_id(app: &App, provider: Provider) -> Result<String> {
    app.var(match provider {
        Provider::Github => "GITHUB_CLIENT_ID",
        Provider::Google => "GOOGLE_CLIENT_ID",
    })
}

fn auth_providers(app: &App) -> Result<Response> {
    let var = |n: &str| app.env.var(n).ok().map(|v| v.to_string());
    let secret = app.env.secret("RESEND_API_KEY").ok().map(|v| v.to_string());
    let mut p = oauth::providers(
        var("GITHUB_CLIENT_ID").as_deref(),
        var("GOOGLE_CLIENT_ID").as_deref(),
        secret.as_deref(),
        var("EMAIL_FROM").as_deref(),
    );
    p.email = p.email || magic::print_code_instead(&app.site, false);
    p.demo = demo_allowed(app);
    p.find_interviews = find_interviews_on(app);
    json(&p, 200)
}

/// Reading calendar events waits for Google to verify the app, so production keeps it
/// off until FIND_INTERVIEWS is "on"; local dev always has it.
fn find_interviews_on(app: &App) -> bool {
    magic::is_local(&app.site) || app.var("FIND_INTERVIEWS").is_ok_and(|v| v == "on")
}

fn demo_allowed(app: &App) -> bool {
    magic::demo_allowed(&app.site, email_configured(app))
}

/// `GET /api/auth/demo`: signs in as the seeded demo learner, or with `?as=new` as a brand-new
/// learner with no history. Local dev only (`magic::demo_allowed`).
async fn auth_demo(req: &Request, app: &App) -> Result<Response> {
    if !demo_allowed(app) {
        return json_error("not found", 404);
    }
    let fresh = query_param(req, "as")?.as_deref() == Some("new");
    let (email, name, hint) = if fresh {
        let id = random_hex(4)?;
        (magic::new_learner_email(&id), "New Learner", "new")
    } else {
        (magic::DEMO_EMAIL.to_string(), "Demo Learner", "demo")
    };
    let profile = Profile {
        provider: "email",
        provider_user_id: email.clone(),
        email,
        display_name: Some(name.to_string()),
        avatar_url: None,
        username_hint: hint.to_string(),
    };
    finish_sign_in(req, app, &profile).await
}

/// Email works when Resend and a sender are set; else, on localhost only, links print.
fn email_configured(app: &App) -> bool {
    let var = |n: &str| app.env.var(n).ok().map(|v| v.to_string());
    let secret = app.env.secret("RESEND_API_KEY").ok().map(|v| v.to_string());
    oauth::providers(None, None, secret.as_deref(), var("EMAIL_FROM").as_deref()).email
}

fn auth_start(app: &App, provider: Provider) -> Result<Response> {
    let random = random_hex(oauth::STATE_BYTES)?;
    let workers_dev = app.var("LEGACY_ORIGIN").unwrap_or_default();
    // A Preview borrows production's registered callback (see relay.rs).
    let (state, callback_site) = match relay::preview_name(&app.site, &workers_dev) {
        Some(name) => (relay::state(&random, name), app.var("SITE_ORIGIN")?),
        None => (random, app.site.clone()),
    };
    let url = provider.authorize_url(
        &client_id(app, provider)?,
        &provider.redirect_uri(&callback_site),
        &state,
    );
    redirect(
        &url,
        &[session::set_cookie(
            STATE_COOKIE,
            &state,
            session::STATE_TTL_SECS,
        )],
    )
}

async fn auth_callback(req: &Request, app: &App, provider: Provider) -> Result<Response> {
    let code = query_param(req, "code")?;
    let state = query_param(req, "state")?;
    let error = query_param(req, "error")?;
    let workers_dev = app.var("LEGACY_ORIGIN").unwrap_or_default();
    if relay::preview_name(&app.site, &workers_dev).is_none()
        && let Some(preview) = state
            .as_deref()
            .and_then(|s| relay::origin_in_state(s, &workers_dev))
    {
        let state = state.unwrap_or_default();
        return relay_out(
            app,
            provider,
            &preview,
            code.as_deref(),
            &state,
            error.is_some(),
        )
        .await;
    }
    let state_cookie = cookie(req, STATE_COOKIE)?;
    let code = match oauth::check_callback(
        code.as_deref(),
        state.as_deref(),
        error.as_deref(),
        state_cookie.as_deref(),
    ) {
        Ok(code) => code.to_string(),
        Err(f) => return auth_failed(app, f),
    };
    let profile = match provider_profile(app, provider, &code).await {
        Ok(Ok(profile)) => profile,
        Ok(Err(e)) => {
            console_warn!("{} sign-in: {e}", provider.as_str());
            return auth_failed(app, Failure::Email);
        }
        Err(e) => {
            console_warn!("{} sign-in: {e}", provider.as_str());
            return auth_failed(app, Failure::Upstream);
        }
    };
    finish_sign_in(req, app, &profile).await
}

/// Production's half of a Preview sign-in: exchange the code, keep the profile for one
/// fetch and send the browser back to the Preview, which checks the state itself.
async fn relay_out(
    app: &App,
    provider: Provider,
    preview: &str,
    code: Option<&str>,
    state: &str,
    denied: bool,
) -> Result<Response> {
    let fail = |f: Failure| redirect(&format!("{preview}/?auth_error={}", f.as_str()), &[]);
    let Some(code) = code.filter(|c| !c.is_empty() && !denied) else {
        return fail(if denied {
            Failure::Denied
        } else {
            Failure::State
        });
    };
    let profile = match provider_profile(app, provider, code).await {
        Ok(Ok(profile)) => profile,
        Ok(Err(e)) => {
            console_warn!("{} preview sign-in: {e}", provider.as_str());
            return fail(Failure::Email);
        }
        Err(e) => {
            console_warn!("{} preview sign-in: {e}", provider.as_str());
            return fail(Failure::Upstream);
        }
    };
    let token = random_hex(session::TOKEN_BYTES)?;
    let body = serde_json::to_string(&relay::Wire::from_profile(&profile))
        .map_err(|e| worker::Error::RustError(e.to_string()))?;
    app.env
        .kv("STATEMENTS")?
        .put(&relay::key(&token), body)?
        .expiration_ttl(relay::TTL_SECS)
        .execute()
        .await?;
    redirect(
        &format!(
            "{preview}{}?token={token}&state={}",
            relay::IN_PATH,
            oauth::encode(state)
        ),
        &[],
    )
}

/// `GET /api/auth/relay/<token>` on production: the relayed profile, once.
async fn take_relay(app: &App, token: &str) -> Result<Response> {
    if !session::valid_token(token) {
        return json_error("not found", 404);
    }
    let kv = app.env.kv("STATEMENTS")?;
    let key = relay::key(token);
    let Some(body) = kv.get(&key).text().await? else {
        return json_error("not found", 404);
    };
    kv.delete(&key).await?;
    let mut res = Response::ok(body)?;
    res.headers_mut().set("Content-Type", "application/json")?;
    res.headers_mut().set("Cache-Control", "no-store")?;
    Ok(res)
}

/// `GET /api/auth/relay` on a Preview: the browser is back from production's callback.
async fn relay_in(req: &Request, app: &App) -> Result<Response> {
    let workers_dev = app.var("LEGACY_ORIGIN").unwrap_or_default();
    if relay::preview_name(&app.site, &workers_dev).is_none() {
        return json_error("not found", 404);
    }
    let state = query_param(req, "state")?;
    if !relay::state_matches(state.as_deref(), cookie(req, STATE_COOKIE)?.as_deref()) {
        return auth_failed(app, Failure::State);
    }
    let Some(token) = query_param(req, "token")?.filter(|t| session::valid_token(t)) else {
        return auth_failed(app, Failure::State);
    };
    let url = format!("{}{}{token}", app.var("SITE_ORIGIN")?, relay::OUT_PREFIX);
    let profile = match take_from_production(app, &url).await {
        Ok(body) => serde_json::from_str::<relay::Wire>(&body)
            .ok()
            .and_then(relay::Wire::into_profile),
        Err(e) => {
            console_warn!("preview sign-in relay: {e}");
            None
        }
    };
    match profile {
        Some(p) => finish_sign_in(req, app, &p).await,
        None => auth_failed(app, Failure::Upstream),
    }
}

/// A Preview can't reach production's address with a plain fetch (Cloudflare times out
/// Worker-to-Worker requests on one account), so it goes through the PRODUCTION binding.
async fn take_from_production(app: &App, url: &str) -> Result<String> {
    let mut res = app.env.service("PRODUCTION")?.fetch(url, None).await?;
    let status = res.status_code();
    if !(200..300).contains(&status) {
        return Err(worker::Error::RustError(format!("{url} returned {status}")));
    }
    res.text().await
}

fn bearer_headers(token: &str, accept: &str) -> Result<Headers> {
    let headers = Headers::new();
    headers.set("Accept", accept)?;
    headers.set("Authorization", &format!("Bearer {token}"))?;
    headers.set("User-Agent", USER_AGENT)?;
    Ok(headers)
}

/// Outer `Err` is a transport failure; inner `Err` means no verified email.
async fn provider_profile(
    app: &App,
    provider: Provider,
    code: &str,
) -> Result<std::result::Result<Profile, String>> {
    let secret = app.secret(match provider {
        Provider::Github => "GITHUB_CLIENT_SECRET",
        Provider::Google => "GOOGLE_CLIENT_SECRET",
    })?;
    let (content_type, body) = provider.token_request(
        &client_id(app, provider)?,
        &secret,
        code,
        &provider.redirect_uri(&app.site),
    );
    let headers = Headers::new();
    headers.set("Accept", "application/json")?;
    headers.set("Content-Type", content_type)?;
    headers.set("User-Agent", USER_AGENT)?;
    let reply = send(provider.token_url(), Method::Post, headers, Some(body)).await?;
    let token = oauth::parse_token_reply(&reply).map_err(worker::Error::RustError)?;
    Ok(match provider {
        Provider::Github => {
            let accept = "application/vnd.github+json";
            let user = send(
                oauth::GITHUB_USER_URL,
                Method::Get,
                bearer_headers(&token, accept)?,
                None,
            )
            .await?;
            let emails = send(
                oauth::GITHUB_EMAILS_URL,
                Method::Get,
                bearer_headers(&token, accept)?,
                None,
            )
            .await?;
            oauth::github_profile(&user, &emails)
        }
        Provider::Google => {
            let info = send(
                oauth::GOOGLE_USERINFO_URL,
                Method::Get,
                bearer_headers(&token, "application/json")?,
                None,
            )
            .await?;
            oauth::google_profile(&info)
        }
    })
}

#[derive(Deserialize)]
struct IdRow {
    id: String,
}

#[derive(Deserialize)]
struct UserIdRow {
    user_id: String,
}

/// The provider sign-ins' end: signs in and redirects home (`/?signed_in`).
async fn finish_sign_in(req: &Request, app: &App, p: &Profile) -> Result<Response> {
    let token = sign_in(req, app, p, None).await?;
    // The marker tells the page not to paint whichever account it had cached.
    redirect(
        &format!("{}/?signed_in", app.site),
        &[
            session::clear_cookie(STATE_COOKIE),
            session::set_cookie(SESSION_COOKIE, &token, session::SESSION_TTL_SECS),
        ],
    )
}

/// Links or creates the account and opens a session, returning its cookie token. Every write
/// goes in one D1 batch, which runs as a transaction. `password_hash` is a sign-up's, stored
/// only when this creates the account, so it never replaces an existing password.
async fn sign_in(
    req: &Request,
    app: &App,
    p: &Profile,
    password_hash: Option<&str>,
) -> Result<String> {
    let db = app.db()?;
    let identity: Option<UserIdRow> = db
        .prepare("SELECT user_id FROM identities WHERE provider = ?1 AND provider_user_id = ?2")
        .bind(&[text(p.provider), text(&p.provider_user_id)])?
        .first(None)
        .await?;
    let by_email: Option<IdRow> = db
        .prepare("SELECT id FROM users WHERE email = ?1")
        .bind(&[text(&p.email)])?
        .first(None)
        .await?;
    let now = now_ms();
    let mut writes = Vec::new();
    let user_id = match account::resolve(identity.map(|r| r.user_id), by_email.map(|r| r.id)) {
        Resolution::Existing(id) => id,
        Resolution::Link(id) => {
            writes.push(insert_identity(&db, p, &id, now)?);
            id
        }
        Resolution::Create => {
            let id = random_hex(USER_ID_BYTES)?;
            let suffix = random_hex(2)?;
            let mut username = account::username_from_hint(&p.username_hint, &suffix);
            if username_taken(&db, &username).await? {
                username = account::with_suffix(&username, &suffix);
            }
            writes.push(
                db.prepare(
                    "INSERT INTO users \
                     (id, email, username, display_name, avatar_url, created_at, password_hash) \
                     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
                )
                .bind(&[
                    text(&id),
                    text(&p.email),
                    text(&username),
                    opt_text(p.display_name.as_deref()),
                    opt_text(p.avatar_url.as_deref()),
                    num(now),
                    opt_text(password_hash),
                ])?,
            );
            writes.push(insert_identity(&db, p, &id, now)?);
            id
        }
    };
    let token = open_session(req, &db, &user_id, now, &mut writes)?;
    db.batch(writes).await?;
    Ok(token)
}

/// Adds a new session's writes to `writes` and returns its cookie token.
fn open_session(
    req: &Request,
    db: &D1Database,
    user_id: &str,
    now: u64,
    writes: &mut Vec<D1PreparedStatement>,
) -> Result<String> {
    let token = random_hex(session::TOKEN_BYTES)?;
    let ua = session::short_user_agent(req.headers().get("User-Agent")?.as_deref());
    // Expired sessions are swept here so the table never needs a cron job.
    writes.push(
        db.prepare("DELETE FROM sessions WHERE user_id = ?1 AND expires_at <= ?2")
            .bind(&[text(user_id), num(now)])?,
    );
    writes.push(
        db.prepare(
            "INSERT INTO sessions (id, user_id, created_at, expires_at, user_agent) \
             VALUES (?1, ?2, ?3, ?4, ?5)",
        )
        .bind(&[
            text(&session::token_hash(&token)),
            text(user_id),
            num(now),
            num(now + session::SESSION_TTL_SECS * 1000),
            opt_text(ua.as_deref()),
        ])?,
    );
    Ok(token)
}

fn insert_identity(
    db: &D1Database,
    p: &Profile,
    user_id: &str,
    now: u64,
) -> Result<D1PreparedStatement> {
    db.prepare(
        "INSERT INTO identities (provider, provider_user_id, user_id, created_at) \
         VALUES (?1, ?2, ?3, ?4)",
    )
    .bind(&[
        text(p.provider),
        text(&p.provider_user_id),
        text(user_id),
        num(now),
    ])
}

async fn username_taken(db: &D1Database, username: &str) -> Result<bool> {
    let row: Option<IdRow> = db
        .prepare("SELECT id FROM users WHERE username = ?1")
        .bind(&[text(username)])?
        .first(None)
        .await?;
    Ok(row.is_some())
}

#[derive(Deserialize)]
struct EmailRequest {
    email: String,
}

fn client_ip(req: &Request) -> Result<String> {
    Ok(req
        .headers()
        .get("CF-Connecting-IP")?
        .unwrap_or_else(|| "unknown".to_string()))
}

/// Counts one email against this address and IP; `false` means over the hourly limit.
async fn send_allowed(req: &Request, app: &App, email: &str, now: u64) -> Result<bool> {
    let ip = client_ip(req)?;
    let limits = [
        (
            magic::rate_key("email", email, now / 1000),
            magic::PER_EMAIL_LIMIT,
        ),
        (magic::rate_key("ip", &ip, now / 1000), magic::PER_IP_LIMIT),
    ];
    rate_limit(app, &limits).await
}

/// Stores a new code for `email`, replacing any earlier one, and returns it.
async fn issue_code(
    app: &App,
    email: &str,
    purpose: Purpose,
    password_hash: Option<&str>,
    now: u64,
) -> Result<String> {
    let mut err = None;
    let code = code::generate(|| {
        let mut b = [0u8; 4];
        if let Err(e) = getrandom::fill(&mut b) {
            err = Some(e);
        }
        u32::from_le_bytes(b)
    });
    if let Some(e) = err {
        return Err(worker::Error::RustError(e.to_string()));
    }
    let db = app.db()?;
    db.batch(vec![
        db.prepare("DELETE FROM email_codes WHERE expires_at <= ?1")
            .bind(&[num(now)])?,
        db.prepare(
            "INSERT INTO email_codes \
             (email_hash, code_hash, purpose, password_hash, attempts, created_at, expires_at) \
             VALUES (?1, ?2, ?3, ?4, 0, ?5, ?6) \
             ON CONFLICT (email_hash) DO UPDATE SET code_hash = excluded.code_hash, \
             purpose = excluded.purpose, password_hash = excluded.password_hash, attempts = 0, \
             created_at = excluded.created_at, expires_at = excluded.expires_at",
        )
        .bind(&[
            text(&code::email_hash(email)),
            text(&code::hash(email, &code)),
            text(purpose.as_str()),
            opt_text(password_hash),
            num(now),
            num(now + code::TTL_SECS * 1000),
        ])?,
    ])
    .await?;
    Ok(code)
}

/// Emails the code, or prints it in local dev, then answers `202 {"sent": true}` whether or
/// not an account exists, so neither request endpoint can probe emails.
async fn deliver_code(app: &App, email: &str, code: &str, purpose: Purpose) -> Result<Response> {
    if magic::print_code_instead(&app.site, email_configured(app)) {
        let what = match purpose {
            Purpose::SignIn => "Sign-in",
            Purpose::SignUp => "Sign-up",
        };
        console_log!("{what} code for {email}: {code}");
        return json(&serde_json::json!({ "sent": true }), 202);
    }
    let headers = Headers::new();
    headers.set(
        "Authorization",
        &format!("Bearer {}", app.secret("RESEND_API_KEY")?),
    )?;
    headers.set("Content-Type", "application/json")?;
    let body = magic::resend_body(&app.var("EMAIL_FROM")?, email, code, purpose);
    if let Err(e) = send(magic::RESEND_URL, Method::Post, headers, Some(body)).await {
        console_warn!("code email failed: {e}");
        return json_error("could not send the email; try again later", 502);
    }
    json(&serde_json::json!({ "sent": true }), 202)
}

/// `POST /api/auth/email`: emails a sign-in code.
async fn email_request(req: &mut Request, app: &App) -> Result<Response> {
    let body: EmailRequest = match read_json(req, SMALL_BODY_BYTES).await? {
        Ok(b) => b,
        Err(res) => return Ok(res),
    };
    let Some(email) = account::normalize_email(&body.email) else {
        return json_error("invalid email address", 400);
    };
    let now = now_ms();
    if !send_allowed(req, app, &email, now).await? {
        return json_error("too many sign-in emails; try again later", 429);
    }
    let code = issue_code(app, &email, Purpose::SignIn, None, now).await?;
    deliver_code(app, &email, &code, Purpose::SignIn).await
}

#[derive(Deserialize)]
struct PasswordBody {
    email: String,
    password: String,
}

fn length_error(e: &password::LengthError) -> Result<Response> {
    json_error(
        match e {
            password::LengthError::TooShort => "password must be at least 10 characters",
            password::LengthError::TooLong => "password must be at most 128 characters",
        },
        400,
    )
}

/// `POST /api/auth/signup`: emails a code. The account, with this password, is made only when
/// the code is entered (`code_verify`); until then the hash waits with the code.
async fn signup_request(req: &mut Request, app: &App) -> Result<Response> {
    let body: PasswordBody = match read_json(req, SMALL_BODY_BYTES).await? {
        Ok(b) => b,
        Err(res) => return Ok(res),
    };
    let Some(email) = account::normalize_email(&body.email) else {
        return json_error("invalid email address", 400);
    };
    if let Err(e) = password::check_length(&body.password) {
        return length_error(&e);
    }
    let now = now_ms();
    if !send_allowed(req, app, &email, now).await? {
        return json_error("too many sign-in emails; try again later", 429);
    }
    let hash = hash_password(&body.password).await?;
    let code = issue_code(app, &email, Purpose::SignUp, Some(&hash), now).await?;
    deliver_code(app, &email, &code, Purpose::SignUp).await
}

/// PBKDF2-HMAC-SHA256 through the runtime's WebCrypto, which runs natively; the same loop
/// compiled to wasm would cost several times the CPU.
async fn pbkdf2(secret: &str, salt: &[u8], iterations: u32) -> Result<Vec<u8>> {
    let crypto = Reflect::get(&js_sys::global(), &text("crypto"))?;
    let subtle = Reflect::get(&crypto, &text("subtle"))?;
    let call = |name: &str, args: Array| -> Result<JsFuture> {
        let f: Function = Reflect::get(&subtle, &text(name))?.unchecked_into();
        let p: Promise = f.apply(&subtle, &args)?.unchecked_into();
        Ok(JsFuture::from(p))
    };
    let key = call(
        "importKey",
        Array::of5(
            &text("raw"),
            &Uint8Array::from(secret.as_bytes()),
            &text("PBKDF2"),
            &JsValue::FALSE,
            &Array::of1(&text("deriveBits")),
        ),
    )?
    .await?;
    let params = Object::new();
    for (k, v) in [
        ("name", text("PBKDF2")),
        ("hash", text("SHA-256")),
        ("salt", Uint8Array::from(salt).into()),
        ("iterations", JsValue::from(iterations)),
    ] {
        Reflect::set(&params, &text(k), &v)?;
    }
    let bits = JsValue::from((password::HASH_BYTES * 8) as u32);
    let derived = call("deriveBits", Array::of3(&params, &key, &bits))?.await?;
    Ok(Uint8Array::new(&derived).to_vec())
}

async fn hash_password(secret: &str) -> Result<String> {
    let mut salt = [0u8; password::SALT_BYTES];
    getrandom::fill(&mut salt).map_err(|e| worker::Error::RustError(e.to_string()))?;
    let hash = pbkdf2(secret, &salt, password::ITERATIONS).await?;
    Ok(password::encode(password::ITERATIONS, &salt, &hash))
}

/// Spends the hashing work even without a stored password, so a miss takes as long as a
/// wrong guess and timing doesn't tell which accounts have one.
async fn password_ok(attempt: &str, stored: Option<&Stored>) -> Result<bool> {
    let (salt, iterations) = match stored {
        Some(s) => (&s.salt[..], s.iterations),
        None => (&password::DUMMY_SALT[..], password::ITERATIONS),
    };
    let derived = pbkdf2(attempt, salt, iterations).await?;
    Ok(stored.is_some_and(|s| password::matches(s, &derived)))
}

/// Counts one password try against `email` and this IP, per 15 minutes.
async fn password_try_allowed(req: &Request, app: &App, email: &str, now: u64) -> Result<bool> {
    let ip = client_ip(req)?;
    let secs = now / 1000;
    let limits = [
        (
            magic::rate_key_in("pw-email", email, secs, password::WINDOW_SECS),
            password::PER_EMAIL_LIMIT,
        ),
        (
            magic::rate_key_in("pw-ip", &ip, secs, password::WINDOW_SECS),
            password::PER_IP_LIMIT,
        ),
    ];
    rate_limit(app, &limits).await
}

#[derive(Deserialize)]
struct PasswordRow {
    id: String,
    password_hash: Option<String>,
}

/// `POST /api/auth/password`: signs in with email and password. Wrong email, wrong password
/// and an account without one all get the same `401`.
async fn password_sign_in(req: &mut Request, app: &App) -> Result<Response> {
    let body: PasswordBody = match read_json(req, SMALL_BODY_BYTES).await? {
        Ok(b) => b,
        Err(res) => return Ok(res),
    };
    let Some(email) = account::normalize_email(&body.email) else {
        return json_error("invalid email address", 400);
    };
    let now = now_ms();
    if !password_try_allowed(req, app, &email, now).await? {
        return json_error("too many password attempts; try again in 15 minutes", 429);
    }
    let db = app.db()?;
    let row: Option<PasswordRow> = db
        .prepare("SELECT id, password_hash FROM users WHERE email = ?1")
        .bind(&[text(&email)])?
        .first(None)
        .await?;
    let stored = row
        .as_ref()
        .and_then(|r| r.password_hash.as_deref())
        .and_then(password::parse);
    let ok = password_ok(&body.password, stored.as_ref()).await?;
    let (true, Some(row)) = (ok, row) else {
        return json_error("wrong email or password", 401);
    };
    let mut writes = Vec::new();
    let token = open_session(req, &db, &row.id, now, &mut writes)?;
    db.batch(writes).await?;
    let mut res = json(&serde_json::json!({ "signed_in": true }), 200)?;
    res.headers_mut().append(
        "Set-Cookie",
        &session::set_cookie(SESSION_COOKIE, &token, session::SESSION_TTL_SECS),
    )?;
    Ok(res)
}

/// `POST /api/handoff`: a page on the old address leaves this browser's saved progress
/// for the new address to pick up once (lib/moved.ts in the web app).
async fn store_handoff(
    req: &mut Request,
    app: &App,
    origin: Option<&str>,
    legacy: Option<&str>,
) -> Result<Response> {
    if !legacy.is_some_and(|l| moved::store_allowed(origin, l)) {
        return json_error("cross-site request refused", 403);
    }
    let body: serde_json::Value = match read_json(req, moved::MAX_BYTES).await? {
        Ok(b) => b,
        Err(res) => return Ok(res),
    };
    if !body.is_object() {
        return json_error("expected an object", 400);
    }
    let ip = req
        .headers()
        .get("CF-Connecting-IP")?
        .unwrap_or_else(|| "unknown".to_string());
    let limits = [(
        magic::rate_key("handoff", &ip, now_ms() / 1000),
        moved::PER_IP_LIMIT,
    )];
    if !rate_limit(app, &limits).await? {
        return json_error("too many hand-offs; try again later", 429);
    }
    let token = random_hex(session::TOKEN_BYTES)?;
    app.env
        .kv("STATEMENTS")?
        .put(&moved::key(&token), body.to_string())?
        .expiration_ttl(moved::TTL_SECS)
        .execute()
        .await?;
    json(&serde_json::json!({ "token": token }), 201)
}

/// `GET /api/handoff/<token>`: hands the stored progress over once, then forgets it.
async fn take_handoff(app: &App, rest: &str) -> Result<Response> {
    let Some(token) = moved::token_in(rest) else {
        return json_error("not found", 404);
    };
    let kv = app.env.kv("STATEMENTS")?;
    let key = moved::key(token);
    let Some(body) = kv.get(&key).text().await? else {
        return json_error("not found", 404);
    };
    kv.delete(&key).await?;
    let mut res = Response::ok(body)?;
    res.headers_mut().set("Content-Type", "application/json")?;
    res.headers_mut().set("Cache-Control", "no-store")?;
    Ok(res)
}

/// Counts one request against every `(key, limit)`; `false` means refuse.
async fn rate_limit(app: &App, limits: &[(String, u32)]) -> Result<bool> {
    let kv = app.env.kv("STATEMENTS")?;
    let mut next = Vec::with_capacity(limits.len());
    for (key, limit) in limits {
        let stored = kv.get(key).text().await?;
        match magic::next_count(stored.as_deref(), *limit) {
            Some(count) => next.push((key, count)),
            None => return Ok(false),
        }
    }
    for (key, count) in next {
        kv.put(key, count.to_string())?
            .expiration_ttl(magic::RATE_WINDOW_SECS)
            .execute()
            .await?;
    }
    Ok(true)
}

#[derive(Deserialize)]
struct CodeBody {
    email: String,
    code: String,
    purpose: String,
}

#[derive(Deserialize)]
struct CodeRow {
    code_hash: String,
    purpose: String,
    attempts: u32,
    expires_at: u64,
}

#[derive(Deserialize)]
struct PendingPassword {
    password_hash: Option<String>,
}

/// One answer for a wrong, expired, used-up or unknown code. `tries_left` is 0 once only a new
/// code will do, which is all it says; anyone can ask for a code for any email.
fn wrong_code(tries_left: u32) -> Result<Response> {
    json(
        &serde_json::json!({ "error": code::WRONG, "tries_left": tries_left }),
        400,
    )
}

/// `POST /api/auth/code {email, code, purpose}`: the right code signs in, or finishes a sign-up
/// with the password it was requested with (never replacing an existing account's password).
async fn code_verify(req: &mut Request, app: &App) -> Result<Response> {
    let body: CodeBody = match read_json(req, SMALL_BODY_BYTES).await? {
        Ok(b) => b,
        Err(res) => return Ok(res),
    };
    let (Some(email), Some(typed), Some(purpose)) = (
        account::normalize_email(&body.email),
        code::parse_input(&body.code),
        code::Purpose::parse(&body.purpose),
    ) else {
        return json_error("enter the email and the 6-digit code", 400);
    };
    let now = now_ms();
    let key = code::email_hash(&email);
    let db = app.db()?;
    // Counting the try in the same statement that reads the row keeps the limit exact even
    // when guesses arrive in parallel.
    let row: Option<CodeRow> = db
        .prepare(
            "UPDATE email_codes SET attempts = attempts + 1 \
             WHERE email_hash = ?1 AND expires_at > ?2 AND attempts < ?3 \
             RETURNING code_hash, purpose, attempts, expires_at",
        )
        .bind(&[text(&key), num(now), num(u64::from(code::MAX_TRIES))])?
        .first(None)
        .await?;
    let Some(row) = row else {
        return wrong_code(0);
    };
    let pending = code::Pending {
        code_hash: &row.code_hash,
        purpose: code::Purpose::parse(&row.purpose),
        attempts: row.attempts,
        expires_at_ms: row.expires_at,
    };
    match code::check(&pending, &email, &typed, purpose, now) {
        code::Check::Wrong { tries_left } => wrong_code(tries_left),
        code::Check::Gone => {
            db.prepare("DELETE FROM email_codes WHERE email_hash = ?1")
                .bind(&[text(&key)])?
                .run()
                .await?;
            wrong_code(0)
        }
        code::Check::Accept => {
            // Only the request that deletes the row signs in, so a code works once.
            let used: Option<PendingPassword> = db
                .prepare(
                    "DELETE FROM email_codes WHERE email_hash = ?1 AND code_hash = ?2 \
                     RETURNING password_hash",
                )
                .bind(&[text(&key), text(&row.code_hash)])?
                .first(None)
                .await?;
            let Some(used) = used else {
                return wrong_code(0);
            };
            let password = match purpose {
                Purpose::SignUp => used.password_hash.filter(|h| password::parse(h).is_some()),
                Purpose::SignIn => None,
            };
            let hint = email.split('@').next().unwrap_or_default().to_string();
            let profile = Profile {
                provider: "email",
                provider_user_id: email.clone(),
                email,
                display_name: None,
                avatar_url: None,
                username_hint: hint,
            };
            let token = sign_in(req, app, &profile, password.as_deref()).await?;
            let mut res = json(&serde_json::json!({ "signed_in": true }), 200)?;
            res.headers_mut().append(
                "Set-Cookie",
                &session::set_cookie(SESSION_COOKIE, &token, session::SESSION_TTL_SECS),
            )?;
            Ok(res)
        }
    }
}

struct Current {
    user_id: String,
    session_id: String,
}

async fn current(req: &Request, app: &App) -> Result<Option<Current>> {
    let Some(token) = cookie(req, SESSION_COOKIE)?.filter(|t| session::valid_token(t)) else {
        return Ok(None);
    };
    let session_id = session::token_hash(&token);
    let row: Option<UserIdRow> = app
        .db()?
        .prepare("SELECT user_id FROM sessions WHERE id = ?1 AND expires_at > ?2")
        .bind(&[text(&session_id), num(now_ms())])?
        .first(None)
        .await?;
    Ok(row.map(|r| Current {
        user_id: r.user_id,
        session_id,
    }))
}

macro_rules! signed_in {
    ($req:expr, $app:expr) => {
        match current($req, $app).await? {
            Some(c) => c,
            None => return json_error("not signed in", 401),
        }
    };
}

async fn logout(req: &Request, app: &App) -> Result<Response> {
    if let Some(c) = current(req, app).await? {
        app.db()?
            .prepare("DELETE FROM sessions WHERE id = ?1")
            .bind(&[text(&c.session_id)])?
            .run()
            .await?;
    }
    no_content(&[session::clear_cookie(SESSION_COOKIE)])
}

#[derive(Serialize, Deserialize)]
struct SessionRow {
    id: String,
    created_at: u64,
    expires_at: u64,
    user_agent: Option<String>,
}

async fn sessions_of(app: &App, c: &Current) -> Result<Vec<serde_json::Value>> {
    let rows: Vec<SessionRow> = app
        .db()?
        .prepare(
            "SELECT id, created_at, expires_at, user_agent FROM sessions \
             WHERE user_id = ?1 AND expires_at > ?2 ORDER BY created_at DESC",
        )
        .bind(&[text(&c.user_id), num(now_ms())])?
        .all()
        .await?
        .results()?;
    Ok(rows
        .into_iter()
        .map(|r| {
            serde_json::json!({
                "id": r.id,
                "created_at": r.created_at,
                "expires_at": r.expires_at,
                "user_agent": r.user_agent,
                "current": r.id == c.session_id,
            })
        })
        .collect())
}

async fn list_sessions(req: &Request, app: &App) -> Result<Response> {
    let c = signed_in!(req, app);
    json(
        &serde_json::json!({ "sessions": sessions_of(app, &c).await? }),
        200,
    )
}

async fn delete_session(req: &Request, app: &App, id: &str) -> Result<Response> {
    let c = signed_in!(req, app);
    if !session::valid_hex_id(id, 32) {
        return json_error("not found", 404);
    }
    let changes = app
        .db()?
        .prepare("DELETE FROM sessions WHERE id = ?1 AND user_id = ?2")
        .bind(&[text(id), text(&c.user_id)])?
        .run()
        .await?
        .meta()?
        .and_then(|m| m.changes)
        .unwrap_or(0);
    if changes == 0 {
        return json_error("not found", 404);
    }
    let cookies = if id == c.session_id {
        vec![session::clear_cookie(SESSION_COOKIE)]
    } else {
        Vec::new()
    };
    no_content(&cookies)
}

#[derive(Serialize, Deserialize)]
struct UserRow {
    id: String,
    email: String,
    username: String,
    display_name: Option<String>,
    avatar_url: Option<String>,
    created_at: u64,
    // Read to tell whether a password is set; never sent anywhere.
    #[serde(default, skip_serializing)]
    password_hash: Option<String>,
}

#[derive(Serialize, Deserialize)]
struct IdentityRow {
    provider: String,
    created_at: u64,
}

async fn load_user(db: &D1Database, user_id: &str) -> Result<Option<UserRow>> {
    db.prepare(
        "SELECT id, email, username, display_name, avatar_url, created_at, password_hash \
         FROM users WHERE id = ?1",
    )
    .bind(&[text(user_id)])?
    .first(None)
    .await
}

async fn load_settings(db: &D1Database, user_id: &str) -> Result<Settings> {
    let row: Option<SettingsRow> = db
        .prepare(
            "SELECT theme, editor_keymap, editor_font_size, new_per_day, interview_date, \
             target_companies, reminders, public_profile, daily_minutes, session_minutes, \
             availability, days_off, reminder_minutes, extra FROM user_settings WHERE user_id = ?1",
        )
        .bind(&[text(user_id)])?
        .first(None)
        .await?;
    Ok(row.map(SettingsRow::into_settings).unwrap_or_default())
}

async fn load_identities(db: &D1Database, user_id: &str) -> Result<Vec<IdentityRow>> {
    db.prepare("SELECT provider, created_at FROM identities WHERE user_id = ?1 ORDER BY created_at")
        .bind(&[text(user_id)])?
        .all()
        .await?
        .results()
}

async fn me_body(db: &D1Database, user_id: &str) -> Result<Option<serde_json::Value>> {
    let Some(user) = load_user(db, user_id).await? else {
        return Ok(None);
    };
    let providers: Vec<String> = load_identities(db, user_id)
        .await?
        .into_iter()
        .map(|i| i.provider)
        .collect();
    let settings = load_settings(db, user_id).await?;
    Ok(Some(serde_json::json!({
        "password": user.password_hash.is_some(),
        "user": user,
        "providers": providers,
        "settings": settings,
    })))
}

async fn get_me(req: &Request, app: &App) -> Result<Response> {
    let c = signed_in!(req, app);
    match me_body(&app.db()?, &c.user_id).await? {
        Some(body) => json(&body, 200),
        None => json_error("not signed in", 401),
    }
}

fn settings_upsert(
    db: &D1Database,
    user_id: &str,
    s: &Settings,
    now: u64,
) -> Result<D1PreparedStatement> {
    db.prepare(
        "INSERT INTO user_settings (user_id, theme, editor_keymap, editor_font_size, new_per_day, \
           interview_date, target_companies, reminders, public_profile, updated_at, \
           daily_minutes, session_minutes, availability, days_off, reminder_minutes, extra) \
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16) \
         ON CONFLICT (user_id) DO UPDATE SET theme = excluded.theme, \
           editor_keymap = excluded.editor_keymap, editor_font_size = excluded.editor_font_size, \
           new_per_day = excluded.new_per_day, interview_date = excluded.interview_date, \
           target_companies = excluded.target_companies, reminders = excluded.reminders, \
           public_profile = excluded.public_profile, updated_at = excluded.updated_at, \
           daily_minutes = excluded.daily_minutes, session_minutes = excluded.session_minutes, \
           availability = excluded.availability, days_off = excluded.days_off, \
           reminder_minutes = excluded.reminder_minutes, extra = excluded.extra",
    )
    .bind(&[
        text(user_id),
        text(s.theme.as_str()),
        text(s.editor_keymap.as_str()),
        num(u64::from(s.editor_font_size)),
        num(u64::from(s.new_per_day)),
        opt_text(s.interview_date.as_deref()),
        text(&serde_json::to_string(&s.target_companies)?),
        num(u64::from(s.reminders)),
        num(u64::from(s.public_profile)),
        num(now),
        num(u64::from(s.daily_minutes)),
        num(u64::from(s.session_minutes)),
        text(&serde_json::to_string(&s.availability)?),
        text(&serde_json::to_string(&s.days_off)?),
        s.reminder_minutes
            .map_or(JsValue::NULL, |m| num(u64::from(m))),
        text(&serde_json::to_string(&s.extra)?),
    ])
}

async fn patch_me(req: &mut Request, app: &App) -> Result<Response> {
    let c = signed_in!(req, app);
    let patch: MePatch = match read_json(req, ME_BODY_BYTES).await? {
        Ok(p) => p,
        Err(res) => return Ok(res),
    };
    let db = app.db()?;
    let Some(user) = load_user(&db, &c.user_id).await? else {
        return json_error("not signed in", 401);
    };
    let mut username = user.username.clone();
    if let Some(wanted) = patch.username {
        if let Err(e) = account::validate_username(&wanted) {
            return json_error(&e, 400);
        }
        if wanted != user.username && username_taken(&db, &wanted).await? {
            return json_error("that username is taken", 409);
        }
        username = wanted;
    }
    let mut display_name = user.display_name.clone();
    if let Some(wanted) = patch.display_name {
        display_name = match wanted.map(|n| account::validate_display_name(&n)) {
            None => None,
            Some(Ok(n)) if n.is_empty() => None,
            Some(Ok(n)) => Some(n),
            Some(Err(e)) => return json_error(&e, 400),
        };
    }
    let current_settings = load_settings(&db, &c.user_id).await?;
    let settings = match patch.settings {
        Some(p) => match current_settings.apply(p) {
            Ok(s) => s,
            Err(e) => return json_error(&e, 400),
        },
        None => current_settings.clone(),
    };

    // Only changed rows are written: D1's free tier counts row writes.
    let mut writes = Vec::new();
    if username != user.username || display_name != user.display_name {
        writes.push(
            db.prepare("UPDATE users SET username = ?2, display_name = ?3 WHERE id = ?1")
                .bind(&[
                    text(&c.user_id),
                    text(&username),
                    opt_text(display_name.as_deref()),
                ])?,
        );
    }
    if settings != current_settings {
        writes.push(settings_upsert(&db, &c.user_id, &settings, now_ms())?);
    }
    if !writes.is_empty()
        && let Err(e) = db.batch(writes).await
    {
        // Lost a race for the username between the check and the write.
        if e.to_string().contains("UNIQUE") {
            return json_error("that username is taken", 409);
        }
        return Err(e);
    }
    match me_body(&db, &c.user_id).await? {
        Some(body) => json(&body, 200),
        None => json_error("not signed in", 401),
    }
}

async fn delete_me(req: &Request, app: &App) -> Result<Response> {
    let c = signed_in!(req, app);
    let db = app.db()?;
    let Some(user) = load_user(&db, &c.user_id).await? else {
        return json_error("not signed in", 401);
    };
    // Best effort: the row goes in the batch below whatever Google says.
    if let Err(e) = gcal_unlink(app, &db, &c.user_id).await {
        console_warn!("google calendar unlink on account delete: {e}");
    }
    let uid = text(&c.user_id);
    let by_user = |table: &str, column: &str| {
        db.prepare(format!("DELETE FROM {table} WHERE {column} = ?1"))
            .bind(std::slice::from_ref(&uid))
    };
    db.batch(vec![
        by_user("reports", "user_id")?,
        by_user("feedback", "user_id")?,
        by_user("calendar_feeds", "user_id")?,
        by_user("calendar_links", "user_id")?,
        by_user("leetcode_solves", "user_id")?,
        by_user("leetcode_polls", "user_id")?,
        by_user("plans", "user_id")?,
        by_user("progress", "user_id")?,
        by_user("user_settings", "user_id")?,
        by_user("sessions", "user_id")?,
        by_user("identities", "user_id")?,
        db.prepare("DELETE FROM email_codes WHERE email_hash = ?1")
            .bind(&[text(&code::email_hash(&user.email))])?,
        by_user("users", "id")?,
    ])
    .await?;
    no_content(&[session::clear_cookie(SESSION_COOKIE)])
}

// Practice data only: the account, sign-in, calendar links and "I was asked this" reports stay.
async fn reset_me(req: &Request, app: &App) -> Result<Response> {
    let c = signed_in!(req, app);
    let db = app.db()?;
    let uid = text(&c.user_id);
    let by_user = |table: &str| {
        db.prepare(format!("DELETE FROM {table} WHERE user_id = ?1"))
            .bind(std::slice::from_ref(&uid))
    };
    db.batch(vec![
        by_user("plans")?,
        by_user("progress")?,
        by_user("user_settings")?,
    ])
    .await?;
    no_content(&[])
}

#[derive(Deserialize)]
struct SetPasswordBody {
    password: String,
    current_password: Option<String>,
}

#[derive(Deserialize)]
struct PasswordSessionRow {
    email: String,
    password_hash: Option<String>,
    created_at: u64,
}

fn password_refused(code: &str, message: &str) -> Result<Response> {
    json(&serde_json::json!({ "error": message, "code": code }), 403)
}

/// `POST /api/me/password`: adds or changes the password. Within 10 minutes of signing in, no
/// current password is needed; that is how a forgotten one is reset (sign in by link, then set
/// a new one). Later, changing one needs the current password, and adding one needs a fresh
/// sign-in.
async fn set_password(req: &mut Request, app: &App) -> Result<Response> {
    let c = signed_in!(req, app);
    let body: SetPasswordBody = match read_json(req, SMALL_BODY_BYTES).await? {
        Ok(b) => b,
        Err(res) => return Ok(res),
    };
    if let Err(e) = password::check_length(&body.password) {
        return length_error(&e);
    }
    let db = app.db()?;
    let row: Option<PasswordSessionRow> = db
        .prepare(
            "SELECT u.email, u.password_hash, s.created_at FROM sessions s \
             JOIN users u ON u.id = s.user_id WHERE s.id = ?1",
        )
        .bind(&[text(&c.session_id)])?
        .first(None)
        .await?;
    let Some(row) = row else {
        return json_error("not signed in", 401);
    };
    let now = now_ms();
    if !password_try_allowed(req, app, &row.email, now).await? {
        return json_error("too many password attempts; try again in 15 minutes", 429);
    }
    let stored = row.password_hash.as_deref().and_then(password::parse);
    if !password::recent_sign_in(row.created_at, now) {
        match (&stored, body.current_password.as_deref()) {
            (None, _) => return password_refused("reauth", "sign in again to add a password"),
            (Some(_), None) => {
                return password_refused("current_password", "current password required");
            }
            (Some(s), Some(current)) => {
                if !password_ok(current, Some(s)).await? {
                    return password_refused("wrong_password", "current password is wrong");
                }
            }
        }
    }
    let hash = hash_password(&body.password).await?;
    db.prepare("UPDATE users SET password_hash = ?1 WHERE id = ?2")
        .bind(&[text(&hash), text(&c.user_id)])?
        .run()
        .await?;
    no_content(&[])
}

async fn export_me(req: &Request, app: &App) -> Result<Response> {
    let c = signed_in!(req, app);
    let db = app.db()?;
    let Some(user) = load_user(&db, &c.user_id).await? else {
        return json_error("not signed in", 401);
    };
    let body = serde_json::json!({
        "exported_at": now_ms(),
        "user": user,
        "identities": load_identities(&db, &c.user_id).await?,
        "settings": load_settings(&db, &c.user_id).await?,
        "sessions": sessions_of(app, &c).await?,
        "progress": load_progress(&db, &c.user_id).await?,
        "plan": load_plan(&db, &c.user_id).await?,
        "calendar_feed": load_feed(&db, &c.user_id).await?,
        "reports": db
            .prepare("SELECT problem_id, company, season, created_at FROM reports WHERE user_id = ?1")
            .bind(&[text(&c.user_id)])?
            .all()
            .await?
            .results::<serde_json::Value>()?,
    });
    let mut res = json(&body, 200)?;
    res.headers_mut().set(
        "Content-Disposition",
        "attachment; filename=\"myleet-export.json\"",
    )?;
    Ok(res)
}

#[derive(Deserialize)]
struct PublicRow {
    username: String,
    display_name: Option<String>,
    avatar_url: Option<String>,
    summary_json: Option<String>,
    updated_at: Option<u64>,
}

async fn public_profile(app: &App, username: &str) -> Result<Response> {
    if account::validate_username(username).is_err() {
        return json_error("not found", 404);
    }
    // Private and missing profiles both 404, so the endpoint does not reveal accounts.
    let row: Option<PublicRow> = app
        .db()?
        .prepare(
            "SELECT u.username, u.display_name, u.avatar_url, p.summary_json, p.updated_at \
             FROM users u JOIN user_settings s ON s.user_id = u.id \
             LEFT JOIN progress p ON p.user_id = u.id \
             WHERE u.username = ?1 AND s.public_profile = 1",
        )
        .bind(&[text(username)])?
        .first(None)
        .await?;
    let Some(row) = row else {
        return json_error("not found", 404);
    };
    let summary: Option<PublicSummary> = row
        .summary_json
        .as_deref()
        .and_then(|s| serde_json::from_str(s).ok());
    let mut res = json(
        &serde_json::json!({
            "username": row.username,
            "display_name": row.display_name,
            "avatar_url": row.avatar_url,
            "summary": summary,
            "updated_at": row.updated_at,
        }),
        200,
    )?;
    res.headers_mut()
        .set("Cache-Control", PUBLIC_PROFILE_MAX_AGE)?;
    Ok(res)
}

#[derive(Serialize, Deserialize)]
struct ProgressRow {
    events_jsonl: String,
    version: i64,
    updated_at: u64,
    notes_json: Option<String>,
}

async fn load_progress(db: &D1Database, user_id: &str) -> Result<Option<ProgressRow>> {
    db.prepare(
        "SELECT events_jsonl, version, updated_at, notes_json FROM progress WHERE user_id = ?1",
    )
    .bind(&[text(user_id)])?
    .first(None)
    .await
}

async fn get_progress(req: &Request, app: &App) -> Result<Response> {
    let c = signed_in!(req, app);
    match load_progress(&app.db()?, &c.user_id).await? {
        Some(row) => json(&row, 200),
        None => json(
            &serde_json::json!({"events_jsonl": "", "version": 0, "updated_at": null, "notes_json": null}),
            200,
        ),
    }
}

async fn put_progress(req: &mut Request, app: &App) -> Result<Response> {
    let c = signed_in!(req, app);
    let declared = req
        .headers()
        .get("Content-Length")?
        .and_then(|n| n.parse::<usize>().ok());
    if declared.is_some_and(|n| n > sync::MAX_BODY_BYTES) {
        return json_error(&sync::PutError::TooLarge.message(), 413);
    }
    let put = match sync::parse_put(&req.bytes().await?) {
        Ok(put) => put,
        Err(e) => return json_error(&e.message(), e.status()),
    };
    let summary = put
        .summary
        .as_ref()
        .map(serde_json::to_string)
        .transpose()?;
    let now = now_ms();
    let db = app.db()?;
    let binds = [
        text(&c.user_id),
        text(&put.events_jsonl),
        num(now),
        opt_text(summary.as_deref()),
        opt_text(put.notes_json.as_deref()),
    ];
    let statement = match sync::plan(put.base_version) {
        Write::Insert => db
            .prepare(
                "INSERT INTO progress (user_id, events_jsonl, version, updated_at, summary_json, \
                   notes_json) \
                 VALUES (?1, ?2, 1, ?3, ?4, ?5) ON CONFLICT (user_id) DO NOTHING",
            )
            .bind(&binds)?,
        Write::Update { expected } => {
            let mut binds = binds.to_vec();
            binds.push(JsValue::from_f64(expected as f64));
            db.prepare(
                "UPDATE progress SET events_jsonl = ?2, version = version + 1, updated_at = ?3, \
                   summary_json = COALESCE(?4, summary_json), notes_json = COALESCE(?5, notes_json) \
                 WHERE user_id = ?1 AND version = ?6",
            )
            .bind(&binds)?
        }
    };
    let changes = statement
        .run()
        .await?
        .meta()?
        .and_then(|m| m.changes)
        .unwrap_or(0);
    match sync::outcome(put.base_version, changes) {
        Some(version) => json(
            &serde_json::json!({"version": version, "updated_at": now}),
            200,
        ),
        None => json(
            &serde_json::json!({
                "error": "stale base_version: merge with current and retry",
                "current": load_progress(&db, &c.user_id).await?,
            }),
            409,
        ),
    }
}

#[derive(Serialize, Deserialize)]
struct PlanRow {
    plan_json: String,
    updated_at: u64,
}

async fn load_plan(db: &D1Database, user_id: &str) -> Result<Option<serde_json::Value>> {
    let row: Option<PlanRow> = db
        .prepare("SELECT plan_json, updated_at FROM plans WHERE user_id = ?1")
        .bind(&[text(user_id)])?
        .first(None)
        .await?;
    Ok(row.map(|r| {
        serde_json::json!({
            "plan": serde_json::from_str::<serde_json::Value>(&r.plan_json).unwrap_or_default(),
            "updated_at": r.updated_at,
        })
    }))
}

async fn get_plan(req: &Request, app: &App) -> Result<Response> {
    let c = signed_in!(req, app);
    match load_plan(&app.db()?, &c.user_id).await? {
        Some(body) => json(&body, 200),
        None => json(&serde_json::json!({"plan": null, "updated_at": null}), 200),
    }
}

async fn put_plan(req: &mut Request, app: &App) -> Result<Response> {
    let c = signed_in!(req, app);
    let declared = req
        .headers()
        .get("Content-Length")?
        .and_then(|n| n.parse::<usize>().ok());
    if declared.is_some_and(|n| n > calendar::MAX_PLAN_BYTES) {
        return json_error("plan too large", 413);
    }
    let plan = match calendar::parse_plan(&req.bytes().await?) {
        Ok(p) => p,
        Err((status, message)) => return json_error(&message, status),
    };
    let now = now_ms();
    // The WHERE skips the write when nothing changed: D1 bills rows written.
    let changes = app
        .db()?
        .prepare(
            "INSERT INTO plans (user_id, plan_json, updated_at) VALUES (?1, ?2, ?3) \
             ON CONFLICT (user_id) DO UPDATE SET plan_json = excluded.plan_json, \
               updated_at = excluded.updated_at WHERE plans.plan_json != excluded.plan_json",
        )
        .bind(&[
            text(&c.user_id),
            text(&serde_json::to_string(&plan)?),
            num(now),
        ])?
        .run()
        .await?
        .meta()?
        .and_then(|m| m.changes)
        .unwrap_or(0);
    json(
        &serde_json::json!({"changed": changes > 0, "updated_at": now}),
        200,
    )
}

#[derive(Serialize, Deserialize)]
struct FeedRow {
    created_at: u64,
}

async fn load_feed(db: &D1Database, user_id: &str) -> Result<Option<FeedRow>> {
    db.prepare("SELECT created_at FROM calendar_feeds WHERE user_id = ?1")
        .bind(&[text(user_id)])?
        .first(None)
        .await
}

async fn feed_status(req: &Request, app: &App) -> Result<Response> {
    let c = signed_in!(req, app);
    let db = app.db()?;
    let feed = load_feed(&db, &c.user_id).await?;
    let plan: Option<FeedRow> = db
        .prepare("SELECT updated_at AS created_at FROM plans WHERE user_id = ?1")
        .bind(&[text(&c.user_id)])?
        .first(None)
        .await?;
    let google = load_link(&db, &c.user_id).await?;
    json(
        &serde_json::json!({
            "enabled": feed.is_some(),
            "created_at": feed.map(|f| f.created_at),
            "plan_updated_at": plan.map(|p| p.created_at),
            "google": {
                "connected": google.is_some(),
                "last_synced_at": google.and_then(|g| g.last_synced_at),
            },
        }),
        200,
    )
}

/// Creates the feed, or rotates it: the old URL stops working at once.
async fn create_feed(req: &Request, app: &App) -> Result<Response> {
    let c = signed_in!(req, app);
    let token = random_hex(session::TOKEN_BYTES)?;
    let now = now_ms();
    app.db()?
        .prepare(
            "INSERT INTO calendar_feeds (token_hash, user_id, created_at) VALUES (?1, ?2, ?3) \
             ON CONFLICT (user_id) DO UPDATE SET token_hash = excluded.token_hash, \
               created_at = excluded.created_at",
        )
        .bind(&[
            text(&session::token_hash(&token)),
            text(&c.user_id),
            num(now),
        ])?
        .run()
        .await?;
    let mut body = serde_json::to_value(calendar::links(&app.site, &token))?;
    body["created_at"] = serde_json::json!(now);
    json(&body, 201)
}

async fn delete_feed(req: &Request, app: &App) -> Result<Response> {
    let c = signed_in!(req, app);
    app.db()?
        .prepare("DELETE FROM calendar_feeds WHERE user_id = ?1")
        .bind(&[text(&c.user_id)])?
        .run()
        .await?;
    no_content(&[])
}

#[derive(Deserialize)]
struct FeedLookup {
    user_id: String,
    plan_json: Option<String>,
    settings_user: Option<String>,
    reminder_minutes: Option<u32>,
}

/// `GET /api/calendar/<token>.ics`. No cookie: calendar apps fetch it themselves.
async fn serve_feed(app: &App, rest: &str) -> Result<Response> {
    let Some(token) = calendar::feed_token(rest) else {
        return json_error("not found", 404);
    };
    let row: Option<FeedLookup> = app
        .db()?
        .prepare(
            "SELECT f.user_id, p.plan_json, s.user_id AS settings_user, s.reminder_minutes \
             FROM calendar_feeds f LEFT JOIN plans p ON p.user_id = f.user_id \
             LEFT JOIN user_settings s ON s.user_id = f.user_id WHERE f.token_hash = ?1",
        )
        .bind(&[text(&session::token_hash(token))])?
        .first(None)
        .await?;
    let Some(row) = row else {
        return json_error("not found", 404);
    };
    let plan = row.plan_json.as_deref().and_then(|j| {
        serde_json::from_str(j)
            .map_err(|e| console_warn!("stored plan unreadable: {e}"))
            .ok()
    });
    let reminder = if row.settings_user.is_some() {
        row.reminder_minutes
    } else {
        Settings::default().reminder_minutes
    };
    let ics = calendar::render(plan.as_ref(), &app.site, reminder, &row.user_id);
    let headers = Headers::new();
    headers.set("Content-Type", "text/calendar; charset=utf-8")?;
    headers.set("Cache-Control", calendar::FEED_CACHE)?;
    headers.set("Content-Disposition", "inline; filename=\"myleet.ics\"")?;
    Ok(Response::ok(ics)?.with_headers(headers))
}

#[derive(Serialize, Deserialize)]
struct MineRow {
    company: String,
    season: Option<String>,
}

/// Public counts (threshold applied) plus, when signed in, the learner's own reports.
async fn reports_body(db: &D1Database, problem: &str, user: Option<&str>) -> Result<Response> {
    let rows: Vec<CompanyCount> = db
        .prepare(
            "SELECT company, COUNT(*) AS count FROM reports WHERE problem_id = ?1 GROUP BY company",
        )
        .bind(&[text(problem)])?
        .all()
        .await?
        .results()?;
    let mine: Vec<MineRow> = match user {
        Some(uid) => db
            .prepare("SELECT company, season FROM reports WHERE problem_id = ?1 AND user_id = ?2")
            .bind(&[text(problem), text(uid)])?
            .all()
            .await?
            .results()?,
        None => Vec::new(),
    };
    json(
        &serde_json::json!({ "counts": reports::public_counts(rows), "mine": mine }),
        200,
    )
}

/// `GET /api/reports?problem=<id>`. Public; signed in also returns `mine`.
async fn get_reports(req: &Request, app: &App) -> Result<Response> {
    let Some(problem) = query_param(req, "problem")?.filter(|p| reports::valid_problem(p)) else {
        return json_error("unknown problem", 400);
    };
    let user = current(req, app).await?.map(|c| c.user_id);
    reports_body(&app.db()?, &problem, user.as_deref()).await
}

/// `GET /api/reports/company?company=<slug>`: that company's problems with enough reporters.
async fn get_company_reports(req: &Request, app: &App) -> Result<Response> {
    let Some(company) = query_param(req, "company")?.filter(|c| reports::valid_company(c)) else {
        return json_error("unknown company", 400);
    };
    let rows: Vec<ProblemCount> = app
        .db()?
        .prepare(
            "SELECT problem_id AS problem, COUNT(*) AS count FROM reports WHERE company = ?1 GROUP BY problem_id",
        )
        .bind(&[text(&company)])?
        .all()
        .await?
        .results()?;
    let mut res = json(
        &serde_json::json!({ "problems": reports::public_problems(rows) }),
        200,
    )?;
    res.headers_mut()
        .set("Cache-Control", "public, max-age=600")?;
    Ok(res)
}

/// `POST /api/reports {problem, company, season?, reported}`: adds or removes one report.
async fn post_report(req: &mut Request, app: &App) -> Result<Response> {
    let c = signed_in!(req, app);
    let r = match read_json::<reports::Report>(req, SMALL_BODY_BYTES).await? {
        Ok(r) => r,
        Err(res) => return Ok(res),
    };
    if let Err(message) = reports::check(&r) {
        return json_error(message, 400);
    }
    let now = now_ms();
    let limit = [(
        magic::rate_key("report", &c.user_id, now / 1000),
        reports::PER_USER_LIMIT,
    )];
    if !rate_limit(app, &limit).await? {
        return json_error("too many reports; try again later", 429);
    }
    let db = app.db()?;
    let ids = [text(&c.user_id), text(&r.problem), text(&r.company)];
    if r.reported {
        db.prepare(
            "INSERT INTO reports (user_id, problem_id, company, season, created_at) \
             VALUES (?1, ?2, ?3, ?4, ?5) \
             ON CONFLICT (user_id, problem_id, company) DO UPDATE SET season = excluded.season",
        )
        .bind(&[
            ids[0].clone(),
            ids[1].clone(),
            ids[2].clone(),
            opt_text(r.season.as_deref()),
            num(now),
        ])?
    } else {
        db.prepare("DELETE FROM reports WHERE user_id = ?1 AND problem_id = ?2 AND company = ?3")
            .bind(&ids)?
    }
    .run()
    .await?;
    reports_body(&db, &r.problem, Some(&c.user_id)).await
}

#[derive(Deserialize)]
struct EmailRow {
    email: String,
}

/// `POST /api/feedback`: stores a message from the feedback dialog, guest or signed in, and
/// emails it on when `RESEND_API_KEY` and `FEEDBACK_TO` are both set.
async fn post_feedback(req: &mut Request, app: &App) -> Result<Response> {
    let f = match read_json::<feedback::Feedback>(req, SMALL_BODY_BYTES).await? {
        Ok(f) => f,
        Err(res) => return Ok(res),
    };
    let message = match feedback::check(&f) {
        Ok(m) => m.to_string(),
        Err(e) => return json_error(e, 400),
    };
    let me = current(req, app).await?;
    let now = now_ms();
    let mut limits = vec![(
        magic::rate_key("feedback-ip", &client_ip(req)?, now / 1000),
        feedback::PER_IP_LIMIT,
    )];
    if let Some(c) = &me {
        limits.push((
            magic::rate_key("feedback", &c.user_id, now / 1000),
            feedback::PER_USER_LIMIT,
        ));
    }
    if !rate_limit(app, &limits).await? {
        return json_error("too much feedback at once; try again later", 429);
    }
    let db = app.db()?;
    let user_id = me.as_ref().map(|c| c.user_id.as_str());
    let email = match (user_id, f.reply) {
        (Some(id), true) => db
            .prepare("SELECT email FROM users WHERE id = ?1")
            .bind(&[text(id)])?
            .first::<EmailRow>(None)
            .await?
            .map(|r| r.email),
        _ => None,
    };
    let user_agent =
        feedback::clip_user_agent(&req.headers().get("User-Agent")?.unwrap_or_default());
    db.prepare(
        "INSERT INTO feedback (id, user_id, email, page, message, user_agent, created_at) \
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
    )
    .bind(&[
        text(&random_hex(USER_ID_BYTES)?),
        opt_text(user_id),
        opt_text(email.as_deref()),
        text(&f.page),
        text(&message),
        text(&user_agent),
        num(now),
    ])?
    .run()
    .await?;
    let key = app.env.secret("RESEND_API_KEY").ok().map(|v| v.to_string());
    let to = app.env.secret("FEEDBACK_TO").ok().map(|v| v.to_string());
    if let (Some(key), Some(to)) = (key, to) {
        let headers = Headers::new();
        headers.set("Authorization", &format!("Bearer {key}"))?;
        headers.set("Content-Type", "application/json")?;
        let body = feedback::resend_body(&feedback::Mail {
            from: &app.var("EMAIL_FROM")?,
            to: &to,
            reply_to: email.as_deref(),
            message: &message,
            page: &f.page,
            user_id,
            user_agent: &user_agent,
        });
        // Stored already, so a failed email only loses the notification.
        if let Err(e) = send(magic::RESEND_URL, Method::Post, headers, Some(body)).await {
            console_warn!("feedback email failed: {e}");
        }
    }
    json(&serde_json::json!({ "sent": true }), 201)
}

/// `GET /api/github-stars`: the repo's star count, cached in KV for an hour. `null` when GitHub
/// does not answer, so the link still shows without a number.
async fn github_stars(app: &App) -> Result<Response> {
    let kv = app.env.kv("STATEMENTS")?;
    let mut stars = kv
        .get(feedback::STARS_KEY)
        .text()
        .await?
        .and_then(|s| s.parse::<u64>().ok());
    if stars.is_none() {
        let headers = Headers::new();
        headers.set("User-Agent", "myleet")?;
        headers.set("Accept", "application/vnd.github+json")?;
        match send(feedback::REPO_API, Method::Get, headers, None).await {
            Ok(body) => stars = feedback::parse_stars(&body),
            Err(e) => console_warn!("github stars: {e}"),
        }
        if let Some(n) = stars {
            kv.put(feedback::STARS_KEY, n.to_string())?
                .expiration_ttl(feedback::STARS_TTL_SECS)
                .execute()
                .await?;
        }
    }
    let mut res = Response::from_json(&serde_json::json!({ "stars": stars }))?;
    res.headers_mut()
        .set("Cache-Control", "public, max-age=3600")?;
    Ok(res)
}

#[derive(Deserialize)]
struct LinkRow {
    refresh_token_enc: String,
    calendar_id: String,
    sync_token: Option<String>,
    event_map: String,
    busy_json: Option<String>,
    busy_fetched_at: Option<u64>,
    last_synced_at: Option<u64>,
}

async fn load_link(db: &D1Database, user_id: &str) -> Result<Option<LinkRow>> {
    db.prepare(
        "SELECT refresh_token_enc, calendar_id, sync_token, event_map, busy_json, \
         busy_fetched_at, last_synced_at FROM calendar_links WHERE user_id = ?1 AND provider = ?2",
    )
    .bind(&[text(user_id), text(gcal::PROVIDER)])?
    .first(None)
    .await
}

async fn delete_link(db: &D1Database, user_id: &str) -> Result<()> {
    db.prepare("DELETE FROM calendar_links WHERE user_id = ?1 AND provider = ?2")
        .bind(&[text(user_id), text(gcal::PROVIDER)])?
        .run()
        .await?;
    Ok(())
}

/// Where the connect flow lands: `/plan?gcal=connected`, or the reason it stopped.
fn gcal_done(app: &App, outcome: &str) -> Result<Response> {
    redirect(
        &format!("{}/plan?gcal={outcome}", app.site),
        &[session::clear_cookie(CAL_STATE_COOKIE)],
    )
}

fn token_key(app: &App) -> Result<[u8; calsync::KEY_BYTES]> {
    calsync::key_from_base64(&app.secret("CALENDAR_TOKEN_KEY")?).map_err(worker::Error::RustError)
}

fn nonce() -> Result<[u8; calsync::NONCE_BYTES]> {
    let mut n = [0u8; calsync::NONCE_BYTES];
    getrandom::fill(&mut n).map_err(|e| worker::Error::RustError(e.to_string()))?;
    Ok(n)
}

fn form_headers() -> Result<Headers> {
    let headers = Headers::new();
    headers.set("Accept", "application/json")?;
    headers.set("Content-Type", "application/x-www-form-urlencoded")?;
    headers.set("User-Agent", USER_AGENT)?;
    Ok(headers)
}

fn google_headers(token: &str) -> Result<Headers> {
    let headers = bearer_headers(token, "application/json")?;
    headers.set("Content-Type", "application/json")?;
    Ok(headers)
}

async fn google_secret(app: &App) -> Result<(String, String)> {
    Ok((
        client_id(app, Provider::Google)?,
        app.secret("GOOGLE_CLIENT_SECRET")?,
    ))
}

/// `GET /api/calendar/google/connect`: off to Google's consent screen.
async fn gcal_connect(req: &Request, app: &App) -> Result<Response> {
    if current(req, app).await?.is_none() {
        return gcal_done(app, "signin");
    }
    let state = random_hex(oauth::STATE_BYTES)?;
    // `?interviews` also asks to read events, for "Find interviews in Google Calendar".
    let find = query_param(req, "interviews")?.is_some() && find_interviews_on(app);
    let url = gcal::authorize_url(
        &client_id(app, Provider::Google)?,
        &gcal::redirect_uri(&app.site),
        &state,
        find,
    );
    let mut cookies = vec![session::set_cookie(
        CAL_STATE_COOKIE,
        &state,
        session::STATE_TTL_SECS,
    )];
    if find {
        cookies.push(session::set_cookie(
            CAL_FIND_COOKIE,
            "1",
            session::STATE_TTL_SECS,
        ));
    }
    redirect(&url, &cookies)
}

/// Back to Your goals, where the interviews list runs the search (`ok`) or says why not.
fn find_done(app: &App, outcome: &str) -> Result<Response> {
    redirect(
        &format!("{}/settings?find-interviews={outcome}#goals", app.site),
        &[
            session::clear_cookie(CAL_STATE_COOKIE),
            session::clear_cookie(CAL_FIND_COOKIE),
        ],
    )
}

/// `GET /api/calendar/google/callback`: keeps the refresh token (sealed) and creates
/// the myleet calendar every session goes into.
async fn gcal_callback(req: &Request, app: &App) -> Result<Response> {
    let Some(c) = current(req, app).await? else {
        return gcal_done(app, "signin");
    };
    let code = match oauth::check_callback(
        query_param(req, "code")?.as_deref(),
        query_param(req, "state")?.as_deref(),
        query_param(req, "error")?.as_deref(),
        cookie(req, CAL_STATE_COOKIE)?.as_deref(),
    ) {
        Ok(code) => code.to_string(),
        Err(f) => return gcal_done(app, f.as_str()),
    };
    let key = match token_key(app) {
        Ok(k) => k,
        Err(e) => {
            console_error!("google calendar connect: {e}");
            return gcal_done(app, "upstream");
        }
    };
    let (id, secret) = google_secret(app).await?;
    let (status, reply) = call(
        gcal::TOKEN_URL,
        Method::Post,
        form_headers()?,
        Some(gcal::code_request(
            &id,
            &secret,
            &code,
            &gcal::redirect_uri(&app.site),
        )),
    )
    .await?;
    let grant = match gcal::parse_grant(&reply) {
        Ok(g) if status == 200 => g,
        _ => {
            console_warn!("google calendar connect: token exchange returned {status}");
            return gcal_done(app, "upstream");
        }
    };
    let Some(refresh) = grant.refresh_token else {
        console_warn!("google calendar connect: no refresh token");
        return gcal_done(app, "upstream");
    };
    if !gcal::has_scopes(&grant.scope) {
        revoke(&refresh).await;
        return gcal_done(app, "scope");
    }
    let find = cookie(req, CAL_FIND_COOKIE)?.is_some();
    // Adding event reading to a link that already syncs: keep its calendar and sync
    // state, and only swap in the token that carries the extra scope.
    if find && let Some(_old) = load_link(&app.db()?, &c.user_id).await? {
        let sealed = calsync::seal(
            &key,
            nonce()?,
            &calsync::token_aad(gcal::PROVIDER, &c.user_id),
            &refresh,
        );
        app.db()?
            .prepare("UPDATE calendar_links SET refresh_token_enc = ?1, updated_at = ?2 WHERE user_id = ?3 AND provider = ?4")
            .bind(&[text(&sealed), num(now_ms()), text(&c.user_id), text(gcal::PROVIDER)])?
            .run()
            .await?;
        return find_done(
            app,
            if gcal::can_read(&grant.scope) {
                "ok"
            } else {
                "denied"
            },
        );
    }
    let (status, reply) = call(
        gcal::CALENDARS_URL,
        Method::Post,
        google_headers(&grant.access_token)?,
        Some(gcal::calendar_body()),
    )
    .await?;
    let calendar_id = match gcal::parse_calendar_id(&reply) {
        Ok(id) if (200..300).contains(&status) => id,
        _ => {
            console_warn!("google calendar connect: calendars.insert returned {status}");
            revoke(&refresh).await;
            return gcal_done(app, "upstream");
        }
    };
    let db = app.db()?;
    // Connecting again replaces the link; the calendar we made before goes with it.
    if let Some(old) = load_link(&db, &c.user_id).await? {
        let (status, _) = call(
            &gcal::calendar_url(&old.calendar_id),
            Method::Delete,
            bearer_headers(&grant.access_token, "application/json")?,
            None,
        )
        .await?;
        if !(200..300).contains(&status) {
            console_warn!("google calendar reconnect: old calendar delete returned {status}");
        }
    }
    let sealed = calsync::seal(
        &key,
        nonce()?,
        &calsync::token_aad(gcal::PROVIDER, &c.user_id),
        &refresh,
    );
    let now = now_ms();
    db.prepare(
        "INSERT INTO calendar_links (user_id, provider, refresh_token_enc, calendar_id, \
           created_at, updated_at) VALUES (?1, ?2, ?3, ?4, ?5, ?5) \
         ON CONFLICT (user_id, provider) DO UPDATE SET \
           refresh_token_enc = excluded.refresh_token_enc, calendar_id = excluded.calendar_id, \
           sync_token = NULL, event_map = '{}', busy_json = NULL, busy_fetched_at = NULL, \
           last_synced_at = NULL, updated_at = excluded.updated_at",
    )
    .bind(&[
        text(&c.user_id),
        text(gcal::PROVIDER),
        text(&sealed),
        text(&calendar_id),
        num(now),
    ])?
    .run()
    .await?;
    if find {
        return find_done(
            app,
            if gcal::can_read(&grant.scope) {
                "ok"
            } else {
                "denied"
            },
        );
    }
    gcal_done(app, "connected")
}

/// `GET /api/calendar/google/interviews`: events in the next 90 days that look like
/// interviews. `access: false` means the link can't read events yet.
async fn gcal_interviews(req: &Request, app: &App) -> Result<Response> {
    if !find_interviews_on(app) {
        return json_error("not found", 404);
    }
    let c = signed_in!(req, app);
    let db = app.db()?;
    let Some(row) = load_link(&db, &c.user_id).await? else {
        return not_connected();
    };
    let Some(grant) = gcal_grant(app, &db, &c.user_id, &row).await? else {
        return not_connected();
    };
    if !gcal::can_read(&grant.scope) {
        return json(
            &serde_json::json!({ "connected": true, "access": false }),
            200,
        );
    }
    let (status, reply) = call(
        &gcal::find_url(now_ms() as i64),
        Method::Get,
        bearer_headers(&grant.access_token, "application/json")?,
        None,
    )
    .await?;
    if status != 200 {
        console_warn!("google find interviews returned {status}");
        return json_error(
            "Google Calendar isn't answering right now; try again soon",
            502,
        );
    }
    let found = gcal::parse_found(&reply).map_err(worker::Error::RustError)?;
    json(
        &serde_json::json!({ "connected": true, "access": true, "found": found }),
        200,
    )
}

/// Revokes the whole grant at Google; failures only get logged.
async fn revoke(refresh_token: &str) {
    match call(
        gcal::REVOKE_URL,
        Method::Post,
        match form_headers() {
            Ok(h) => h,
            Err(_) => return,
        },
        Some(gcal::revoke_request(refresh_token)),
    )
    .await
    {
        Ok((200, _)) => {}
        Ok((status, _)) => console_warn!("google revoke returned {status}"),
        Err(e) => console_warn!("google revoke: {e}"),
    }
}

/// A fresh access token for this user's own link, or `None` once Google says the
/// grant is gone (the link is deleted then, so the page offers Connect again).
async fn gcal_access(
    app: &App,
    db: &D1Database,
    user_id: &str,
    row: &LinkRow,
) -> Result<Option<String>> {
    Ok(gcal_grant(app, db, user_id, row)
        .await?
        .map(|g| g.access_token))
}

/// The refreshed grant, with the scopes Google says it carries.
async fn gcal_grant(
    app: &App,
    db: &D1Database,
    user_id: &str,
    row: &LinkRow,
) -> Result<Option<gcal::Grant>> {
    let refresh = calsync::open(
        &token_key(app)?,
        &calsync::token_aad(gcal::PROVIDER, user_id),
        &row.refresh_token_enc,
    )
    .map_err(worker::Error::RustError)?;
    let (id, secret) = google_secret(app).await?;
    let (status, reply) = call(
        gcal::TOKEN_URL,
        Method::Post,
        form_headers()?,
        Some(gcal::refresh_request(&id, &secret, &refresh)),
    )
    .await?;
    if gcal::is_invalid_grant(status, &reply) {
        delete_link(db, user_id).await?;
        return Ok(None);
    }
    if status != 200 {
        return Err(worker::Error::RustError(format!(
            "google token refresh returned {status}"
        )));
    }
    gcal::parse_grant(&reply)
        .map(Some)
        .map_err(worker::Error::RustError)
}

fn not_connected() -> Result<Response> {
    json(&serde_json::json!({ "connected": false }), 200)
}

/// One calendar write; `false` leaves the map as it was so the next sync retries.
async fn gcal_write(token: &str, calendar: &str, op: &Op, reminder: Option<u32>) -> Result<bool> {
    let ok = |s: u16| (200..300).contains(&s);
    let patch = |id: &str, body: String| {
        let url = gcal::event_url(calendar, id);
        async move { call(&url, Method::Patch, google_headers(token)?, Some(body)).await }
    };
    Ok(match op {
        Op::Insert(id, w) => {
            let body = gcal::event_body(w, Some(id), reminder);
            let (s, _) = call(
                &gcal::events_url(calendar),
                Method::Post,
                google_headers(token)?,
                Some(body),
            )
            .await?;
            // The id exists: a retry of our own insert, or an event deleted earlier.
            ok(s) || (s == 409 && ok(patch(id, gcal::event_body(w, None, reminder)).await?.0))
        }
        Op::Patch(id, w) => {
            let (s, _) = patch(id, gcal::event_body(w, None, reminder)).await?;
            ok(s)
        }
        Op::Delete(_, id) => {
            let (s, _) = call(
                &gcal::event_url(calendar, id),
                Method::Delete,
                bearer_headers(token, "application/json")?,
                None,
            )
            .await?;
            ok(s) || s == 404 || s == 410
        }
    })
}

/// `POST /api/calendar/google/sessions` with `{sessions}` from the plan: makes the
/// myleet calendar match the sessions of the next four weeks.
async fn gcal_sessions(req: &mut Request, app: &App) -> Result<Response> {
    let c = signed_in!(req, app);
    let declared = req
        .headers()
        .get("Content-Length")?
        .and_then(|n| n.parse::<usize>().ok());
    if declared.is_some_and(|n| n > calsync::MAX_BODY_BYTES) {
        return json_error("sessions too large", 413);
    }
    let sessions = match calsync::parse_sessions(&req.bytes().await?) {
        Ok(s) => s,
        Err((status, message)) => return json_error(&message, status),
    };
    let db = app.db()?;
    let Some(row) = load_link(&db, &c.user_id).await? else {
        return not_connected();
    };
    let Some(token) = gcal_access(app, &db, &c.user_id, &row).await? else {
        return not_connected();
    };
    let reminder = load_settings(&db, &c.user_id).await?.reminder_minutes;
    let now = now_ms();
    let mut map: EventMap = serde_json::from_str(&row.event_map).unwrap_or_default();
    let want = calsync::wanted(&sessions, &app.site, now as i64);
    let ops = calsync::diff(&mut map, &want, now as i64, gcal::event_id);
    let mut failed = 0;
    for op in ops.iter().take(calsync::MAX_OPS) {
        if gcal_write(&token, &row.calendar_id, op, reminder).await? {
            calsync::applied(&mut map, op);
        } else {
            failed += 1;
        }
    }
    db.prepare(
        "UPDATE calendar_links SET event_map = ?1, last_synced_at = ?2, updated_at = ?2 \
         WHERE user_id = ?3 AND provider = ?4",
    )
    .bind(&[
        text(&serde_json::to_string(&map)?),
        num(now),
        text(&c.user_id),
        text(gcal::PROVIDER),
    ])?
    .run()
    .await?;
    json(
        &serde_json::json!({
            "connected": true,
            "failed": failed,
            "more": ops.len() > calsync::MAX_OPS,
            "last_synced_at": now,
        }),
        200,
    )
}

enum Listing {
    Done(Vec<Remote>, Option<String>),
    /// The sync token expired (410): list everything again.
    Gone,
    /// An error or too many pages: trust none of it and keep the old token.
    Partial,
}

async fn list_events(token: &str, calendar: &str, sync: Option<&str>) -> Result<Listing> {
    let mut items = Vec::new();
    let mut page: Option<String> = None;
    for _ in 0..gcal::MAX_PAGES {
        let (s, reply) = call(
            &gcal::list_url(calendar, sync, page.as_deref()),
            Method::Get,
            bearer_headers(token, "application/json")?,
            None,
        )
        .await?;
        if s == 410 && sync.is_some() {
            return Ok(Listing::Gone);
        }
        if !(200..300).contains(&s) {
            console_warn!("google events.list returned {s}");
            return Ok(Listing::Partial);
        }
        let Ok(p) = gcal::parse_page(&reply).map_err(|e| console_warn!("{e}")) else {
            return Ok(Listing::Partial);
        };
        items.extend(p.items);
        match p.next_page {
            Some(next) => page = Some(next),
            None => return Ok(Listing::Done(items, p.next_sync)),
        }
    }
    Ok(Listing::Partial)
}

/// `GET /api/calendar/google/state`: sessions moved or deleted in Google since the
/// last read, and busy time on the primary calendar for the next four weeks.
async fn gcal_state(req: &Request, app: &App) -> Result<Response> {
    let c = signed_in!(req, app);
    let db = app.db()?;
    let Some(row) = load_link(&db, &c.user_id).await? else {
        return not_connected();
    };
    let Some(token) = gcal_access(app, &db, &c.user_id, &row).await? else {
        return not_connected();
    };
    let now = now_ms();
    let mut map: EventMap = serde_json::from_str(&row.event_map).unwrap_or_default();
    let mut sync = row.sync_token.clone();
    let mut listing = list_events(&token, &row.calendar_id, sync.as_deref()).await?;
    if let Listing::Gone = listing {
        listing = list_events(&token, &row.calendar_id, None).await?;
        sync = None;
    }
    let (moves, skips) = match listing {
        Listing::Done(items, next) => {
            let full = sync.is_none();
            sync = next.or(sync);
            calsync::changes(&mut map, &items, full, now as i64)
        }
        _ => (Vec::new(), Vec::new()),
    };

    let cached = row
        .busy_json
        .as_deref()
        .filter(|_| {
            row.busy_fetched_at
                .is_some_and(|t| now.saturating_sub(t) < calsync::BUSY_TTL_MS)
        })
        .and_then(|j| serde_json::from_str::<Vec<myleet_core::planner::Busy>>(j).ok());
    let (busy, fetched_at) = match cached {
        Some(b) => (Some(b), row.busy_fetched_at),
        None => {
            let (s, reply) = call(
                gcal::FREEBUSY_URL,
                Method::Post,
                google_headers(&token)?,
                Some(gcal::freebusy_body(
                    now as i64,
                    now as i64 + calsync::HORIZON_MS,
                )),
            )
            .await?;
            match gcal::parse_freebusy(&reply) {
                Ok(b) if s == 200 => (Some(b), Some(now)),
                Ok(_) | Err(_) => {
                    console_warn!(
                        "google free/busy returned {s}; the next four weeks count as busy"
                    );
                    (None, None)
                }
            }
        }
    };
    db.prepare(
        "UPDATE calendar_links SET event_map = ?1, sync_token = ?2, busy_json = ?3, \
           busy_fetched_at = ?4, last_synced_at = ?5, updated_at = ?5 \
         WHERE user_id = ?6 AND provider = ?7",
    )
    .bind(&[
        text(&serde_json::to_string(&map)?),
        opt_text(sync.as_deref()),
        match &busy {
            Some(b) => text(&serde_json::to_string(b)?),
            None => JsValue::NULL,
        },
        fetched_at.map_or(JsValue::NULL, num),
        num(now),
        text(&c.user_id),
        text(gcal::PROVIDER),
    ])?
    .run()
    .await?;
    json(
        &serde_json::json!({
            "connected": true,
            "moves": moves,
            "skips": skips,
            "busy_complete": busy.is_some(),
            "busy": busy.unwrap_or_else(|| calsync::all_busy(now as i64)),
            "last_synced_at": now,
        }),
        200,
    )
}

/// Deletes the myleet calendar, revokes the grant and drops the row. Google failures
/// are logged and the row goes anyway, so the learner is never stuck connected.
async fn gcal_unlink(app: &App, db: &D1Database, user_id: &str) -> Result<()> {
    let Some(row) = load_link(db, user_id).await? else {
        return Ok(());
    };
    let refresh = token_key(app).ok().and_then(|k| {
        calsync::open(
            &k,
            &calsync::token_aad(gcal::PROVIDER, user_id),
            &row.refresh_token_enc,
        )
        .ok()
    });
    match gcal_access(app, db, user_id, &row).await {
        Ok(Some(token)) => {
            let deleted = call(
                &gcal::calendar_url(&row.calendar_id),
                Method::Delete,
                bearer_headers(&token, "application/json")?,
                None,
            )
            .await;
            match deleted {
                Ok((s, _)) if (200..300).contains(&s) || s == 404 || s == 410 => {}
                Ok((s, _)) => console_warn!("google calendar delete returned {s}"),
                Err(e) => console_warn!("google calendar delete: {e}"),
            }
        }
        Ok(None) => {}
        Err(e) => console_warn!("google calendar unlink: {e}"),
    }
    if let Some(r) = refresh {
        revoke(&r).await;
    }
    delete_link(db, user_id).await
}

/// `POST /api/calendar/google/disconnect`.
async fn gcal_disconnect(req: &Request, app: &App) -> Result<Response> {
    let c = signed_in!(req, app);
    gcal_unlink(app, &app.db()?, &c.user_id).await?;
    no_content(&[])
}

#[derive(Deserialize)]
struct PushKeyRow {
    private_key: String,
    public_key: String,
}

/// The VAPID key pair, made and stored the first time anything needs it.
async fn vapid_keys(app: &App) -> Result<PushKeyRow> {
    const SELECT: &str = "SELECT private_key, public_key FROM push_keys WHERE id = 1";
    let db = app.db()?;
    if let Some(row) = db.prepare(SELECT).first::<PushKeyRow>(None).await? {
        return Ok(row);
    }
    let key = loop {
        let mut bytes = [0u8; 32];
        getrandom::fill(&mut bytes).map_err(|e| worker::Error::RustError(e.to_string()))?;
        if let Some(k) = push::key_from_bytes(&bytes) {
            break k;
        }
    };
    // Two first requests at once both get here; the first insert wins and both read it.
    db.prepare(
        "INSERT OR IGNORE INTO push_keys (id, private_key, public_key, created_at) VALUES (1, ?1, ?2, ?3)",
    )
    .bind(&[
        text(&push::private_b64(&key)),
        text(&push::public_b64(&key)),
        num(now_ms()),
    ])?
    .run()
    .await?;
    db.prepare(SELECT)
        .first::<PushKeyRow>(None)
        .await?
        .ok_or_else(|| worker::Error::RustError("push key missing".into()))
}

async fn push_key(app: &App) -> Result<Response> {
    let keys = vapid_keys(app).await?;
    json(&serde_json::json!({ "key": keys.public_key }), 200)
}

/// A device's next reminder times. Guests can subscribe too: the endpoint is the
/// device's identity, and nothing about the learner is stored with it.
async fn put_push(req: &mut Request, app: &App) -> Result<Response> {
    let body: push::Upload = match read_json(req, SMALL_BODY_BYTES).await? {
        Ok(b) => b,
        Err(res) => return Ok(res),
    };
    if !push::valid_endpoint(&body.endpoint) {
        return json_error("unknown push service", 400);
    }
    let now = now_ms();
    let times = push::clean_times(&body.times, now);
    let next = times.first().copied();
    let id = session::sha256_hex(body.endpoint.as_bytes());
    let known = app
        .db()?
        .prepare("SELECT 1 AS one FROM push_subscriptions WHERE id = ?1")
        .bind(&[text(&id)])?
        .first::<serde_json::Value>(None)
        .await?
        .is_some();
    if !known {
        // A new device with nothing to send has nothing worth storing.
        if times.is_empty() {
            return no_content(&[]);
        }
        let ip = req
            .headers()
            .get("CF-Connecting-IP")?
            .unwrap_or_else(|| "unknown".to_string());
        let limit = [(magic::rate_key("push", &ip, now / 1000), push::PER_IP_LIMIT)];
        if !rate_limit(app, &limit).await? {
            return json_error("too many devices; try again later", 429);
        }
    }
    // Skips the write when nothing changed (D1 bills rows written), but still touches a
    // day-old row so a device in use is never forgotten.
    app.db()?
        .prepare(
            "INSERT INTO push_subscriptions (id, endpoint, times_json, next_at, created_at, updated_at) \
             VALUES (?1, ?2, ?3, ?4, ?5, ?5) \
             ON CONFLICT (id) DO UPDATE SET times_json = excluded.times_json, \
               next_at = excluded.next_at, updated_at = excluded.updated_at \
             WHERE push_subscriptions.times_json != excluded.times_json \
               OR push_subscriptions.updated_at < ?6",
        )
        .bind(&[
            text(&id),
            text(&body.endpoint),
            text(&serde_json::to_string(&times)?),
            next.map_or(JsValue::NULL, num),
            num(now),
            num(now.saturating_sub(24 * 3_600_000)),
        ])?
        .run()
        .await?;
    no_content(&[])
}

async fn delete_push(req: &mut Request, app: &App) -> Result<Response> {
    let body: push::Endpoint = match read_json(req, SMALL_BODY_BYTES).await? {
        Ok(b) => b,
        Err(res) => return Ok(res),
    };
    app.db()?
        .prepare("DELETE FROM push_subscriptions WHERE id = ?1")
        .bind(&[text(&session::sha256_hex(body.endpoint.as_bytes()))])?
        .run()
        .await?;
    no_content(&[])
}

#[derive(Deserialize)]
struct PushRow {
    id: String,
    endpoint: String,
    times_json: String,
}

/// A VAPID token for one push service, reused from KV while it's fresh so most runs
/// sign nothing.
async fn vapid_token(
    app: &App,
    keys: &PushKeyRow,
    signer: &mut Option<p256::ecdsa::SigningKey>,
    audience: &str,
    now: u64,
) -> Result<String> {
    let kv = app.env.kv("STATEMENTS")?;
    let cache = push::jwt_cache_key(audience);
    if let Some(jwt) = kv.get(&cache).text().await? {
        return Ok(jwt);
    }
    if signer.is_none() {
        *signer = push::key_from_b64(&keys.private_key);
    }
    let Some(key) = signer.as_ref() else {
        return Err(worker::Error::RustError("push key unreadable".into()));
    };
    let jwt = push::vapid_jwt(key, audience, now / 1000 + push::JWT_SECS, &app.site);
    if let Err(e) = kv
        .put(&cache, jwt.clone())?
        .expiration_ttl(push::JWT_CACHE_SECS)
        .execute()
        .await
    {
        console_warn!("vapid token cache write failed: {e}");
    }
    Ok(jwt)
}

/// Sends the reminders that are due: an empty push each, which wakes the service
/// worker to show the words it keeps on the device.
async fn send_reminders(app: &App) -> Result<()> {
    let db = app.db()?;
    let now = now_ms();
    db.prepare("DELETE FROM push_subscriptions WHERE next_at IS NULL AND updated_at < ?1")
        .bind(&[num(now.saturating_sub(push::FORGET_MS))])?
        .run()
        .await?;
    let rows: Vec<PushRow> = db
        .prepare(
            "SELECT id, endpoint, times_json FROM push_subscriptions \
             WHERE next_at <= ?1 ORDER BY next_at LIMIT ?2",
        )
        .bind(&[num(now + push::EARLY_MS), num(push::SEND_BATCH.into())])?
        .all()
        .await?
        .results()?;
    if rows.is_empty() {
        return Ok(());
    }
    let keys = vapid_keys(app).await?;
    let mut signer = None;
    let mut tokens: std::collections::HashMap<String, String> = Default::default();
    let mut writes = Vec::with_capacity(rows.len());
    for r in rows {
        let times: Vec<u64> = serde_json::from_str(&r.times_json).unwrap_or_default();
        let (send, rest) = push::take_due(&times, now);
        let mut gone = false;
        if send && let Some(aud) = push::audience(&r.endpoint) {
            let jwt = match tokens.get(&aud) {
                Some(t) => t.clone(),
                None => {
                    let t = vapid_token(app, &keys, &mut signer, &aud, now).await?;
                    tokens.insert(aud, t.clone());
                    t
                }
            };
            let headers = Headers::new();
            headers.set(
                "Authorization",
                &push::authorization(&jwt, &keys.public_key),
            )?;
            headers.set("TTL", &push::TTL_SECS.to_string())?;
            headers.set("Urgency", "normal")?;
            // A newer reminder replaces one still waiting on an offline device.
            headers.set("Topic", "reminder")?;
            // The endpoint is a device's address, so it never goes in a log.
            match call(&r.endpoint, Method::Post, headers, Some(String::new())).await {
                Ok((status, _)) => match push::sent(status) {
                    push::Sent::Ok => {}
                    push::Sent::Gone => gone = true,
                    push::Sent::Failed => console_warn!("reminder push returned {status}"),
                },
                Err(e) => console_warn!("reminder push failed: {e}"),
            }
        }
        writes.push(if gone {
            db.prepare("DELETE FROM push_subscriptions WHERE id = ?1")
                .bind(&[text(&r.id)])?
        } else {
            // Skipped if the device uploaded new times while this run was sending.
            db.prepare("UPDATE push_subscriptions SET times_json = ?2, next_at = ?3 WHERE id = ?1 AND times_json = ?4")
                .bind(&[
                    text(&r.id),
                    text(&serde_json::to_string(&rest)?),
                    rest.first().copied().map_or(JsValue::NULL, num),
                    text(&r.times_json),
                ])?
        });
    }
    db.batch(writes).await?;
    Ok(())
}
