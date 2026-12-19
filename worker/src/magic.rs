//! Email links: magic-link sign-in and sign-up confirmation. Links are single use,
//! expire quickly and are rate limited. Passwords are optional (password.rs).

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

/// A Worker Preview's address: `https://<name>-<host>`, where `<host>` is production's
/// workers.dev host (`LEGACY_ORIGIN`). Production's own addresses never match.
pub fn is_preview(site: &str, workers_dev: &str) -> bool {
    let (Some(site), Some(host)) = (
        site.strip_prefix("https://"),
        workers_dev.strip_prefix("https://"),
    ) else {
        return false;
    };
    site.strip_suffix(host)
        .and_then(|name| name.strip_suffix('-'))
        .is_some_and(|name| {
            !name.is_empty()
                && name
                    .bytes()
                    .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-')
        })
}

/// One-click demo sign-in: local dev without email only. Previews sign in with GitHub or Google
/// through production's callback (see relay.rs).
pub fn demo_allowed(site: &str, email_configured: bool) -> bool {
    print_link_instead(site, email_configured)
}

pub fn link(site: &str, token: &str) -> String {
    format!("{site}{VERIFY_PATH}?token={token}")
}

/// What an emailed link does: sign in, or confirm a new account's email.
#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum Mail {
    SignIn,
    SignUp,
}

/// The Resend `POST /emails` body.
pub fn resend_body(from: &str, to: &str, link: &str, mail: Mail) -> String {
    let minutes = LINK_TTL_SECS / 60;
    let (subject, intro, button, ignore) = match mail {
        Mail::SignIn => (
            "Your myleet sign-in link",
            "Sign in to myleet:",
            "Sign in",
            "If you did not ask for it, ignore this email.",
        ),
        Mail::SignUp => (
            "Confirm your email for myleet",
            "Confirm your email to finish creating your myleet account:",
            "Confirm and sign in",
            "Open it in the browser where you signed up to keep the password you chose. If \
             this address already has an account, the link signs you in and keeps its current \
             password. If you did not ask for it, ignore this email and no account is made.",
        ),
    };
    let text = format!(
        "{intro}\n\n{link}\n\nThe link works once and expires in {minutes} minutes. {ignore}"
    );
    let href = html_escape(link);
    let html = format!(
        "<p>{intro}</p><p><a href=\"{href}\">{button}</a></p>\
         <p>The link works once and expires in {minutes} minutes. {ignore}</p>"
    );
    serde_json::json!({
        "from": from,
        "to": [to],
        "subject": subject,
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

/// KV key for one subject's counter in the current hour. Subjects are hashed so
/// KV never holds raw emails or IPs.
pub fn rate_key(scope: &str, subject: &str, now_secs: u64) -> String {
    rate_key_in(scope, subject, now_secs, RATE_WINDOW_SECS)
}

/// `rate_key` for a window shorter than an hour. Counters live for `RATE_WINDOW_SECS`
/// either way, which only keeps a finished window's key around a little longer.
pub fn rate_key_in(scope: &str, subject: &str, now_secs: u64, window_secs: u64) -> String {
    format!(
        "rl:{scope}:{}:{}",
        sha256_hex(subject.as_bytes()),
        now_secs / window_secs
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
        for mail in [Mail::SignIn, Mail::SignUp] {
            let body: serde_json::Value = serde_json::from_str(&resend_body(
                "myleet <login@myleet.example>",
                "a@b.co",
                &link,
                mail,
            ))
            .unwrap();
            assert_eq!(body["to"][0], "a@b.co");
            assert!(body["text"].as_str().unwrap().contains(&link));
            assert!(body["html"].as_str().unwrap().contains(&link));
        }
        let signup = resend_body("f", "a@b.co", &link, Mail::SignUp);
        assert!(
            signup.contains("Confirm your email") && signup.contains("keeps its current password")
        );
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
    fn password_rate_keys_use_fifteen_minute_windows() {
        use crate::password::WINDOW_SECS;
        let k = rate_key_in("pw-email", "a@b.co", 1800, WINDOW_SECS);
        assert!(k.starts_with("rl:pw-email:") && k.ends_with(":2"), "{k}");
        assert!(!k.contains("a@b.co"));
        assert_eq!(
            k,
            rate_key_in("pw-email", "a@b.co", 1800 + 899, WINDOW_SECS)
        );
        assert_ne!(
            k,
            rate_key_in("pw-email", "a@b.co", 1800 + 900, WINDOW_SECS)
        );
        assert_ne!(k, rate_key_in("pw-ip", "a@b.co", 1800, WINDOW_SECS));
        assert_ne!(k, rate_key("email", "a@b.co", 1800));
    }

    #[test]
    fn counting() {
        assert_eq!(next_count(None, 5), Some(1));
        assert_eq!(next_count(Some("4"), 5), Some(5));
        assert_eq!(next_count(Some("5"), 5), None);
        assert_eq!(next_count(Some("garbage"), 5), Some(1));
    }

    #[test]
    fn demo_sign_in_is_local_dev_only() {
        assert!(demo_allowed("http://localhost:8787", false));
        assert!(demo_allowed("http://127.0.0.1:8787", false));
        assert!(!demo_allowed("http://localhost:8787", true));
        for site in [
            "https://myleet.dev",
            "https://myleet.anirudhkonidala.workers.dev",
            "https://feat-login-myleet.anirudhkonidala.workers.dev",
            "https://0f3a9c21-myleet.anirudhkonidala.workers.dev",
        ] {
            assert!(!demo_allowed(site, false), "{site}");
        }
    }

    #[test]
    fn production_config_never_turns_on_preview_mode() {
        let config = include_str!("../wrangler.jsonc");
        let (production, previews) = config
            .split_once("\"previews\"")
            .expect("wrangler.jsonc has a previews block");
        assert!(!production.contains("\"PREVIEW\""));
        assert!(production.contains("\"SITE_ORIGIN\": \"https://myleet.dev\""));
        assert!(previews.contains("\"PREVIEW\": \"on\""));
        assert!(previews.contains("\"service\": \"myleet\""));
        assert!(
            !previews.contains("5e69beb7-e7d8-466f-b2e9-90140c5b8aa8"),
            "previews must not use production's database"
        );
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
