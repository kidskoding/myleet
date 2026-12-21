//! Where each technique stands on the way to mastery, derived from history every time:
//! Learning, Solid, the Strong gate, then Mastered once an unseen problem is solved
//! cleanly on the first try without the topic on screen.

use std::collections::HashMap;

use jiff::tz::TimeZone;
use jiff::{SignedDuration, Timestamp};
use serde::Serialize;

use crate::catalog::Catalog;
use crate::leetcode;
use crate::progress::{Event, kind, mode};
use crate::schedule::{self, Outcome};
use crate::skills::{self, Level, Report, Skill, Sureness};

const MIXED_MODULE: &str = "mixed_interview_practice";

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Stage {
    Learning,
    Solid,
    Gate,
    Mastered,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct TechMastery {
    pub module: usize,
    pub technique: usize,
    pub stage: Stage,
    /// Problem id of the passed check; None when mastered with nothing unseen left.
    pub checked_with: Option<String>,
    /// When the check passed; None when mastered with nothing unseen left.
    pub mastered_at: Option<Timestamp>,
    /// Failed checks since the technique last reached the gate.
    pub failed_checks: u32,
    pub last_check_at: Option<Timestamp>,
    /// Curriculum problems never attempted here nor solved on LeetCode.
    pub unseen: Vec<usize>,
    /// Read Solid or above after one of its finished attempts here, so a Learning
    /// stage now is a relapse, not a first climb.
    pub was_solid: bool,
}

/// The attempt was opened without its topic on screen. Events from before the key
/// existed count as shown, so old history can't earn a mastery cold.
pub fn topic_hidden(opened: &Event) -> bool {
    opened.mode == mode::INTERVIEW || opened.data.get("topic_shown").is_some_and(|v| v == "0")
}

pub fn gate(s: &Skill) -> bool {
    s.level() == Level::Strong && matches!(s.sureness(), Sureness::FairlySure | Sureness::Sure)
}

/// One entry per curriculum technique (bank and mixed practice excluded), in reading order.
pub fn derive(
    c: &Catalog,
    events: &[Event],
    report: &Report,
    now: Timestamp,
    tz: &TimeZone,
) -> Vec<TechMastery> {
    let target = |id: &str| {
        c.problem(id)
            .map_or(SignedDuration::ZERO, skills::target_of)
    };
    let attempts = schedule::attempts(events, target);
    let solved = leetcode::solved_attempts(events);
    let opened: HashMap<&str, &Event> = events
        .iter()
        .filter(|e| e.kind == kind::OPENED)
        .rev()
        .map(|e| (e.attempt.as_str(), e))
        .collect();

    // Every first touch of a problem, here (placement and checkpoint included) or on LeetCode.
    let mut first: HashMap<&str, (Timestamp, &str)> = HashMap::new();
    let touches = events
        .iter()
        .filter(|e| e.kind == kind::OPENED)
        .map(|e| (e.problem.as_str(), e.time, e.attempt.as_str()))
        .chain(
            attempts
                .iter()
                .map(|a| (a.problem.as_str(), a.start, a.id.as_str())),
        )
        .chain(
            solved
                .iter()
                .filter_map(|a| Some((a.problem.as_str(), a.end?, a.id.as_str()))),
        );
    for (p, t, id) in touches {
        let f = first.entry(p).or_insert((t, id));
        *f = (*f).min((t, id));
    }

    let mut finished: Vec<_> = attempts
        .iter()
        .filter(|a| a.outcome != Outcome::None && a.end.is_some_and(|end| end <= now))
        .filter_map(|a| Some((a, c.problem(&a.problem)?)))
        .collect();
    finished.sort_by_key(|(a, _)| (a.start, a.id.clone()));
    let is_check = |a: &schedule::Attempt| {
        first.get(a.problem.as_str()) == Some(&(a.start, a.id.as_str()))
            && opened.get(a.id.as_str()).is_some_and(|o| topic_hidden(o))
    };
    // The technique's skill just before `at`, as `skills::feedback` replays it.
    let skill_before = |at: Timestamp, (module, technique): (usize, usize)| {
        let before: Vec<Event> = events.iter().filter(|e| e.time < at).cloned().collect();
        let states = schedule::compute(&before, target, |id| c.problem(id).map(|p| p.module), tz);
        let r = skills::assess(c, &before, &states, at, tz);
        r.get(module, technique)
            .map(|s| (s.level(), gate(s)))
            .unwrap_or((Level::New, false))
    };

    report
        .techniques
        .iter()
        .filter(|s| c.modules[s.module].id != MIXED_MODULE)
        .map(|s| {
            let t = &c.modules[s.module].techniques[s.technique];
            let unseen: Vec<usize> = t
                .problems
                .iter()
                .copied()
                .filter(|&i| !first.contains_key(c.problems()[i].id.as_str()))
                .collect();
            let mut m = TechMastery {
                module: s.module,
                technique: s.technique,
                stage: match s.level() {
                    l if l < Level::Solid => Stage::Learning,
                    _ if gate(s) => Stage::Gate,
                    _ => Stage::Solid,
                },
                checked_with: None,
                mastered_at: None,
                failed_checks: 0,
                last_check_at: None,
                unseen,
                was_solid: true,
            };
            if m.stage == Stage::Learning {
                let key = (s.module, s.technique);
                // Nothing reads Solid before a pass, so the replay starts at the first one.
                m.was_solid = finished
                    .iter()
                    .filter(|(_, p)| (p.module, p.technique) == key)
                    .skip_while(|(a, _)| a.outcome != Outcome::Pass)
                    .filter_map(|(a, _)| a.end)
                    .any(|end| {
                        skill_before(end + SignedDuration::from_nanos(1), key).0 >= Level::Solid
                    });
                return m;
            }
            // Walk the technique's attempts from its first possible check. A passed check
            // holds while the level stays at Solid or above, since the check itself puts a
            // new problem on the bottom rung and can dip it; falling below Solid voids it.
            // Failed checks count from the last time the technique reached the gate.
            let key = (s.module, s.technique);
            let mut passed: Option<&schedule::Attempt> = None;
            for (a, p) in finished
                .iter()
                .filter(|(_, p)| (p.module, p.technique) == key)
                .skip_while(|(a, _)| !is_check(a))
            {
                let (level, at_gate) = skill_before(a.start, key);
                if level < Level::Solid {
                    passed = None;
                }
                if !at_gate {
                    m.failed_checks = 0;
                }
                if passed.is_some() || !at_gate || !is_check(a) {
                    continue;
                }
                m.last_check_at = a.end;
                if skills::score(a, skills::target_of(p), skills::Runs::default()) == 1.0 {
                    passed = Some(a);
                } else {
                    m.failed_checks += 1;
                }
            }
            if let Some(a) = passed {
                m.stage = Stage::Mastered;
                m.checked_with = Some(a.problem.clone());
                m.mastered_at = a.end;
                return m;
            }
            if m.stage == Stage::Gate && m.unseen.is_empty() {
                m.stage = Stage::Mastered;
            }
            m
        })
        .collect()
}

/// When a technique mastered with nothing unseen left got there: the first event on its
/// problems from `since` to `now` after which it reads at the gate with every problem
/// touched. None when it already read so at `since`, or never does in between.
pub fn out_of_unseen_at(
    c: &Catalog,
    events: &[Event],
    (module, technique): (usize, usize),
    since: Timestamp,
    now: Timestamp,
    tz: &TimeZone,
) -> Option<Timestamp> {
    let target = |id: &str| {
        c.problem(id)
            .map_or(SignedDuration::ZERO, skills::target_of)
    };
    let ids: Vec<&str> = c.modules[module].techniques[technique]
        .problems
        .iter()
        .map(|&pi| c.problems()[pi].id.as_str())
        .collect();
    // Everything up to and including `t`, as the technique read right after it.
    let mastered_after = |t: Timestamp| {
        let before: Vec<Event> = events.iter().filter(|e| e.time <= t).cloned().collect();
        let touched = ids.iter().all(|id| before.iter().any(|e| e.problem == *id));
        let states = schedule::compute(&before, target, |id| c.problem(id).map(|p| p.module), tz);
        touched
            && skills::assess(c, &before, &states, t, tz)
                .get(module, technique)
                .is_some_and(gate)
    };
    let mut times: Vec<Timestamp> = events
        .iter()
        .filter(|e| e.time >= since && e.time <= now && ids.contains(&e.problem.as_str()))
        .map(|e| e.time)
        .collect();
    times.sort_unstable();
    times.dedup();
    let before_since = since - SignedDuration::from_nanos(1);
    if mastered_after(before_since) {
        return None;
    }
    times.into_iter().find(|&t| mastered_after(t))
}

#[cfg(test)]
mod tests {
    use std::collections::BTreeMap;

    use super::*;
    use crate::testutil::{chicago, day, event, wide_catalog};

    fn ev(t: Timestamp, k: &str, p: &str, id: &str, m: &str, data: &[(&str, &str)]) -> Event {
        let data: BTreeMap<String, String> = data
            .iter()
            .map(|(a, b)| (a.to_string(), b.to_string()))
            .collect();
        Event {
            problem: p.into(),
            attempt: id.into(),
            ..event(t, k, m, data)
        }
    }

    /// One attempt opened at `t` and passed 5 minutes later (target 25), with `extra`
    /// events in between and `opened` data `shown`.
    fn solve(p: &str, t: Timestamp, m: &str, shown: &[(&str, &str)], extra: &[&str]) -> Vec<Event> {
        let id = format!("{p}@{}", t.as_second());
        let mut out = vec![ev(t, kind::OPENED, p, &id, m, shown)];
        for (i, k) in extra.iter().enumerate() {
            out.push(ev(
                t + SignedDuration::from_mins(1 + i as i64),
                k,
                p,
                &id,
                m,
                &[],
            ));
        }
        out.push(ev(
            t + SignedDuration::from_mins(5),
            kind::PASSED,
            p,
            &id,
            m,
            &[("elapsed_ms", "300000")],
        ));
        out
    }

    fn clean(p: &str, t: Timestamp) -> Vec<Event> {
        solve(p, t, mode::PRACTICE, &[("topic_shown", "1")], &[])
    }

    fn hidden(p: &str, t: Timestamp) -> Vec<Event> {
        solve(p, t, mode::PRACTICE, &[("topic_shown", "0")], &[])
    }

    fn gave_up(p: &str, t: Timestamp) -> Vec<Event> {
        let id = format!("{p}@{}", t.as_second());
        vec![
            ev(t, kind::OPENED, p, &id, mode::PRACTICE, &[]),
            ev(
                t + SignedDuration::from_mins(30),
                kind::GAVE_UP,
                p,
                &id,
                mode::PRACTICE,
                &[],
            ),
        ]
    }

    fn leetcode(p: &str, at: Timestamp) -> Event {
        let s = at.as_second().to_string();
        ev(
            at,
            kind::LEETCODE_SOLVED,
            p,
            &format!("lc-{p}"),
            mode::LEETCODE,
            &[("solved_at", &s)],
        )
    }

    /// Noon on October `d`, counting on past the 31st.
    fn on(d: i64) -> Timestamp {
        day(1) + SignedDuration::from_hours(24 * (d - 1))
    }

    /// `problems` solved cleanly on each of `days`, each day an hour apart per problem.
    fn reps(problems: &[&str], days: &[i64]) -> Vec<Event> {
        let mut out = Vec::new();
        for &d in days {
            for (i, p) in problems.iter().enumerate() {
                out.extend(clean(p, on(d) + SignedDuration::from_hours(i as i64)));
            }
        }
        out
    }

    /// w-1 and w-2 climbed to the third rung: Strong, sure, with w-3 to w-5 and p-three unseen.
    fn strong() -> Vec<Event> {
        reps(&["w-1", "w-2"], &[1, 2, 5, 12])
    }

    fn derive_at(c: &Catalog, events: &[Event], now: Timestamp, m: usize, t: usize) -> TechMastery {
        let tz = chicago();
        let target = |id: &str| {
            c.problem(id)
                .map_or(SignedDuration::ZERO, skills::target_of)
        };
        let states = schedule::compute(events, target, |id| c.problem(id).map(|p| p.module), &tz);
        let report = skills::assess(c, events, &states, now, &tz);
        let all = derive(c, events, &report, now, &tz);
        assert_eq!(all.len(), 3, "one per curriculum technique, bank excluded");
        all.into_iter()
            .find(|x| (x.module, x.technique) == (m, t))
            .unwrap()
    }

    /// Technique two of alpha: p-three and w-1 to w-5.
    fn two(events: &[Event], now: Timestamp) -> TechMastery {
        derive_at(&wide_catalog(), events, now, 0, 1)
    }

    fn ids(c: &Catalog, xs: &[usize]) -> Vec<String> {
        xs.iter().map(|&i| c.problems()[i].id.clone()).collect()
    }

    #[test]
    fn learning_without_attempts() {
        let c = wide_catalog();
        let m = two(&[], day(20));
        assert_eq!(m.stage, Stage::Learning);
        assert_eq!(
            ids(&c, &m.unseen),
            ["p-three", "w-1", "w-2", "w-3", "w-4", "w-5"]
        );
        assert_eq!(
            (m.checked_with, m.mastered_at, m.failed_checks),
            (None, None, 0)
        );
    }

    #[test]
    fn one_clean_solve_is_solid() {
        let m = two(
            &clean("w-1", day(1)),
            day(1) + SignedDuration::from_hours(1),
        );
        assert_eq!(m.stage, Stage::Solid);
    }

    #[test]
    fn gate_needs_four_attempts() {
        // Three attempts on one problem reach Strong, but a first read is not sure enough.
        let three = reps(&["w-1"], &[1, 2, 5]);
        assert_eq!(two(&three, day(6)).stage, Stage::Solid);
        let four = reps(&["w-1"], &[1, 2, 5, 12]);
        assert_eq!(two(&four, day(13)).stage, Stage::Gate);
    }

    #[test]
    fn hidden_clean_first_try_at_gate_masters() {
        let mut e = strong();
        e.extend(hidden("w-3", day(13)));
        let m = two(&e, day(14));
        assert_eq!(m.stage, Stage::Mastered);
        assert_eq!(m.checked_with.as_deref(), Some("w-3"));
        assert_eq!(m.mastered_at, Some(day(13) + SignedDuration::from_mins(5)));
        assert_eq!(m.last_check_at, m.mastered_at);
    }

    #[test]
    fn check_dip_keeps_mastered() {
        // Just at the gate, the check's new problem on the bottom rung dips the level to Solid.
        let mut e = reps(&["w-1", "w-2"], &[1, 2]);
        assert_eq!(two(&e, day(3)).stage, Stage::Gate);
        e.extend(hidden("w-3", day(3)));
        let c = wide_catalog();
        let tz = chicago();
        let target = |id: &str| {
            c.problem(id)
                .map_or(SignedDuration::ZERO, skills::target_of)
        };
        let states = schedule::compute(&e, target, |_| None, &tz);
        let level = skills::assess(&c, &e, &states, day(4), &tz)
            .get(0, 1)
            .unwrap()
            .level();
        assert_eq!(level, Level::Solid);
        assert_eq!(two(&e, day(4)).stage, Stage::Mastered);
    }

    #[test]
    fn shown_topic_does_not_master() {
        let mut e = strong();
        e.extend(clean("w-3", day(13)));
        assert_eq!(two(&e, day(14)).stage, Stage::Gate);
    }

    #[test]
    fn old_events_count_as_shown() {
        let mut e = strong();
        e.extend(solve("w-3", day(13), mode::PRACTICE, &[], &[]));
        assert_eq!(two(&e, day(14)).stage, Stage::Gate);
    }

    #[test]
    fn interview_mode_counts_as_hidden() {
        let mut e = strong();
        e.extend(solve("w-3", day(13), mode::INTERVIEW, &[], &[]));
        let m = two(&e, day(14));
        assert_eq!(m.stage, Stage::Mastered);
        assert_eq!(m.checked_with.as_deref(), Some("w-3"));
    }

    #[test]
    fn hint_fails_check() {
        let mut e = strong();
        e.extend(solve(
            "w-3",
            day(13),
            mode::PRACTICE,
            &[("topic_shown", "0")],
            &[kind::HINT_REVEALED],
        ));
        let m = two(&e, day(14));
        assert_eq!(m.stage, Stage::Gate);
        assert_eq!(m.failed_checks, 1);
        assert_eq!(
            m.last_check_at,
            Some(day(13) + SignedDuration::from_mins(5))
        );
        assert_eq!(m.checked_with, None);
    }

    #[test]
    fn check_before_gate_does_not_count() {
        // w-3 is solved hidden and clean while the technique is only Solid.
        let mut e = reps(&["w-1"], &[1, 2]);
        e.extend(hidden("w-3", day(2) + SignedDuration::from_hours(3)));
        e.extend(reps(&["w-1", "w-3"], &[5, 12, 19]));
        let m = two(&e, day(20));
        assert_eq!(m.stage, Stage::Gate);
        assert_eq!((m.checked_with, m.failed_checks), (None, 0));
    }

    #[test]
    fn leetcode_never_masters() {
        let c = wide_catalog();
        let lc: Vec<Event> = ["p-one", "p-two", "w-4"]
            .iter()
            .map(|p| leetcode(p, day(1)))
            .collect();
        let one = derive_at(&c, &lc, day(2), 0, 0);
        assert!(one.unseen.is_empty());
        assert_ne!(one.stage, Stage::Mastered);

        // At the gate, a hidden clean try on a problem already solved on LeetCode is no check.
        let mut e = lc;
        e.extend(strong());
        e.extend(hidden("w-4", day(13)));
        let m = derive_at(&c, &e, day(14), 0, 1);
        assert_eq!(m.stage, Stage::Gate);
        assert_eq!(m.checked_with, None);
        assert_eq!(ids(&c, &m.unseen), ["p-three", "w-3", "w-5"]);
    }

    #[test]
    fn regression_unmasters() {
        let mut e = strong();
        e.extend(hidden("w-3", day(13)));
        assert_eq!(two(&e, day(14)).stage, Stage::Mastered);
        for d in [26, 27, 28] {
            for (i, p) in ["w-1", "w-2", "w-3"].iter().enumerate() {
                e.extend(gave_up(p, day(d) + SignedDuration::from_hours(i as i64)));
            }
        }
        assert_eq!(two(&e, day(29)).stage, Stage::Learning);
    }

    /// Mastered with w-3 on day 13, then give-ups on days 14 to 16 drop it to Learning.
    fn relapsed() -> Vec<Event> {
        let mut e = strong();
        e.extend(hidden("w-3", day(13)));
        for d in [14, 15, 16] {
            for (i, p) in ["w-1", "w-2", "w-3"].iter().enumerate() {
                e.extend(gave_up(p, day(d) + SignedDuration::from_hours(i as i64)));
            }
        }
        assert_eq!(two(&e, day(17)).stage, Stage::Learning);
        e
    }

    #[test]
    fn was_solid_remembers_a_relapse() {
        assert!(two(&relapsed(), day(17)).was_solid);
        let mut e = gave_up("w-1", day(1));
        e.extend(gave_up("w-2", day(2)));
        let m = two(&e, day(3));
        assert_eq!(m.stage, Stage::Learning);
        assert!(!m.was_solid);
        assert!(!two(&[], day(3)).was_solid);
        assert!(two(&clean("w-1", day(1)), day(2)).was_solid);
    }

    #[test]
    fn relapse_voids_the_check() {
        let mut e = relapsed();
        e.extend(reps(&["w-1", "w-2", "w-3"], &[17, 18, 21, 28]));
        let m = two(&e, day(29));
        assert!(matches!(m.stage, Stage::Solid | Stage::Gate), "{m:?}");
        assert_eq!((m.checked_with, m.mastered_at), (None, None));
    }

    #[test]
    fn fresh_check_after_relapse_masters() {
        let mut e = relapsed();
        // Daily clean reps for four weeks outweigh the give-ups again.
        let days: Vec<i64> = (17..=42).collect();
        e.extend(reps(&["w-1", "w-2", "w-3"], &days));
        assert_eq!(two(&e, on(43)).stage, Stage::Gate);
        e.extend(hidden("w-4", on(43)));
        let m = two(&e, on(44));
        assert_eq!(m.stage, Stage::Mastered);
        assert_eq!(m.checked_with.as_deref(), Some("w-4"));
    }

    #[test]
    fn failed_checks_reset_off_the_gate() {
        let hinted = |p: &str, d: i8| {
            solve(
                p,
                day(d),
                mode::PRACTICE,
                &[("topic_shown", "0")],
                &[kind::HINT_REVEALED],
            )
        };
        let mut e = strong();
        e.extend(hinted("w-3", 13));
        assert_eq!(two(&e, day(14)).failed_checks, 1);
        // Two give-ups take it off the gate; climbing back starts the count again.
        e.extend(gave_up("w-1", day(14)));
        e.extend(gave_up("w-2", day(14) + SignedDuration::from_hours(1)));
        assert_ne!(two(&e, day(15)).stage, Stage::Gate);
        e.extend(reps(&["w-1", "w-2", "w-3"], &[15, 16, 19, 26]));
        assert_eq!(two(&e, day(27)).stage, Stage::Gate);
        e.extend(hinted("w-4", 27));
        let m = two(&e, day(28));
        assert_eq!((m.stage, m.failed_checks), (Stage::Gate, 1));
    }

    #[test]
    fn out_of_unseen_at_gate_masters() {
        let c = wide_catalog();
        let e = reps(&["p-one", "p-two"], &[1, 2, 5, 12]);
        let m = derive_at(&c, &e, day(13), 0, 0);
        assert!(m.unseen.is_empty());
        assert_eq!(m.stage, Stage::Mastered);
        assert_eq!(m.checked_with, None);
    }

    #[test]
    fn topic_hidden_reads_the_opened_event() {
        let open = |m: &str, d: &[(&str, &str)]| ev(day(1), kind::OPENED, "w-1", "a", m, d);
        assert!(topic_hidden(&open(mode::PRACTICE, &[("topic_shown", "0")])));
        assert!(!topic_hidden(&open(
            mode::PRACTICE,
            &[("topic_shown", "1")]
        )));
        assert!(!topic_hidden(&open(mode::PRACTICE, &[])));
        assert!(topic_hidden(&open(mode::INTERVIEW, &[])));
    }
}
