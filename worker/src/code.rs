//! One-time email codes for sign-in and sign-up. A code is 6 digits, lasts 10 minutes and
//! allows 5 tries. D1 keeps one row per email (keyed by the email's SHA-256) with the code's
//! hash, never the code itself; a new request replaces the row, so only the latest code works.

use crate::session::{ct_eq, sha256_hex};

pub const DIGITS: usize = 6;
const SPACE: u32 = 1_000_000;
/// The largest multiple of `SPACE` that fits in a `u32`. Draws at or above it are redrawn, so
/// `x % SPACE` has no modulo bias and every code is equally likely.
const UNBIASED_BELOW: u32 = (u32::MAX / SPACE) * SPACE;
pub const TTL_SECS: u64 = 10 * 60;
/// Wrong tries allowed per code; the last wrong one deletes it.
pub const MAX_TRIES: u32 = 5;
/// The one message for a wrong, expired, used-up or unknown code.
pub const WRONG: &str = "wrong or expired code";

/// What the code is for, stored with it so a sign-in code can't finish a sign-up.
#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum Purpose {
    SignIn,
    SignUp,
}

impl Purpose {
    pub fn as_str(self) -> &'static str {
        match self {
            Purpose::SignIn => "signin",
            Purpose::SignUp => "signup",
        }
    }

    pub fn parse(s: &str) -> Option<Purpose> {
        match s {
            "signin" => Some(Purpose::SignIn),
            "signup" => Some(Purpose::SignUp),
            _ => None,
        }
    }
}

/// A uniform 6-digit code from `draw`, which must return uniform random `u32`s (a CSPRNG).
pub fn generate(mut draw: impl FnMut() -> u32) -> String {
    loop {
        let x = draw();
        if x < UNBIASED_BELOW {
            return format!("{:0width$}", x % SPACE, width = DIGITS);
        }
    }
}

/// A typed or pasted code: spaces and dashes are dropped, and the rest must be 6 digits.
pub fn parse_input(raw: &str) -> Option<String> {
    let s: String = raw
        .chars()
        .filter(|c| !c.is_whitespace() && *c != '-')
        .collect();
    (s.len() == DIGITS && s.bytes().all(|b| b.is_ascii_digit())).then_some(s)
}

/// The row key: the normalized email's SHA-256, so D1 never holds a raw email here.
pub fn email_hash(email: &str) -> String {
    sha256_hex(email.as_bytes())
}

/// Bound to the email, so the same code for two people hashes differently.
pub fn hash(email: &str, code: &str) -> String {
    sha256_hex(format!("{email}:{code}").as_bytes())
}

/// A stored code as one verification attempt sees it: `attempts` already counts this try.
pub struct Pending<'a> {
    pub code_hash: &'a str,
    pub purpose: Option<Purpose>,
    pub attempts: u32,
    pub expires_at_ms: u64,
}

#[derive(PartialEq, Eq, Debug)]
pub enum Check {
    Accept,
    Wrong {
        tries_left: u32,
    },
    /// Expired or out of tries: the row should go, and a new code is the only way on.
    Gone,
}

pub fn check(p: &Pending, email: &str, code: &str, purpose: Purpose, now_ms: u64) -> Check {
    if now_ms >= p.expires_at_ms || p.attempts > MAX_TRIES {
        return Check::Gone;
    }
    let same = ct_eq(hash(email, code).as_bytes(), p.code_hash.as_bytes());
    if same && p.purpose == Some(purpose) {
        return Check::Accept;
    }
    match MAX_TRIES - p.attempts {
        0 => Check::Gone,
        tries_left => Check::Wrong { tries_left },
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// A small deterministic generator for the uniformity test (not for real codes).
    fn xorshift(mut s: u32) -> impl FnMut() -> u32 {
        move || {
            s ^= s << 13;
            s ^= s >> 17;
            s ^= s << 5;
            s
        }
    }

    #[test]
    fn codes_are_six_digits() {
        let mut draw = xorshift(0x1234_5678);
        for _ in 0..10_000 {
            let c = generate(&mut draw);
            assert_eq!(c.len(), 6, "{c}");
            assert!(c.bytes().all(|b| b.is_ascii_digit()), "{c}");
        }
        assert_eq!(generate(|| 7), "000007");
        assert_eq!(generate(|| 999_999), "999999");
    }

    #[test]
    fn draws_in_the_biased_tail_are_redrawn() {
        assert_eq!(UNBIASED_BELOW, 4_294_000_000);
        assert_eq!(UNBIASED_BELOW % SPACE, 0);
        let mut draws = [u32::MAX, UNBIASED_BELOW, UNBIASED_BELOW - 1].into_iter();
        // The first two would bias toward low codes; the third is the last unbiased value.
        assert_eq!(generate(|| draws.next().unwrap()), "999999");
    }

    #[test]
    fn codes_spread_evenly() {
        let mut draw = xorshift(0x9e37_79b9);
        let mut buckets = [0u32; 10];
        let n = 200_000;
        for _ in 0..n {
            let c = generate(&mut draw);
            buckets[usize::from(c.as_bytes()[0] - b'0')] += 1;
        }
        for b in buckets {
            assert!(
                (b as f64 - n as f64 / 10.0).abs() < n as f64 * 0.005,
                "{buckets:?}"
            );
        }
    }

    #[test]
    fn input_accepts_pasted_spacing() {
        assert_eq!(parse_input("123456").as_deref(), Some("123456"));
        assert_eq!(parse_input(" 123 456 ").as_deref(), Some("123456"));
        assert_eq!(parse_input("123-456").as_deref(), Some("123456"));
        assert_eq!(parse_input("12345"), None);
        assert_eq!(parse_input("1234567"), None);
        assert_eq!(parse_input("12a456"), None);
        assert_eq!(parse_input("１２３４５６"), None);
    }

    fn pending(code_hash: &str, attempts: u32) -> Pending<'_> {
        Pending {
            code_hash,
            purpose: Some(Purpose::SignUp),
            attempts,
            expires_at_ms: 1_000_000,
        }
    }

    #[test]
    fn right_code_wrong_code_and_purpose() {
        let h = hash("a@b.co", "042917");
        let p = pending(&h, 1);
        assert_eq!(
            check(&p, "a@b.co", "042917", Purpose::SignUp, 0),
            Check::Accept
        );
        assert_eq!(
            check(&p, "a@b.co", "042918", Purpose::SignUp, 0),
            Check::Wrong { tries_left: 4 }
        );
        // A sign-up code can't finish a sign-in, and the mismatch costs a try.
        assert_eq!(
            check(&p, "a@b.co", "042917", Purpose::SignIn, 0),
            Check::Wrong { tries_left: 4 }
        );
        // The hash is bound to the email.
        assert_eq!(
            check(&p, "c@d.co", "042917", Purpose::SignUp, 0),
            Check::Wrong { tries_left: 4 }
        );
        assert_ne!(hash("a@b.co", "042917"), hash("c@d.co", "042917"));
        assert_eq!(email_hash("a@b.co"), email_hash("a@b.co"));
        assert!(!email_hash("a@b.co").contains('@'));
    }

    #[test]
    fn five_wrong_tries_use_the_code_up() {
        let h = hash("a@b.co", "042917");
        let left: Vec<_> = (1..=MAX_TRIES)
            .map(|n| check(&pending(&h, n), "a@b.co", "000000", Purpose::SignUp, 0))
            .collect();
        assert_eq!(
            left,
            [
                Check::Wrong { tries_left: 4 },
                Check::Wrong { tries_left: 3 },
                Check::Wrong { tries_left: 2 },
                Check::Wrong { tries_left: 1 },
                Check::Gone,
            ]
        );
        // Even the right code fails once the tries are spent.
        assert_eq!(
            check(
                &pending(&h, MAX_TRIES + 1),
                "a@b.co",
                "042917",
                Purpose::SignUp,
                0
            ),
            Check::Gone
        );
        // The fifth try still accepts the right code.
        assert_eq!(
            check(
                &pending(&h, MAX_TRIES),
                "a@b.co",
                "042917",
                Purpose::SignUp,
                0
            ),
            Check::Accept
        );
    }

    #[test]
    fn expired_codes_fail() {
        let h = hash("a@b.co", "042917");
        let p = pending(&h, 1);
        assert_eq!(
            check(&p, "a@b.co", "042917", Purpose::SignUp, 999_999),
            Check::Accept
        );
        assert_eq!(
            check(&p, "a@b.co", "042917", Purpose::SignUp, 1_000_000),
            Check::Gone
        );
    }

    #[test]
    fn a_new_code_replaces_the_old_one() {
        // One row per email: the replacement's hash is what an attempt compares against.
        let old = hash("a@b.co", "111111");
        let new = hash("a@b.co", "222222");
        let p = pending(&new, 1);
        assert_ne!(old, new);
        assert_eq!(
            check(&p, "a@b.co", "111111", Purpose::SignUp, 0),
            Check::Wrong { tries_left: 4 }
        );
        assert_eq!(
            check(&p, "a@b.co", "222222", Purpose::SignUp, 0),
            Check::Accept
        );
    }

    #[test]
    fn purposes_round_trip() {
        for p in [Purpose::SignIn, Purpose::SignUp] {
            assert_eq!(Purpose::parse(p.as_str()), Some(p));
        }
        assert_eq!(Purpose::parse("link"), None);
    }
}
