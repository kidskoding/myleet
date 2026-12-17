//! Email magic-link sign-in: no passwords, so no slow hashing under the 10 ms CPU
//! limit. Links are single use, expire quickly and are rate limited.

use crate::session::sha256_hex;

pub const LINK_TTL_SECS: u64 = 15 * 60;
pub const VERIFY_PATH: &str = "/api/auth/email/verify";
pub const RESEND_URL: &str = "https://api.resend.com/emails";

/// Fixed one-hour windows. KV counters are eventually consistent, so the limits are
/// approximate; they stop floods, not a determined single extra request.
pub const RATE_WINDOW_SECS: u64 = 3600;
pub const PER_EMAIL_LIMIT: u32 = 5;
pub const PER_IP_LIMIT: u32 = 20;

/// Local dev without email set up: the sign-in link is printed in the `wrangler dev`
/// terminal instead of emailed. Only for an `http://localhost` or `http://127.0.0.1`
/// site, which production's `https://` origin can never be.
pub fn print_link_instead(site: &str, email_configured: bool) -> bool {
    is_local(site) && !email_configured
}

/// `http://localhost` or `http://127.0.0.1`, with or without a port: local dev only.
pub fn is_local(site: &str) -> bool {
    ["http://localhost", "http://127.0.0.1"].iter().any(|h| {
        site == *h
            || site
                .strip_prefix(h)
                .is_some_and(|rest| rest.starts_with(':'))
    })
}

/// The seeded demo learner (`just dev` and PR previews load it from tools/demo/seed.py).
pub const DEMO_EMAIL: &str = "demo@myleet.test";

/// Each "new learner" demo sign-in gets its own throwaway account; seed.py clears them.
pub fn new_learner_email(id: &str) -> String {
    format!("new-{id}@myleet.test")
}

/// A PR preview's own address, `https://pr-<number>-myleet.<account>.workers.dev`. Production's
/// addresses (myleet.dev and the plain workers.dev one) never match.
pub fn is_preview(site: &str) -> bool {
    let Some(rest) = site.strip_prefix("https://pr-") else {
        return false;
    };
    let Some((number, rest)) = rest.split_once("-myleet.") else {
        return false;
    };
    let Some(account) = rest.strip_suffix(".workers.dev") else {
        return false;
    };
    !number.is_empty()
        && number.bytes().all(|b| b.is_ascii_digit())
        && !account.is_empty()
        && account
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b == b'-')
}

/// One-click demo sign-in: local dev without email, or a PR preview whose upload turned on
/// `PREVIEW_DEMO` (only the Preview workflow's config does; wrangler.jsonc never may).
pub fn demo_allowed(site: &str, email_configured: bool, preview_demo: bool) -> bool {
    print_link_instead(site, email_configured) || (preview_demo && is_preview(site))
}

pub fn link(site: &str, token: &str) -> String {
    format!("{site}{VERIFY_PATH}?token={token}")
}

/// The Resend `POST /emails` body.
pub fn resend_body(from: &str, to: &str, link: &str) -> String {
    let minutes = LINK_TTL_SECS / 60;
    let text = format!(
        "Sign in to myleet:\n\n{link}\n\nThe link works once and expires in {minutes} minutes. \
         If you did not ask for it, ignore this email."
    );
    let href = html_escape(link);
    let html = format!(
        "<p>Sign in to myleet:</p><p><a href=\"{href}\">Sign in</a></p>\
         <p>The link works once and expires in {minutes} minutes. \
         If you did not ask for it, ignore this email.</p>"
    );
    serde_json::json!({
        "from": from,
        "to": [to],
        "subject": "Your myleet sign-in link",
        "text": text,
        "html": html,
    })
    .to_string()
}

fn html_escape(s: &str) -> String {
    s.replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
        .replace('"', "&quot;")
}

/// KV key for one subject's counter in the current window. Subjects are hashed so
/// KV never holds raw emails or IPs.
pub fn rate_key(scope: &str, subject: &str, now_secs: u64) -> String {
    format!(
        "rl:{scope}:{}:{}",
        sha256_hex(subject.as_bytes()),
        now_secs / RATE_WINDOW_SECS
    )
}

/// The new count to store, or `None` when the request is over the limit.
pub fn next_count(stored: Option<&str>, limit: u32) -> Option<u32> {
    let count = stored.and_then(|s| s.parse::<u32>().ok()).unwrap_or(0);
    (count < limit).then_some(count + 1)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn link_and_email() {
        let token = "ab".repeat(32);
        let link = link("https://myleet.example", &token);
        assert_eq!(
            link,
            format!("https://myleet.example/api/auth/email/verify?token={token}")
        );
        let body: serde_json::Value = serde_json::from_str(&resend_body(
            "myleet <login@myleet.example>",
            "a@b.co",
            &link,
        ))
        .unwrap();
        assert_eq!(body["to"][0], "a@b.co");
        assert!(body["text"].as_str().unwrap().contains(&link));
        assert!(body["html"].as_str().unwrap().contains(&link));
        assert_eq!(html_escape("a&b<\"c\">"), "a&amp;b&lt;&quot;c&quot;&gt;");
    }

    #[test]
    fn rate_keys_hash_subject_and_window() {
        let k = rate_key("email", "a@b.co", 7200);
        assert!(k.starts_with("rl:email:") && k.ends_with(":2"), "{k}");
        assert!(!k.contains("a@b.co"));
        assert_eq!(k, rate_key("email", "a@b.co", 7200 + 3599));
        assert_ne!(k, rate_key("email", "a@b.co", 7200 + 3600));
        assert_ne!(k, rate_key("ip", "a@b.co", 7200));
    }

    #[test]
    fn counting() {
        assert_eq!(next_count(None, 5), Some(1));
        assert_eq!(next_count(Some("4"), 5), Some(5));
        assert_eq!(next_count(Some("5"), 5), None);
        assert_eq!(next_count(Some("garbage"), 5), Some(1));
    }

    #[test]
    fn demo_sign_in_is_local_or_preview_only() {
        let preview = "https://pr-68-myleet.anirudhkonidala.workers.dev";
        assert!(demo_allowed("http://localhost:8787", false, false));
        assert!(demo_allowed(preview, true, true));
        assert!(!demo_allowed(preview, true, false));
        for prod in [
            "https://myleet.dev",
            "https://myleet.anirudhkonidala.workers.dev",
            "https://pr-68-myleet.anirudhkonidala.workers.dev.evil.com",
            "https://pr-68-myleet.evil.com",
            "https://pr--myleet.anirudhkonidala.workers.dev",
            "https://pr-6a-myleet.anirudhkonidala.workers.dev",
            "http://pr-68-myleet.anirudhkonidala.workers.dev",
            "https://pr-68-myleet..workers.dev",
            "https://pr-68-myleet.a/b.workers.dev",
        ] {
            assert!(!demo_allowed(prod, false, true), "{prod}");
        }
    }

    #[test]
    fn production_config_never_turns_on_the_preview_demo() {
        let config = include_str!("../wrangler.jsonc");
        assert!(!config.contains("PREVIEW_DEMO"));
        assert!(config.contains("\"SITE_ORIGIN\": \"https://myleet.dev\""));
    }

    #[test]
    fn printed_links_are_local_dev_only() {
        assert!(print_link_instead("http://localhost:8787", false));
        assert!(print_link_instead("http://127.0.0.1:8787", false));
        assert!(!print_link_instead("http://localhost:8787", true));
        assert!(!print_link_instead("https://myleet.dev", false));
        assert!(!print_link_instead("https://localhost:8787", false));
        assert!(!print_link_instead("http://localhost.evil.com", false));
        assert!(!print_link_instead("http://127.0.0.10:8787", false));
    }
}
