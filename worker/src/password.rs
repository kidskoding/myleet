//! Optional passwords. Hashing is PBKDF2-HMAC-SHA256 through the runtime's WebCrypto
//! (api.rs), never a Rust hash compiled to wasm, which would blow the CPU limit. This
//! module holds the stored format, the length rules and the attempt limits.

use crate::session::ct_eq;
use base64::Engine;
use base64::engine::general_purpose::STANDARD_NO_PAD as B64;

/// The most Workers' WebCrypto allows for PBKDF2. Stored per hash, so it can rise later.
pub const ITERATIONS: u32 = 100_000;
pub const SALT_BYTES: usize = 16;
pub const HASH_BYTES: usize = 32;
pub const MIN_CHARS: usize = 10;
pub const MAX_CHARS: usize = 128;
const SCHEME: &str = "pbkdf2-sha256";

/// Password tries count in 15-minute windows, per email and per IP.
pub const WINDOW_SECS: u64 = 15 * 60;
pub const PER_EMAIL_LIMIT: u32 = 10;
pub const PER_IP_LIMIT: u32 = 30;
// api.rs keeps every counter for an hour, so a window can't be longer than that.
const _: () = assert!(WINDOW_SECS <= crate::magic::RATE_WINDOW_SECS);

/// Setting or changing a password without the current one needs a sign-in this recent.
pub const RECENT_SIGN_IN_MS: u64 = 10 * 60 * 1000;

/// Hashed when an account has no password, so a miss costs the same time as a wrong guess.
pub const DUMMY_SALT: [u8; SALT_BYTES] = [0; SALT_BYTES];

#[derive(Debug, PartialEq, Eq)]
pub enum LengthError {
    TooShort,
    TooLong,
}

pub fn check_length(password: &str) -> Result<(), LengthError> {
    match password.chars().count() {
        n if n < MIN_CHARS => Err(LengthError::TooShort),
        n if n > MAX_CHARS => Err(LengthError::TooLong),
        _ => Ok(()),
    }
}

/// A parsed `pbkdf2-sha256$<iterations>$<salt>$<hash>` (base64, no padding).
#[derive(Debug, PartialEq, Eq)]
pub struct Stored {
    pub iterations: u32,
    pub salt: Vec<u8>,
    pub hash: Vec<u8>,
}

pub fn encode(iterations: u32, salt: &[u8], hash: &[u8]) -> String {
    format!(
        "{SCHEME}${iterations}${}${}",
        B64.encode(salt),
        B64.encode(hash)
    )
}

pub fn parse(s: &str) -> Option<Stored> {
    let mut parts = s.split('$');
    if parts.next()? != SCHEME {
        return None;
    }
    let iterations = parts.next()?.parse::<u32>().ok().filter(|&n| n > 0)?;
    let salt = B64.decode(parts.next()?).ok()?;
    let hash = B64.decode(parts.next()?).ok()?;
    (parts.next().is_none() && salt.len() == SALT_BYTES && hash.len() == HASH_BYTES).then_some(
        Stored {
            iterations,
            salt,
            hash,
        },
    )
}

/// `derived` is PBKDF2 of the attempt with `stored`'s salt and iterations.
pub fn matches(stored: &Stored, derived: &[u8]) -> bool {
    ct_eq(&stored.hash, derived)
}

pub fn recent_sign_in(session_created_ms: u64, now_ms: u64) -> bool {
    now_ms.saturating_sub(session_created_ms) < RECENT_SIGN_IN_MS
}

/// KV key for a sign-up's password hash, waiting for its confirmation link. Keyed by the
/// link's token hash, so KV never holds the token itself.
/// The KV value of a pending sign-up: the SHA-256 of the signing-up browser's cookie token,
/// then the stored password hash.
pub fn pending_value(browser_hash: &str, stored: &str) -> String {
    format!("{browser_hash} {stored}")
}

/// The password hash to save on confirmation, only when the link opens in the browser that
/// signed up. Anyone can sign up with someone else's email, so a click elsewhere proves the
/// email but must not hand the account a password its owner never chose.
pub fn pending_password<'a>(value: &'a str, browser_token: Option<&str>) -> Option<&'a str> {
    let (want, stored) = value.split_once(' ')?;
    let token = browser_token.filter(|t| crate::session::valid_token(t))?;
    let got = crate::session::token_hash(token);
    (crate::session::ct_eq(got.as_bytes(), want.as_bytes()) && parse(stored).is_some())
        .then_some(stored)
}

pub fn pending_key(token_hash: &str) -> String {
    format!("signup:{token_hash}")
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::session::sha256_hex;

    // Stands in for WebCrypto PBKDF2: depends on every input, which is all these tests need.
    fn derive(password: &str, salt: &[u8], iterations: u32) -> Vec<u8> {
        let mut input = password.as_bytes().to_vec();
        input.extend_from_slice(salt);
        input.extend_from_slice(&iterations.to_be_bytes());
        let hex = sha256_hex(&input);
        (0..HASH_BYTES)
            .map(|i| u8::from_str_radix(&hex[i * 2..i * 2 + 2], 16).unwrap())
            .collect()
    }

    fn verify(stored: &str, attempt: &str) -> bool {
        parse(stored).is_some_and(|s| matches(&s, &derive(attempt, &s.salt, s.iterations)))
    }

    #[test]
    fn format_round_trips() {
        let salt = [7u8; SALT_BYTES];
        let hash = derive("correct horse battery", &salt, ITERATIONS);
        let s = encode(ITERATIONS, &salt, &hash);
        assert!(s.starts_with("pbkdf2-sha256$100000$"), "{s}");
        assert_eq!(s.split('$').count(), 4);
        assert_eq!(
            parse(&s),
            Some(Stored {
                iterations: ITERATIONS,
                salt: salt.to_vec(),
                hash
            })
        );
    }

    #[test]
    fn right_and_wrong_passwords() {
        let salt = [42u8; SALT_BYTES];
        let s = encode(
            ITERATIONS,
            &salt,
            &derive("correct horse battery", &salt, ITERATIONS),
        );
        assert!(verify(&s, "correct horse battery"));
        assert!(!verify(&s, "correct horse batterY"));
        assert!(!verify(&s, ""));
    }

    #[test]
    fn tampered_strings_fail() {
        let salt = [1u8; SALT_BYTES];
        let s = encode(1000, &salt, &derive("hunter2hunter2", &salt, 1000));
        assert!(verify(&s, "hunter2hunter2"));
        let fewer_rounds = s.replacen("$1000$", "$999$", 1);
        assert!(!verify(&fewer_rounds, "hunter2hunter2"));
        let parts: Vec<&str> = s.split('$').collect();
        let other_hash = encode(1000, &salt, &[0u8; HASH_BYTES]);
        assert!(!verify(&other_hash, "hunter2hunter2"));
        let other_salt = format!(
            "{}${}${}${}",
            parts[0],
            parts[1],
            B64.encode([2u8; SALT_BYTES]),
            parts[3]
        );
        assert!(!verify(&other_salt, "hunter2hunter2"));
        for bad in [
            "",
            "plain",
            &s.replacen("pbkdf2-sha256", "pbkdf2-sha1", 1),
            &s.replacen("$1000$", "$0$", 1),
            &s.replacen("$1000$", "$-1$", 1),
            &format!("{s}$extra"),
            &format!("{}${}${}", parts[0], parts[1], parts[2]),
            &encode(1000, &[1u8; 8], &[0u8; HASH_BYTES]),
            &encode(1000, &salt, &[0u8; 16]),
            &s.replacen(parts[3], "!!!", 1),
        ] {
            assert_eq!(parse(bad), None, "{bad:?}");
        }
    }

    #[test]
    fn length_rules() {
        assert_eq!(check_length("123456789"), Err(LengthError::TooShort));
        assert_eq!(check_length(""), Err(LengthError::TooShort));
        assert_eq!(check_length("1234567890"), Ok(()));
        assert_eq!(check_length(&"x".repeat(MAX_CHARS)), Ok(()));
        assert_eq!(
            check_length(&"x".repeat(MAX_CHARS + 1)),
            Err(LengthError::TooLong)
        );
        // Characters, not bytes: ten accented letters are long enough.
        assert_eq!(check_length(&"é".repeat(10)), Ok(()));
        assert_eq!(check_length(&"é".repeat(5)), Err(LengthError::TooShort));
    }

    #[test]
    fn recent_sign_in_window() {
        let t = 1_800_000_000_000;
        assert!(recent_sign_in(t, t));
        assert!(recent_sign_in(t, t + RECENT_SIGN_IN_MS - 1));
        assert!(!recent_sign_in(t, t + RECENT_SIGN_IN_MS));
        // A session stamped ahead of the clock counts as recent rather than underflowing.
        assert!(recent_sign_in(t + 5_000, t));
    }

    #[test]
    fn pending_sign_up_key() {
        let k = pending_key(&"ab".repeat(32));
        assert_eq!(k, format!("signup:{}", "ab".repeat(32)));
    }

    #[test]
    fn password_attaches_only_in_the_signing_up_browser() {
        let salt = [7u8; SALT_BYTES];
        let stored = encode(
            ITERATIONS,
            &salt,
            &derive("correct horse battery", &salt, ITERATIONS),
        );
        let mine = "ab".repeat(32);
        let value = pending_value(&crate::session::token_hash(&mine), &stored);
        assert_eq!(pending_password(&value, Some(&mine)), Some(stored.as_str()));
        assert_eq!(pending_password(&value, None), None);
        assert_eq!(pending_password(&value, Some(&"cd".repeat(32))), None);
        assert_eq!(pending_password(&value, Some("not-a-token")), None);
        // A value missing its browser hash, or with a broken password hash, never attaches.
        assert_eq!(pending_password(&stored, Some(&mine)), None);
        let broken = pending_value(&crate::session::token_hash(&mine), "pbkdf2-sha256$1$x$y");
        assert_eq!(pending_password(&broken, Some(&mine)), None);
    }
}
