//! The kind of job the learner is looking for, picked in onboarding, and what it changes:
//! for internship and co-op, a hard problem waits as new work until its topic is strong.

use serde::{Deserialize, Serialize};

use crate::catalog::{Difficulty, Problem};
use crate::skills::Level;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Job {
    Internship,
    Coop,
    Newgrad,
    Notlooking,
}

impl Job {
    /// `None` for an empty or unknown value, so an older or newer client never breaks a plan.
    pub fn parse(s: &str) -> Option<Job> {
        serde_json::from_value(serde_json::Value::String(s.to_string())).ok()
    }
}

/// Whether `p` waits as new work for this learner, given its topic's level.
pub fn holds_back(job: Option<Job>, p: &Problem, level: Level) -> bool {
    matches!(job, Some(Job::Internship | Job::Coop))
        && p.difficulty == Difficulty::Hard
        && level < Level::Strong
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_saved_answers_and_ignores_the_rest() {
        assert_eq!(Job::parse("coop"), Some(Job::Coop));
        assert_eq!(Job::parse("notlooking"), Some(Job::Notlooking));
        assert_eq!(Job::parse(""), None);
        assert_eq!(Job::parse("staff"), None);
    }
}
