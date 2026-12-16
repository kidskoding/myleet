//! Practice reminders by web push. A device uploads the times of its next reminders;
//! the cron sends an empty push at each one, and the service worker shows the words it
//! keeps on the device. Only the times reach the server, so a push carries nothing to
//! encrypt and the only crypto is the VAPID token (RFC 8292) that signs each send.

use base64::Engine;
use base64::engine::general_purpose::URL_SAFE_NO_PAD;
use p256::ecdsa::signature::Signer;
use p256::ecdsa::{Signature, SigningKey};
use serde::Deserialize;

/// Push services we send to. Anything else is refused, so an upload can't make the
/// Worker call an arbitrary URL.
const HOSTS: &[&str] = &[
    "fcm.googleapis.com",
    "updates.push.services.mozilla.com",
    "web.push.apple.com",
];
/// Edge's push service hands out regional hosts under this domain.
const HOST_SUFFIXES: &[&str] = &[".notify.windows.com"];
const MAX_ENDPOINT_CHARS: usize = 1024;

/// A day's sessions over a week is far below this.
pub const MAX_TIMES: usize = 40;
/// Times are kept only this far ahead, so a device that stops visiting stops getting
/// reminders a week later instead of forever.
pub const HORIZON_MS: u64 = 8 * 24 * 3_600_000;
/// The cron runs every 5 minutes; a reminder goes out on the run nearest its time.
pub const EARLY_MS: u64 = 150_000;
/// A reminder that missed its time by more than this (a failed run) is dropped.
pub const STALE_MS: u64 = 30 * 60_000;
/// How long a push service keeps trying a device that's offline. A reminder an hour
/// late is noise.
pub const TTL_SECS: u32 = 3600;
/// New devices per IP per rate window (`magic::RATE_WINDOW_SECS`). Updates to a known
/// device aren't counted, so a learner's own uploads never spend KV writes.
pub const PER_IP_LIMIT: u32 = 30;
/// A device that hasn't uploaded in this long and has nothing queued is forgotten.
pub const FORGET_MS: u64 = 30 * 24 * 3_600_000;
/// The cron expression in wrangler.jsonc that sends reminders.
pub const CRON: &str = "*/5 * * * *";
/// Rows the cron sends per run: one subrequest each, under the free plan's 50.
pub const SEND_BATCH: u32 = 40;
/// VAPID tokens may last up to a day. Ours last 12 hours and are reused for 6, so a
/// cached token always has hours left.
pub const JWT_SECS: u64 = 12 * 3600;
pub const JWT_CACHE_SECS: u64 = 6 * 3600;

#[derive(Debug, Deserialize)]
pub struct Upload {
    pub endpoint: String,
    #[serde(default)]
    pub times: Vec<u64>,
}

#[derive(Debug, Deserialize)]
pub struct Endpoint {
    pub endpoint: String,
}

/// An `https://` URL on a known push service, with no port or credentials.
pub fn valid_endpoint(endpoint: &str) -> bool {
    if endpoint.len() > MAX_ENDPOINT_CHARS || !endpoint.bytes().all(|b| b.is_ascii_graphic()) {
        return false;
    }
    let Some(rest) = endpoint.strip_prefix("https://") else {
        return false;
    };
    let host = rest.split(['/', '?', '#']).next().unwrap_or("");
    if host.contains(['@', ':']) {
        return false;
    }
    let host = host.to_ascii_lowercase();
    HOSTS.contains(&host.as_str())
        || HOST_SUFFIXES
            .iter()
            .any(|s| host.ends_with(s) && host.len() > s.len())
}

/// `scheme://host` of an endpoint: the `aud` its token is for.
pub fn audience(endpoint: &str) -> Option<String> {
    let rest = endpoint.strip_prefix("https://")?;
    let host = rest.split(['/', '?', '#']).next()?;
    (!host.is_empty()).then(|| format!("https://{}", host.to_ascii_lowercase()))
}

/// The uploaded times worth keeping: ahead of now (or just due), within the horizon,
/// sorted, without repeats, at most `MAX_TIMES`.
pub fn clean_times(times: &[u64], now: u64) -> Vec<u64> {
    let mut out: Vec<u64> = times
        .iter()
        .copied()
        .filter(|&t| t + EARLY_MS > now && t <= now + HORIZON_MS)
        .collect();
    out.sort_unstable();
    out.dedup();
    out.truncate(MAX_TIMES);
    out
}

/// What a cron run does with one device: whether to send now, and the times left.
/// Several due at once (a missed run) still send one push.
pub fn take_due(times: &[u64], now: u64) -> (bool, Vec<u64>) {
    let send = times
        .iter()
        .any(|&t| t <= now + EARLY_MS && t + STALE_MS >= now);
    let rest = times
        .iter()
        .copied()
        .filter(|&t| t > now + EARLY_MS)
        .collect();
    (send, rest)
}

/// What a push service's answer means for the subscription.
#[derive(Debug, PartialEq, Eq)]
pub enum Sent {
    Ok,
    /// The device unsubscribed or the browser dropped it: forget it.
    Gone,
    /// Anything else: keep it and try the next reminder.
    Failed,
}

pub fn sent(status: u16) -> Sent {
    match status {
        200..=299 => Sent::Ok,
        404 | 410 => Sent::Gone,
        _ => Sent::Failed,
    }
}

pub fn b64(bytes: &[u8]) -> String {
    URL_SAFE_NO_PAD.encode(bytes)
}

/// A key from 32 random bytes; `None` for the vanishingly rare out-of-range scalar.
pub fn key_from_bytes(bytes: &[u8]) -> Option<SigningKey> {
    SigningKey::from_slice(bytes).ok()
}

pub fn private_b64(key: &SigningKey) -> String {
    b64(&key.to_bytes())
}

pub fn key_from_b64(s: &str) -> Option<SigningKey> {
    key_from_bytes(&URL_SAFE_NO_PAD.decode(s).ok()?)
}

/// The uncompressed public point, as browsers take it for `applicationServerKey`.
pub fn public_b64(key: &SigningKey) -> String {
    b64(key.verifying_key().to_sec1_point(false).as_bytes())
}

/// The ES256 JWT for one push service. `subject` is our site, so a push service knows
/// whom to contact.
pub fn vapid_jwt(key: &SigningKey, audience: &str, exp_secs: u64, subject: &str) -> String {
    let header = b64(br#"{"typ":"JWT","alg":"ES256"}"#);
    let claims = b64(
        serde_json::json!({ "aud": audience, "exp": exp_secs, "sub": subject })
            .to_string()
            .as_bytes(),
    );
    let input = format!("{header}.{claims}");
    let sig: Signature = key.sign(input.as_bytes());
    format!("{input}.{}", b64(&sig.to_bytes()))
}

pub fn authorization(jwt: &str, public_key: &str) -> String {
    format!("vapid t={jwt}, k={public_key}")
}

pub fn jwt_cache_key(audience: &str) -> String {
    format!("vapid:jwt:{audience}")
}

#[cfg(test)]
mod tests {
    use super::*;
    use p256::ecdsa::VerifyingKey;
    use p256::ecdsa::signature::Verifier;

    const NOW: u64 = 1_800_000_000_000;

    fn key() -> SigningKey {
        key_from_bytes(&[7u8; 32]).unwrap()
    }

    #[test]
    fn endpoints_must_be_https_on_a_known_push_service() {
        for ok in [
            "https://fcm.googleapis.com/fcm/send/abc:APA91b",
            "https://updates.push.services.mozilla.com/wpush/v2/gAAAA",
            "https://web.push.apple.com/QGu1",
            "https://wns2-par02p.notify.windows.com/w/?token=BQYAAA",
            "https://FCM.googleapis.com/fcm/send/x",
        ] {
            assert!(valid_endpoint(ok), "{ok}");
        }
        for bad in [
            "http://fcm.googleapis.com/fcm/send/x",
            "https://evil.example.com/fcm.googleapis.com",
            "https://fcm.googleapis.com.evil.com/x",
            "https://fcm.googleapis.com:8443/x",
            "https://user@fcm.googleapis.com/x",
            "https://notify.windows.com/x",
            "https://fcm.googleapis.com/a b",
            "",
        ] {
            assert!(!valid_endpoint(bad), "{bad}");
        }
        assert!(!valid_endpoint(&format!(
            "https://fcm.googleapis.com/{}",
            "a".repeat(MAX_ENDPOINT_CHARS)
        )));
    }

    #[test]
    fn audience_is_the_origin() {
        assert_eq!(
            audience("https://fcm.googleapis.com/fcm/send/abc").as_deref(),
            Some("https://fcm.googleapis.com")
        );
        assert_eq!(
            audience("https://wns2-par02p.notify.windows.com/w/?token=1").as_deref(),
            Some("https://wns2-par02p.notify.windows.com")
        );
        assert_eq!(audience("http://x"), None);
    }

    #[test]
    fn clean_times_sorts_dedupes_and_drops_past_and_far_times() {
        let hour = 3_600_000;
        let got = clean_times(
            &[
                NOW + 2 * hour,
                NOW - hour,
                NOW + hour,
                NOW + hour,
                NOW + HORIZON_MS + 1,
                NOW + 60_000,
            ],
            NOW,
        );
        assert_eq!(got, vec![NOW + 60_000, NOW + hour, NOW + 2 * hour]);
        let many: Vec<u64> = (1..100).map(|i| NOW + i * 60_000).collect();
        assert_eq!(clean_times(&many, NOW).len(), MAX_TIMES);
    }

    #[test]
    fn take_due_sends_once_for_everything_due_and_keeps_the_rest() {
        let (send, rest) = take_due(&[NOW - 60_000, NOW + 60_000, NOW + 3_600_000], NOW);
        assert!(send);
        assert_eq!(rest, vec![NOW + 3_600_000]);
        let (send, rest) = take_due(&[NOW + 3_600_000], NOW);
        assert!(!send);
        assert_eq!(rest, vec![NOW + 3_600_000]);
    }

    #[test]
    fn take_due_drops_a_stale_reminder_without_sending() {
        let (send, rest) = take_due(&[NOW - STALE_MS - 1], NOW);
        assert!(!send);
        assert!(rest.is_empty());
    }

    #[test]
    fn push_service_answers() {
        assert_eq!(sent(201), Sent::Ok);
        assert_eq!(sent(410), Sent::Gone);
        assert_eq!(sent(404), Sent::Gone);
        assert_eq!(sent(429), Sent::Failed);
        assert_eq!(sent(500), Sent::Failed);
    }

    #[test]
    fn keys_round_trip_and_the_public_key_is_an_uncompressed_point() {
        let k = key();
        assert_eq!(
            key_from_b64(&private_b64(&k)).unwrap().to_bytes(),
            k.to_bytes()
        );
        let public = URL_SAFE_NO_PAD.decode(public_b64(&k)).unwrap();
        assert_eq!(public.len(), 65);
        assert_eq!(public[0], 4);
        assert!(key_from_bytes(&[0u8; 32]).is_none());
    }

    #[test]
    fn the_vapid_token_verifies_against_the_public_key() {
        let k = key();
        let jwt = vapid_jwt(
            &k,
            "https://fcm.googleapis.com",
            1_800_086_400,
            "https://myleet.example",
        );
        let parts: Vec<&str> = jwt.split('.').collect();
        assert_eq!(parts.len(), 3);
        let header: serde_json::Value =
            serde_json::from_slice(&URL_SAFE_NO_PAD.decode(parts[0]).unwrap()).unwrap();
        assert_eq!(header["alg"], "ES256");
        let claims: serde_json::Value =
            serde_json::from_slice(&URL_SAFE_NO_PAD.decode(parts[1]).unwrap()).unwrap();
        assert_eq!(claims["aud"], "https://fcm.googleapis.com");
        assert_eq!(claims["exp"], 1_800_086_400u64);
        assert_eq!(claims["sub"], "https://myleet.example");
        let sig = Signature::from_slice(&URL_SAFE_NO_PAD.decode(parts[2]).unwrap()).unwrap();
        let public = URL_SAFE_NO_PAD.decode(public_b64(&k)).unwrap();
        let vk = VerifyingKey::from_sec1_bytes(&public).unwrap();
        assert!(
            vk.verify(format!("{}.{}", parts[0], parts[1]).as_bytes(), &sig)
                .is_ok()
        );
        assert_eq!(authorization(&jwt, "PUB"), format!("vapid t={jwt}, k=PUB"));
    }
}
