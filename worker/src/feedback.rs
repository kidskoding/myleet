//! In-app feedback: what a learner sends from the "Send feedback" dialog. Stored in D1 and,
//! when `RESEND_API_KEY` and `FEEDBACK_TO` are both set, emailed to the author.

use serde::Deserialize;

pub const MAX_CHARS: usize = 4000;
pub const MAX_PAGE_CHARS: usize = 512;
pub const MAX_USER_AGENT_CHARS: usize = 512;
/// Messages per rate window (`magic::RATE_WINDOW_SECS`), counted per IP and per account.
pub const PER_IP_LIMIT: u32 = 10;
pub const PER_USER_LIMIT: u32 = 10;

/// shields.io, because GitHub's API rate-limits the shared Cloudflare egress IPs.
pub const REPO_API: &str = "https://img.shields.io/github/stars/kidskoding/myleet.json";
pub const STARS_KEY: &str = "github:stars";
pub const STARS_TTL_SECS: u64 = 3600;

pub fn parse_stars(body: &str) -> Option<u64> {
    serde_json::from_str::<serde_json::Value>(body)
        .ok()?
        .get("value")?
        .as_str()?
        .parse()
        .ok()
}

#[derive(Debug, Deserialize)]
pub struct Feedback {
    pub message: String,
    pub page: String,
    /// The learner agreed to an email reply; only honoured when signed in.
    #[serde(default)]
    pub reply: bool,
}

/// The trimmed message, or the 400 message for feedback the Worker refuses.
pub fn check(f: &Feedback) -> Result<&str, &'static str> {
    let message = f.message.trim();
    if message.is_empty() {
        return Err("write a message first");
    }
    if message.chars().count() > MAX_CHARS {
        return Err("message must be at most 4000 characters");
    }
    if !f.page.starts_with('/') || f.page.chars().count() > MAX_PAGE_CHARS {
        return Err("page must be a path on this site");
    }
    Ok(message)
}

pub fn clip_user_agent(ua: &str) -> String {
    ua.chars().take(MAX_USER_AGENT_CHARS).collect()
}

pub struct Mail<'a> {
    pub from: &'a str,
    pub to: &'a str,
    pub reply_to: Option<&'a str>,
    pub message: &'a str,
    pub page: &'a str,
    pub user_id: Option<&'a str>,
    pub user_agent: &'a str,
}

/// The Resend `POST /emails` body. Plain text only, so nothing the learner typed renders as HTML.
pub fn resend_body(m: &Mail) -> String {
    let who = m
        .user_id
        .map_or("a guest".to_string(), |id| format!("user {id}"));
    let reply = m
        .reply_to
        .map_or("No reply wanted".to_string(), |e| format!("Reply to {e}"));
    let text = format!(
        "{}\n\nPage: {}\nFrom: {who}\n{reply}\nBrowser: {}",
        m.message, m.page, m.user_agent
    );
    let mut body = serde_json::json!({
        "from": m.from,
        "to": [m.to],
        "subject": format!("myleet feedback on {}", m.page),
        "text": text,
    });
    if let Some(e) = m.reply_to {
        body["reply_to"] = e.into();
    }
    body.to_string()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn fb(message: &str, page: &str) -> Feedback {
        Feedback {
            message: message.to_string(),
            page: page.to_string(),
            reply: false,
        }
    }

    #[test]
    fn trims_and_accepts_a_message() {
        assert_eq!(
            check(&fb("  the timer froze \n", "/plan")),
            Ok("the timer froze")
        );
    }

    #[test]
    fn refuses_empty_or_blank() {
        assert!(check(&fb("", "/")).is_err());
        assert!(check(&fb("   \n\t", "/")).is_err());
    }

    #[test]
    fn length_limit_counts_characters_not_bytes() {
        assert!(check(&fb(&"a".repeat(MAX_CHARS), "/")).is_ok());
        assert!(check(&fb(&"a".repeat(MAX_CHARS + 1), "/")).is_err());
        assert!(check(&fb(&"é".repeat(MAX_CHARS), "/")).is_ok());
    }

    #[test]
    fn page_must_be_a_site_path() {
        assert!(check(&fb("hi", "https://evil.example/")).is_err());
        assert!(check(&fb("hi", "")).is_err());
        assert!(check(&fb("hi", &format!("/{}", "a".repeat(MAX_PAGE_CHARS)))).is_err());
        assert!(check(&fb("hi", "/p/two-sum?tab=notes")).is_ok());
    }

    #[test]
    fn reads_the_star_count() {
        assert_eq!(
            parse_stars(r#"{"label":"stars","message":"42","value":"42"}"#),
            Some(42)
        );
        assert_eq!(parse_stars(r#"{"value":"1.2k"}"#), None);
        assert_eq!(parse_stars(r#"{"message": "rate limited"}"#), None);
        assert_eq!(parse_stars("not json"), None);
    }

    #[test]
    fn clips_long_user_agents() {
        assert_eq!(
            clip_user_agent(&"x".repeat(900)).len(),
            MAX_USER_AGENT_CHARS
        );
    }

    #[test]
    fn email_sets_reply_to_only_when_agreed() {
        let mut m = Mail {
            from: "myleet <noreply@myleet.dev>",
            to: "me@example.com",
            reply_to: None,
            message: "<b>hi</b>",
            page: "/plan",
            user_id: None,
            user_agent: "UA",
        };
        let v: serde_json::Value = serde_json::from_str(&resend_body(&m)).unwrap();
        assert!(v.get("reply_to").is_none());
        assert!(v.get("html").is_none());
        assert!(v["text"].as_str().unwrap().contains("From: a guest"));
        m.reply_to = Some("learner@example.com");
        m.user_id = Some("u1");
        let v: serde_json::Value = serde_json::from_str(&resend_body(&m)).unwrap();
        assert_eq!(v["reply_to"], "learner@example.com");
        assert!(
            v["text"]
                .as_str()
                .unwrap()
                .contains("Reply to learner@example.com")
        );
    }
}
