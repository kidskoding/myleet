//! Interviewer follow-ups: after a clean pass, the twist a real interviewer asks next
//! ("what if the input streams in?"), written per problem in `problem.toml` and answered
//! by picking one of a few approaches. Which one is asked comes from the learner's own
//! data: a follow-up they missed comes back first, then one that matches a mistake they
//! keep making, a topic their target companies lean on, or a topic they are weak in.
//!
//! A miss keeps the clean pass (they did solve the problem) but brings the problem back
//! within `GAP_DAYS`, so the question is asked again on that review.

use std::collections::HashMap;

use jiff::{SignedDuration, Timestamp};
use serde::{Deserialize, Serialize};

use crate::catalog::{Catalog, Problem};
use crate::mistakes::{Habit, Profile};
use crate::progress::{Event, kind};
use crate::skills::{self, Report};

/// Data on a `follow_up` event: the follow-up's `id` and the `result`.
pub const ID: &str = "id";
pub const RESULT: &str = "result";

/// A missed follow-up brings its problem back within this many days.
pub const GAP_DAYS: i64 = 3;
/// A follow-up answered right is not asked again for this long.
const RIGHT_REST: SignedDuration = SignedDuration::from_hours(30 * 24);

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct FollowUp {
    /// Unique within the problem and never renamed: results are keyed by it.
    pub id: String,
    pub ask: String,
    /// The first choice is the right one; the app shows them shuffled.
    pub choices: Vec<String>,
    /// Why the right choice works, shown after the learner answers.
    pub why: String,
    /// The module whose technique the answer uses, when it is worth steering by.
    #[serde(default, skip_serializing_if = "String::is_empty")]
    pub module: String,
    /// The mistake this follow-up exercises, so a learner who keeps making it gets it.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub habit: Option<Habit>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Answer {
    Right,
    Missed,
    Skipped,
}

impl Answer {
    pub fn as_str(self) -> &'static str {
        match self {
            Answer::Right => "right",
            Answer::Missed => "missed",
            Answer::Skipped => "skipped",
        }
    }

    pub fn parse(s: &str) -> Option<Answer> {
        [Answer::Right, Answer::Missed, Answer::Skipped]
            .into_iter()
            .find(|a| a.as_str() == s)
    }
}

/// One recorded answer.
#[derive(Debug, Clone, Copy)]
pub struct Answered<'a> {
    pub time: Timestamp,
    pub problem: &'a str,
    pub id: &'a str,
    pub answer: Answer,
}

/// Every recorded answer, oldest first.
pub fn results(events: &[Event]) -> Vec<Answered<'_>> {
    let mut out: Vec<Answered<'_>> = events
        .iter()
        .filter(|e| e.kind == kind::FOLLOW_UP)
        .filter_map(|e| {
            Some(Answered {
                time: e.time,
                problem: e.problem.as_str(),
                id: e.data.get(ID)?.as_str(),
                answer: Answer::parse(e.data.get(RESULT)?)?,
            })
        })
        .collect();
    out.sort_by_key(|r| r.time);
    out
}

/// Problems whose latest answered (not skipped) follow-up was a miss, with when it was
/// missed. `pick` reads answers the same way, so the missed question is the one asked next.
pub fn missed(events: &[Event]) -> HashMap<String, Timestamp> {
    let mut latest: HashMap<&str, Answered<'_>> = HashMap::new();
    for r in results(events) {
        if r.answer != Answer::Skipped {
            latest.insert(r.problem, r);
        }
    }
    latest
        .into_iter()
        .filter(|(_, r)| r.answer == Answer::Missed)
        .map(|(p, r)| (p.to_string(), r.time))
        .collect()
}

/// The sentence a review's reason adds while its last answered follow-up was missed.
pub const MISSED_REASON: &str =
    "You missed its follow-up question last time, so it comes up again after a clean pass";

/// What the pick reads from the learner.
#[derive(Clone, Copy)]
pub struct Learner<'a> {
    pub events: &'a [Event],
    pub profile: &'a Profile,
    pub report: &'a Report,
    pub leans: &'a Leans,
    pub now: Timestamp,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Pick {
    pub id: String,
    /// Why this one, as a sentence for the learner; `None` when nothing personal chose it.
    pub because: Option<String>,
}

/// Company names per module, most problems first, from `planner::relevance`.
pub type Leans = HashMap<usize, Vec<String>>;

/// Folds per-technique company relevance into per-module company names.
pub fn leans(rel: &HashMap<(usize, usize), Vec<(String, usize)>>) -> Leans {
    let mut sums: HashMap<usize, HashMap<&str, usize>> = HashMap::new();
    for ((m, _), cos) in rel {
        for (co, n) in cos {
            *sums.entry(*m).or_default().entry(co.as_str()).or_default() += n;
        }
    }
    sums.into_iter()
        .map(|(m, cos)| {
            let mut v: Vec<(&str, usize)> = cos.into_iter().collect();
            v.sort_by(|a, b| b.1.cmp(&a.1).then(a.0.cmp(b.0)));
            (m, v.into_iter().map(|(c, _)| c.to_string()).collect())
        })
        .collect()
}

fn plain(text: &str) -> String {
    let t = text.replace("**", "");
    let mut cs = t.chars();
    cs.next()
        .map_or(String::new(), |c| c.to_lowercase().chain(cs).collect())
}

/// The follow-up to ask after a clean pass of `problem`, or `None` when every one was
/// answered right lately. Ties go to the order the follow-ups are written in.
pub fn pick(
    c: &Catalog,
    problem: &Problem,
    follow_ups: &[FollowUp],
    l: &Learner<'_>,
) -> Option<Pick> {
    let Learner {
        events,
        profile,
        report,
        leans,
        now,
    } = *l;
    // A skip says nothing about whether they know it, so it never hides an earlier answer.
    let mut last: HashMap<&str, Answered<'_>> = HashMap::new();
    for r in results(events)
        .into_iter()
        .filter(|r| r.problem == problem.id)
    {
        if r.answer != Answer::Skipped || !last.contains_key(r.id) {
            last.insert(r.id, r);
        }
    }
    let module_index = |id: &str| c.modules.iter().position(|m| m.id == id);
    let weak = |m: usize| {
        report
            .techniques
            .iter()
            .any(|s| s.module == m && s.flagged())
    };
    let mut best: Option<(i32, &FollowUp, Option<String>)> = None;
    for f in follow_ups {
        let (mut score, mut because) = match last.get(f.id.as_str()) {
            Some(r) if r.answer == Answer::Right && now.duration_since(r.time) < RIGHT_REST => {
                continue;
            }
            Some(r) if r.answer == Answer::Missed => (
                100,
                Some("You missed this question last time, so here it is again".to_string()),
            ),
            Some(r) if r.answer == Answer::Skipped => (1, None),
            Some(_) => (0, None),
            None => (2, None),
        };
        let mut add = |points: i32, why: String| {
            score += points;
            if because.is_none() {
                because = Some(why);
            }
        };
        if let Some(h) = f.habit.and_then(|h| profile.get(h)) {
            add(4, format!("Picked for you because {}", plain(&h.text)));
        }
        if let Some(m) = module_index(&f.module) {
            let topic = skills::mid_sentence(&c.modules[m].title);
            if let Some(co) = leans.get(&m).and_then(|v| v.first()) {
                add(3, format!("Picked for you because {co} leans on {topic}"));
            }
            if weak(m) {
                add(
                    3,
                    format!("Picked for you because {topic} is one of your weaker topics"),
                );
            }
        }
        if best.as_ref().is_none_or(|(s, _, _)| score > *s) {
            best = Some((score, f, because));
        }
    }
    best.map(|(_, f, because)| Pick {
        id: f.id.clone(),
        because,
    })
}

#[cfg(test)]
mod tests {
    use std::collections::BTreeMap;

    use super::*;
    use crate::progress::mode;
    use crate::testutil::{day, good_catalog};

    fn fu(id: &str, module: &str, habit: Option<Habit>) -> FollowUp {
        FollowUp {
            id: id.into(),
            ask: format!("{id}?"),
            choices: vec!["right".into(), "wrong".into(), "also wrong".into()],
            why: "because".into(),
            module: module.into(),
            habit,
        }
    }

    fn answered(t: Timestamp, problem: &str, id: &str, a: Answer) -> Event {
        Event {
            time: t,
            kind: kind::FOLLOW_UP.into(),
            problem: problem.into(),
            attempt: "a1".into(),
            mode: mode::PRACTICE.into(),
            data: BTreeMap::from([
                (ID.to_string(), id.to_string()),
                (RESULT.to_string(), a.as_str().to_string()),
            ]),
        }
    }

    fn pick_for(events: &[Event], fus: &[FollowUp], leans: &Leans, profile: &Profile) -> Pick {
        let c = good_catalog();
        let p = c.problem("two-sum").unwrap();
        let report = Report::default();
        let l = Learner {
            events,
            profile,
            report: &report,
            leans,
            now: day(20),
        };
        pick(&c, p, fus, &l).unwrap()
    }

    #[test]
    fn written_order_wins_with_nothing_personal() {
        let fus = [fu("sorted", "", None), fu("stream", "", None)];
        let p = pick_for(&[], &fus, &Leans::new(), &Profile::default());
        assert_eq!(p.id, "sorted");
        assert_eq!(p.because, None);
    }

    #[test]
    fn a_miss_comes_back_first_and_a_right_answer_rests() {
        let fus = [
            fu("sorted", "", None),
            fu("stream", "", None),
            fu("space", "", None),
        ];
        let evs = [
            answered(day(10), "two-sum", "sorted", Answer::Right),
            answered(day(11), "two-sum", "space", Answer::Missed),
        ];
        let p = pick_for(&evs, &fus, &Leans::new(), &Profile::default());
        assert_eq!(p.id, "space");
        assert!(p.because.unwrap().starts_with("You missed this question"));

        let evs = [answered(day(10), "two-sum", "sorted", Answer::Right)];
        assert_eq!(
            pick_for(&evs, &fus, &Leans::new(), &Profile::default()).id,
            "stream"
        );

        let c = good_catalog();
        let all_right: Vec<Event> = fus
            .iter()
            .map(|f| answered(day(10), "two-sum", &f.id, Answer::Right))
            .collect();
        let p = c.problem("two-sum").unwrap();
        let (profile, report, leans) = (Profile::default(), Report::default(), Leans::new());
        let l = Learner {
            events: &all_right,
            profile: &profile,
            report: &report,
            leans: &leans,
            now: day(20),
        };
        let none = pick(&c, p, &fus, &l);
        assert_eq!(none, None);
    }

    #[test]
    fn a_skip_ranks_below_one_never_seen() {
        let fus = [fu("sorted", "", None), fu("stream", "", None)];
        let evs = [answered(day(10), "two-sum", "sorted", Answer::Skipped)];
        assert_eq!(
            pick_for(&evs, &fus, &Leans::new(), &Profile::default()).id,
            "stream"
        );
        // Skipping a missed question doesn't let a fresh one jump ahead of it.
        let evs = [
            answered(day(10), "two-sum", "stream", Answer::Missed),
            answered(day(13), "two-sum", "stream", Answer::Skipped),
        ];
        let p = pick_for(&evs, &fus, &Leans::new(), &Profile::default());
        assert_eq!(p.id, "stream");
        assert!(p.because.unwrap().starts_with("You missed this question"));
    }

    #[test]
    fn a_target_company_topic_and_a_repeated_mistake_steer_the_pick() {
        let fus = [fu("plain", "", None), fu("alpha", "alpha", None)];
        let leans = Leans::from([(0, vec!["Meta".to_string()])]);
        let p = pick_for(&[], &fus, &leans, &Profile::default());
        assert_eq!(p.id, "alpha");
        assert_eq!(
            p.because.as_deref(),
            Some("Picked for you because Meta leans on alpha")
        );

        let fus = [
            fu("alpha", "alpha", None),
            fu("dupes", "", Some(Habit::Duplicates)),
        ];
        let profile = Profile {
            habits: vec![crate::mistakes::HabitStat {
                habit: Habit::Duplicates,
                label: String::new(),
                week: 2,
                month: 2,
                fixed: 0,
                problems: vec![],
                text: "Duplicate values broke your answer in **2 problems** this week".into(),
                tip: String::new(),
            }],
            problems: 2,
        };
        let p = pick_for(&[], &fus, &leans, &profile);
        assert_eq!(p.id, "dupes");
        assert_eq!(
            p.because.as_deref(),
            Some(
                "Picked for you because duplicate values broke your answer in 2 problems this week"
            )
        );
    }

    #[test]
    fn the_latest_answer_decides_whether_a_problem_has_a_missed_follow_up() {
        let evs = [
            answered(day(10), "two-sum", "sorted", Answer::Missed),
            answered(day(11), "two-sum", "sorted", Answer::Skipped),
            answered(day(10), "p-one", "x", Answer::Missed),
            answered(day(12), "p-one", "x", Answer::Right),
        ];
        let m = missed(&evs);
        assert_eq!(m.get("two-sum"), Some(&day(10)));
        assert!(!m.contains_key("p-one"));
    }

    #[test]
    fn company_counts_fold_into_modules() {
        let rel = HashMap::from([
            (
                (1, 0),
                vec![("Meta".to_string(), 2), ("Stripe".to_string(), 1)],
            ),
            ((1, 1), vec![("Stripe".to_string(), 3)]),
        ]);
        assert_eq!(
            leans(&rel)[&1],
            vec!["Stripe".to_string(), "Meta".to_string()]
        );
    }
}
