//! Google and GitHub sign-in on a Worker Preview. The providers only return to the
//! callback registered for production, and a Preview's address changes with every
//! branch, so a Preview borrows production's callback:
//!
//! 1. The Preview sends the browser to the provider with production's redirect URI and a
//!    state of `<random hex>.<preview name>`, kept in the Preview's state cookie.
//! 2. Production's callback sees the Preview name in the state, exchanges the code, keeps
//!    the profile in KV under a one-time token and sends the browser to the Preview.
//! 3. The Preview checks the state against its cookie, fetches the profile from
//!    production once with the token and signs in against its own database.
//!
//! Production only ever redirects to an address `magic::is_preview` accepts.

use serde::{Deserialize, Serialize};

use crate::magic;
use crate::oauth::{Profile, STATE_BYTES};

/// Preview side: where the browser lands with the token.
pub const IN_PATH: &str = "/api/auth/relay";
/// Production side: `GET <site>/api/auth/relay/<token>` hands the profile over once.
pub const OUT_PREFIX: &str = "/api/auth/relay/";
pub const KEY_PREFIX: &str = "relay:";
/// Covers the redirect and one server fetch; nothing lingers.
pub const TTL_SECS: u64 = 120;

pub fn key(token: &str) -> String {
    format!("{KEY_PREFIX}{token}")
}

/// The `<name>` in a Preview's `https://<name>-<workers.dev host>`.
pub fn preview_name<'a>(site: &'a str, workers_dev: &str) -> Option<&'a str> {
    if !magic::is_preview(site, workers_dev) {
        return None;
    }
    let host = workers_dev.strip_prefix("https://")?;
    site.strip_prefix("https://")?
        .strip_suffix(host)?
        .strip_suffix('-')
}

pub fn state(random_hex: &str, name: &str) -> String {
    format!("{random_hex}.{name}")
}

/// The Preview origin a callback state names, if it names a real Preview.
pub fn origin_in_state(state: &str, workers_dev: &str) -> Option<String> {
    let (random, name) = state.split_once('.')?;
    if random.len() != STATE_BYTES * 2 || !random.bytes().all(|b| b.is_ascii_hexdigit()) {
        return None;
    }
    let host = workers_dev.strip_prefix("https://")?;
    let origin = format!("https://{name}-{host}");
    magic::is_preview(&origin, workers_dev).then_some(origin)
}

/// The Preview's check of the returned state against its own cookie.
pub fn state_matches(state: Option<&str>, cookie: Option<&str>) -> bool {
    matches!((state, cookie), (Some(s), Some(c)) if s.contains('.')
        && crate::session::ct_eq(s.as_bytes(), c.as_bytes()))
}

/// A `Profile` as it crosses from production to a Preview.
#[derive(Serialize, Deserialize)]
pub struct Wire {
    provider: String,
    provider_user_id: String,
    email: String,
    display_name: Option<String>,
    avatar_url: Option<String>,
    username_hint: String,
}

impl Wire {
    pub fn from_profile(p: &Profile) -> Self {
        Wire {
            provider: p.provider.to_string(),
            provider_user_id: p.provider_user_id.clone(),
            email: p.email.clone(),
            display_name: p.display_name.clone(),
            avatar_url: p.avatar_url.clone(),
            username_hint: p.username_hint.clone(),
        }
    }

    /// Only the two OAuth providers relay; anything else is refused.
    pub fn into_profile(self) -> Option<Profile> {
        let provider = match self.provider.as_str() {
            "github" => "github",
            "google" => "google",
            _ => return None,
        };
        Some(Profile {
            provider,
            provider_user_id: self.provider_user_id,
            email: self.email,
            display_name: self.display_name,
            avatar_url: self.avatar_url,
            username_hint: self.username_hint,
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const DEV: &str = "https://myleet.anirudhkonidala.workers.dev";
    const HEX: &str = "0123456789abcdef0123456789abcdef";

    #[test]
    fn names() {
        let site = "https://c73d5357-myleet.anirudhkonidala.workers.dev";
        assert_eq!(preview_name(site, DEV), Some("c73d5357"));
        assert_eq!(preview_name("https://myleet.dev", DEV), None);
        assert_eq!(preview_name(DEV, DEV), None);
    }

    #[test]
    fn states_round_trip() {
        let s = state(HEX, "c73d5357");
        assert_eq!(
            origin_in_state(&s, DEV).as_deref(),
            Some("https://c73d5357-myleet.anirudhkonidala.workers.dev")
        );
        assert!(state_matches(Some(&s), Some(&s)));
        assert!(!state_matches(Some(&s), Some(HEX)));
        assert!(!state_matches(Some(HEX), Some(HEX)));
        assert!(!state_matches(None, Some(&s)));
    }

    #[test]
    fn refuses_other_hosts() {
        assert_eq!(origin_in_state(HEX, DEV), None);
        assert_eq!(origin_in_state("zz.c73d5357", DEV), None);
        assert_eq!(origin_in_state(&state(HEX, "evil.com/x"), DEV), None);
        assert_eq!(origin_in_state(&state(HEX, ""), DEV), None);
        assert_eq!(origin_in_state(&state(HEX, "Upper"), DEV), None);
    }

    #[test]
    fn wire_keeps_profile() {
        let p = Profile {
            provider: "google",
            provider_user_id: "1".into(),
            email: "a@b.c".into(),
            display_name: Some("A".into()),
            avatar_url: None,
            username_hint: "a".into(),
        };
        let json = serde_json::to_string(&Wire::from_profile(&p)).unwrap();
        let back: Wire = serde_json::from_str(&json).unwrap();
        assert_eq!(back.into_profile(), Some(p));
        let bad: Wire = serde_json::from_str(&json.replace("google", "email")).unwrap();
        assert_eq!(bad.into_profile(), None);
    }
}
