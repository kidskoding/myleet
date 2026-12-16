//! The move from the old workers.dev address to the real domain. Pages on the old
//! address forward themselves in the browser (web/src/lib/moved.ts), after handing this
//! browser's saved progress to the new address through a short-lived KV entry, since
//! storage belongs to one address. Sign-in links forward here, so their state cookie and
//! session land on the new address. Calendar feeds are left alone on both addresses,
//! because existing subscriptions keep polling the URL they were given.

use crate::session;

/// `POST` stores a hand-off on the old address; `GET /api/handoff/<token>` reads it once.
pub const HANDOFF_PATH: &str = "/api/handoff";
pub const KEY_PREFIX: &str = "handoff:";
/// Long enough for a slow redirect, short enough that nothing lingers.
pub const TTL_SECS: u64 = 600;
/// Events plus code drafts; anything larger is not a real learner's browser.
pub const MAX_BYTES: usize = 8 * 1024 * 1024;
/// Hand-offs one IP may start per hour.
pub const PER_IP_LIMIT: u32 = 30;

/// GETs that start a sign-in or redeem a link: they set cookies, so they must run on
/// the new address.
const FORWARDED: [&str; 4] = [
    "/api/auth/github",
    "/api/auth/google",
    "/api/auth/email/verify",
    "/api/calendar/google/connect",
];

/// `https://host` without its scheme.
pub fn host_of(origin: &str) -> &str {
    origin
        .strip_prefix("https://")
        .or_else(|| origin.strip_prefix("http://"))
        .unwrap_or(origin)
}

/// True when the request arrived on the old address.
pub fn on_legacy(host: Option<&str>, legacy: Option<&str>) -> bool {
    matches!((host, legacy), (Some(h), Some(l)) if !l.is_empty() && h == host_of(l))
}

/// Where a GET on the old address should go instead, if anywhere.
pub fn forward(path: &str, query: Option<&str>, site: &str) -> Option<String> {
    FORWARDED.contains(&path).then(|| match query {
        Some(q) if !q.is_empty() => format!("{site}{path}?{q}"),
        _ => format!("{site}{path}"),
    })
}

/// A hand-off may only be stored by a page on the old address itself.
pub fn store_allowed(origin: Option<&str>, legacy: &str) -> bool {
    origin == Some(legacy)
}

pub fn key(token: &str) -> String {
    format!("{KEY_PREFIX}{token}")
}

/// The token in `/api/handoff/<token>`, if it could be one we issued.
pub fn token_in(rest: &str) -> Option<&str> {
    session::valid_token(rest).then_some(rest)
}

#[cfg(test)]
mod tests {
    use super::*;

    const LEGACY: &str = "https://myleet.anirudhkonidala.workers.dev";

    #[test]
    fn legacy_host() {
        assert!(on_legacy(
            Some("myleet.anirudhkonidala.workers.dev"),
            Some(LEGACY)
        ));
        assert!(!on_legacy(Some("myleet.dev"), Some(LEGACY)));
        assert!(!on_legacy(
            Some("pr-62-myleet.anirudhkonidala.workers.dev"),
            Some(LEGACY)
        ));
        assert!(!on_legacy(Some("myleet.anirudhkonidala.workers.dev"), None));
        assert!(!on_legacy(
            Some("myleet.anirudhkonidala.workers.dev"),
            Some("")
        ));
        assert!(!on_legacy(None, Some(LEGACY)));
    }

    #[test]
    fn forwards_sign_in_only() {
        assert_eq!(
            forward("/api/auth/github", None, "https://myleet.dev").as_deref(),
            Some("https://myleet.dev/api/auth/github")
        );
        assert_eq!(
            forward(
                "/api/auth/email/verify",
                Some("token=ab"),
                "https://myleet.dev"
            )
            .as_deref(),
            Some("https://myleet.dev/api/auth/email/verify?token=ab")
        );
        assert_eq!(
            forward("/api/auth/github", Some(""), "https://x").as_deref(),
            Some("https://x/api/auth/github")
        );
        assert_eq!(
            forward("/api/calendar/feed/abc.ics", None, "https://myleet.dev"),
            None
        );
        assert_eq!(forward("/api/progress", None, "https://myleet.dev"), None);
        assert_eq!(
            forward("/api/auth/github/callback", None, "https://myleet.dev"),
            None
        );
    }

    #[test]
    fn only_the_old_page_stores() {
        assert!(store_allowed(Some(LEGACY), LEGACY));
        assert!(!store_allowed(Some("https://myleet.dev"), LEGACY));
        assert!(!store_allowed(Some("https://evil.example"), LEGACY));
        assert!(!store_allowed(None, LEGACY));
    }

    #[test]
    fn tokens() {
        let t = "a".repeat(64);
        assert_eq!(token_in(&t), Some(t.as_str()));
        assert_eq!(token_in("abc"), None);
        assert_eq!(token_in(&"A".repeat(64)), None);
        assert_eq!(key("ff"), "handoff:ff");
    }
}
