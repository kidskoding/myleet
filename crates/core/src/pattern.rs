//! Pattern drills: a short run of problems from one technique the learner keeps missing,
//! picked one at a time from how the last one went, until the pattern sticks.
//!
//! A drill starts and stops with a `pattern_drill` event, so it travels with the account
//! like every other line. Everything else is read back from the attempts that finished
//! after the start: any finished attempt on the technique counts, whether it was opened
//! from the drill, from Today or from a review.
//!
//! Picking: difficulty starts at easy, goes up one step after a clean pass and down one
//! after a miss. At a difficulty, problems missed before come first (the newest miss
//! first), then problems not started yet (leaning toward the case the learner keeps
//! failing), then problems passed before (the longest ago first). A problem passed clean
//! in this drill is not offered again, and one missed a moment ago waits a turn.

use std::collections::{HashMap, HashSet};

use jiff::{SignedDuration, Timestamp};

use crate::catalog::{Catalog, Difficulty, Problem};
use crate::mistakes::{self, HabitStat};
use crate::progress::{Event, kind, mode};
use crate::schedule::{self, Attempt, Outcome, State, Status};
use crate::skills;

/// Data on a `pattern_drill` event: `technique` is `module_id/technique_id`, `action` is
/// `start` or `stop`.
pub const TECHNIQUE: &str = "technique";
pub const ACTION: &str = "action";
pub const START: &str = "start";
pub const STOP: &str = "stop";

/// Clean passes in a row, on different problems, that end a drill.
pub const STICK: usize = 3;
/// Misses in a row after which the technique's note comes before the next problem.
const NOTE_AFTER: usize = 2;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Step {
    /// Index into `Catalog::problems`.
    pub problem: usize,
    pub end: Timestamp,
    pub passed: bool,
    pub clean: bool,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Next {
    /// Index into `Catalog::problems`.
    pub problem: usize,
    /// `practice` for a problem not started or due for review, so it counts as one;
    /// `drill` otherwise, so it leaves the review schedule alone.
    pub mode: &'static str,
    /// Why this problem now, in plain words.
    pub reason: String,
    /// Re-read the technique's note first: the last attempts missed in a row.
    pub note: Option<String>,
}

#[derive(Debug, Clone, PartialEq)]
pub struct Drill {
    pub module: usize,
    pub technique: usize,
    pub started: Timestamp,
    pub steps: Vec<Step>,
    /// Different problems passed clean in a row at the end of `steps`.
    pub streak: usize,
    /// Clean passes in a row that end this drill: `STICK`, or fewer for a short technique.
    pub need: usize,
    /// When the streak reached `need`.
    pub stuck: Option<Timestamp>,
    /// The problem to do next; `None` once it stuck.
    pub next: Option<Next>,
}

/// `module_id/technique_id` for the event's data.
pub fn key(c: &Catalog, module: usize, technique: usize) -> Option<String> {
    let m = c.modules.get(module).filter(|m| !m.bank)?;
    Some(format!("{}/{}", m.id, m.techniques.get(technique)?.id))
}

fn resolve(c: &Catalog, key: &str) -> Option<(usize, usize)> {
    let (m, t) = key.split_once('/')?;
    let mi = c.modules.iter().position(|x| x.id == m && !x.bank)?;
    let ti = c.modules[mi].techniques.iter().position(|x| x.id == t)?;
    Some((mi, ti))
}

/// The drill the learner is in, or finished last, from the latest `pattern_drill` line.
pub fn current(
    c: &Catalog,
    events: &[Event],
    states: &HashMap<String, State>,
    now: Timestamp,
) -> Option<Drill> {
    let start = events
        .iter()
        .rev()
        .find(|e| e.kind == kind::PATTERN_DRILL)?;
    if start.data.get(ACTION).map(String::as_str) != Some(START) {
        return None;
    }
    let (module, technique) = resolve(c, start.data.get(TECHNIQUE)?)?;
    let problems = &c.modules[module].techniques[technique].problems;
    if problems.is_empty() {
        return None;
    }
    let target = |id: &str| c.problem(id).map_or(SignedDuration::ZERO, target_of);
    let attempts = schedule::attempts(events, target);
    let in_tech = |a: &&Attempt| {
        c.problem(&a.problem)
            .is_some_and(|p| p.module == module && p.technique == technique)
    };
    let mut steps: Vec<Step> = attempts
        .iter()
        .filter(in_tech)
        .filter(|a| a.outcome != Outcome::None)
        .filter_map(|a| {
            let end = a.end?;
            (end >= start.time).then(|| Step {
                problem: c.problem(&a.problem).expect("in technique").order,
                end,
                passed: a.outcome == Outcome::Pass,
                clean: a.clean,
            })
        })
        .collect();
    steps.sort_by_key(|s| s.end);

    let need = STICK.min(problems.len());
    let (mut streak, mut stuck) = (0, None);
    let mut run: HashSet<usize> = HashSet::new();
    for s in &steps {
        if s.clean {
            run.insert(s.problem);
        } else {
            run.clear();
        }
        streak = run.len();
        if streak >= need {
            stuck = Some(s.end);
            break;
        }
    }
    if let Some(at) = stuck {
        steps.retain(|s| s.end <= at);
    }
    let mut d = Drill {
        module,
        technique,
        started: start.time,
        steps,
        streak,
        need,
        stuck,
        next: None,
    };
    if d.stuck.is_none() {
        let mut finished: Vec<&Attempt> = attempts
            .iter()
            .filter(in_tech)
            .filter(|a| a.end.is_some() && a.outcome != Outcome::None)
            .collect();
        finished.sort_by_key(|a| a.end);
        let steer = mistakes::profile(events, now).steer().cloned();
        d.next = pick(c, &d, &finished, states, now, steer.as_ref());
    }
    Some(d)
}

fn target_of(p: &Problem) -> SignedDuration {
    SignedDuration::try_from(p.time_target).unwrap_or(SignedDuration::ZERO)
}

fn rank(d: Difficulty) -> i32 {
    match d {
        Difficulty::Easy => 0,
        Difficulty::Medium => 1,
        Difficulty::Hard => 2,
    }
}

/// Where the ramp stands: easy at the start, up after a clean pass, down after a miss.
fn level(c: &Catalog, steps: &[Step]) -> i32 {
    steps.iter().fold(0, |lvl, s| {
        let at = rank(c.problems()[s.problem].difficulty);
        if s.clean {
            (at.max(lvl) + 1).min(2)
        } else {
            (at.min(lvl) - 1).max(0)
        }
    })
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord)]
enum Group {
    /// Missed or passed with help the last time.
    Missed,
    /// Never started.
    Fresh,
    /// Passed clean the last time.
    Passed,
}

fn pick(
    c: &Catalog,
    d: &Drill,
    finished: &[&Attempt],
    states: &HashMap<String, State>,
    now: Timestamp,
    steer: Option<&HabitStat>,
) -> Option<Next> {
    let t = &c.modules[d.module].techniques[d.technique];
    let last = d.steps.last();
    let cleaned: HashSet<usize> = d
        .steps
        .iter()
        .filter(|s| s.clean)
        .map(|s| s.problem)
        .collect();
    let latest: HashMap<&str, &Attempt> = finished.iter().fold(HashMap::new(), |mut m, a| {
        m.insert(a.problem.as_str(), *a);
        m
    });
    let state = |p: &Problem| states.get(&p.id).filter(|s| s.status != Status::Unseen);

    let mut pool: Vec<usize> = t
        .problems
        .iter()
        .copied()
        .filter(|i| !cleaned.contains(i))
        .collect();
    if pool.is_empty() {
        // A short technique runs out: the clean pass longest ago comes back.
        let mut by_age: Vec<&Step> = d.steps.iter().filter(|s| s.clean).collect();
        by_age.sort_by_key(|s| s.end);
        let skip = last.map(|s| s.problem);
        pool = by_age
            .iter()
            .map(|s| s.problem)
            .filter(|&i| Some(i) != skip)
            .take(1)
            .collect();
    }
    if let Some(l) = last.filter(|l| !l.clean)
        && pool.len() > 1
    {
        pool.retain(|&i| i != l.problem);
    }
    if pool.is_empty() {
        return None;
    }

    let group = |p: &Problem| match latest.get(p.id.as_str()) {
        Some(a) if !a.clean => Group::Missed,
        Some(_) => Group::Passed,
        None if state(p).is_none() => Group::Fresh,
        None => Group::Passed,
    };
    let lvl = level(c, &d.steps);
    // The hardest difficulty at or under the ramp, else the easiest one left.
    let at = pool
        .iter()
        .map(|&i| rank(c.problems()[i].difficulty))
        .filter(|&r| r <= lvl)
        .max()
        .or_else(|| pool.iter().map(|&i| rank(c.problems()[i].difficulty)).min())?;
    let mut here: Vec<&Problem> = pool
        .iter()
        .map(|&i| &c.problems()[i])
        .filter(|p| rank(p.difficulty) == at)
        .collect();
    let miss_time = |p: &Problem| latest.get(p.id.as_str()).and_then(|a| a.end);
    let last_done = |p: &Problem| state(p).and_then(|s| s.last_finished);
    here.sort_by(|a, b| {
        group(a).cmp(&group(b)).then_with(|| match group(a) {
            Group::Missed => miss_time(b).cmp(&miss_time(a)),
            Group::Fresh => a.order.cmp(&b.order),
            Group::Passed => last_done(a).cmp(&last_done(b)),
        })
    });
    if let Some(h) = steer {
        let fresh = here.iter().position(|p| group(p) == Group::Fresh);
        if let Some(from) = fresh {
            let mut tail: Vec<&Problem> = here.split_off(from);
            let n = tail.iter().take_while(|p| group(p) == Group::Fresh).count();
            let mut fresh_part: Vec<&Problem> = tail.drain(..n).collect();
            skills::lean_toward(&mut fresh_part, |p| *p, h);
            here.extend(fresh_part);
            here.extend(tail);
        }
    }
    let p = *here.first()?;

    let due = state(p).and_then(|s| s.due).is_some_and(|due| due <= now);
    let mode = if state(p).is_none() || due {
        mode::PRACTICE
    } else {
        mode::DRILL
    };
    let misses = d.steps.iter().rev().take_while(|s| !s.clean).count();
    let note = (misses >= NOTE_AFTER)
        .then_some(t.note.as_ref())
        .flatten()
        .map(|n| n.to_string_lossy().replace('\\', "/"));
    Some(Next {
        problem: p.order,
        mode,
        reason: reason(c, d, p, group(p), steer),
        note,
    })
}

fn reason(c: &Catalog, d: &Drill, p: &Problem, g: Group, steer: Option<&HabitStat>) -> String {
    let what = match g {
        Group::Missed => {
            "Your last try at this one wasn't clean, so here's another shot at it".to_string()
        }
        Group::Fresh => "You haven't tried this one yet".to_string(),
        Group::Passed => "You passed this one before, so it checks that the idea stuck".to_string(),
    };
    let last = d.steps.last();
    if last.is_some_and(|l| l.problem == p.order && !l.clean) {
        return format!(
            "Let's take another try at {}, since the last one wasn't clean",
            p.title
        );
    }
    let after = last.map(|l| {
        let prev = &c.problems()[l.problem];
        let slip = if l.passed {
            format!("your pass on {} wasn't clean", prev.title)
        } else {
            format!("you missed {}", prev.title)
        };
        match (l.clean, rank(p.difficulty).cmp(&rank(prev.difficulty))) {
            (true, std::cmp::Ordering::Greater) => {
                format!(
                    "This one is a step up after your clean pass on {}",
                    prev.title
                )
            }
            (true, _) => format!("Your clean pass on {} adds to the streak", prev.title),
            (false, std::cmp::Ordering::Less) => {
                format!("This one is a step easier because {slip}, so you can rebuild from there")
            }
            (false, _) => format!(
                "The streak starts over because {slip}, and it builds back one clean pass at a time"
            ),
        }
    });
    let base = match after {
        Some(a) => format!("{a}. {what}"),
        None => what,
    };
    match steer.filter(|h| g == Group::Fresh && p.checks.contains(&h.habit)) {
        Some(h) => format!("{base}, and {}", h.because()),
        None => base,
    }
}

#[cfg(test)]
mod tests {
    use std::collections::BTreeMap;
    use std::path::PathBuf;

    use super::*;
    use crate::testutil::{GOOD_JSON, chicago};

    /// The fixture's technique "one" with six problems: two easy, two medium, two hard.
    fn catalog() -> Catalog {
        let mut v: serde_json::Value = serde_json::from_str(GOOD_JSON).unwrap();
        let base = v["problems"][0].clone();
        let probs = v["problems"].as_array_mut().unwrap();
        let start = probs.len();
        for (i, (id, diff)) in [
            ("e-two", "easy"),
            ("m-two", "medium"),
            ("h-one", "hard"),
            ("h-two", "hard"),
        ]
        .into_iter()
        .enumerate()
        {
            let mut p = base.clone();
            p["id"] = id.into();
            p["title"] = id.to_uppercase().into();
            p["difficulty"] = diff.into();
            p["number"] = (10 + i).into();
            p["checks"] = serde_json::json!([]);
            probs.push(p);
        }
        for p in probs.iter_mut() {
            if p["id"] == "p-one" {
                p["checks"] = serde_json::json!([]);
            }
            if p["id"] == "e-two" {
                p["checks"] = serde_json::json!(["empty"]);
            }
        }
        let tech = &mut v["modules"][0]["techniques"][0]["problems"];
        for i in start..start + 4 {
            tech.as_array_mut().unwrap().push(i.into());
        }
        Catalog::from_json(&v.to_string(), PathBuf::new()).unwrap()
    }

    fn at(day: i8, hour: i8, min: i8) -> Timestamp {
        jiff::civil::date(2026, 12, day)
            .at(hour, min, 0, 0)
            .to_zoned(chicago())
            .unwrap()
            .timestamp()
    }

    fn ev(t: Timestamp, k: &str, p: &str, id: &str, data: &[(&str, &str)]) -> Event {
        Event {
            time: t,
            kind: k.into(),
            problem: p.into(),
            attempt: id.into(),
            mode: mode::PRACTICE.into(),
            data: data
                .iter()
                .map(|(a, b)| (a.to_string(), b.to_string()))
                .collect::<BTreeMap<_, _>>(),
        }
    }

    fn start(t: Timestamp, key: &str) -> Event {
        let mut e = ev(
            t,
            kind::PATTERN_DRILL,
            "",
            "",
            &[(TECHNIQUE, key), (ACTION, START)],
        );
        e.mode = mode::DRILL.into();
        e
    }

    /// A clean pass in 5 minutes, or a run that failed and gave up.
    fn done(p: &str, id: &str, t: Timestamp, clean: bool) -> Vec<Event> {
        let mut out = vec![ev(t, kind::OPENED, p, id, &[])];
        if clean {
            out.push(ev(
                t + SignedDuration::from_mins(5),
                kind::PASSED,
                p,
                id,
                &[("elapsed_ms", "300000")],
            ));
        } else {
            out.push(ev(
                t + SignedDuration::from_mins(3),
                kind::TEST_RUN,
                p,
                id,
                &[("passed", "2"), ("total", "8")],
            ));
            out.push(ev(
                t + SignedDuration::from_mins(5),
                kind::GAVE_UP,
                p,
                id,
                &[],
            ));
        }
        out
    }

    fn drill(c: &Catalog, events: &[Event], now: Timestamp) -> Option<Drill> {
        let target = |id: &str| c.problem(id).map_or(SignedDuration::ZERO, target_of);
        let states = schedule::compute(events, target, |_| None, &chicago());
        current(c, events, &states, now)
    }

    fn next_id(c: &Catalog, d: &Drill) -> String {
        c.problems()[d.next.as_ref().unwrap().problem].id.clone()
    }

    #[test]
    fn no_drill_without_a_start_or_after_a_stop() {
        let c = catalog();
        assert!(drill(&c, &[], at(1, 12, 0)).is_none());
        let mut stop = start(at(1, 11, 0), "alpha/one");
        stop.data.insert(ACTION.into(), STOP.into());
        let events = [start(at(1, 10, 0), "alpha/one"), stop];
        assert!(drill(&c, &events, at(1, 12, 0)).is_none());
        assert!(drill(&c, &[start(at(1, 10, 0), "alpha/nope")], at(1, 12, 0)).is_none());
        assert!(drill(&c, &[start(at(1, 10, 0), "bank/design")], at(1, 12, 0)).is_none());
    }

    #[test]
    fn starts_easy_with_the_problem_missed_before() {
        let c = catalog();
        let mut events = done("e-two", "a0", at(1, 9, 0), false);
        events.push(start(at(1, 10, 0), "alpha/one"));
        let d = drill(&c, &events, at(1, 11, 0)).unwrap();
        assert_eq!((d.streak, d.need, d.stuck), (0, 3, None));
        assert_eq!(next_id(&c, &d), "e-two");
        let n = d.next.unwrap();
        assert_eq!(n.mode, mode::DRILL);
        assert_eq!(
            n.reason,
            "Your last try at this one wasn't clean, so here's another shot at it"
        );
    }

    #[test]
    fn ramps_up_after_clean_and_down_after_a_miss() {
        let c = catalog();
        let mut events = vec![start(at(1, 10, 0), "alpha/one")];
        let d = drill(&c, &events, at(1, 10, 1)).unwrap();
        assert_eq!(next_id(&c, &d), "p-one");
        assert_eq!(d.next.as_ref().unwrap().mode, mode::PRACTICE);

        events.extend(done("p-one", "a1", at(1, 10, 5), true));
        let d = drill(&c, &events, at(1, 10, 20)).unwrap();
        assert_eq!(d.streak, 1);
        assert_eq!(next_id(&c, &d), "p-two");
        assert_eq!(
            d.next.as_ref().unwrap().reason,
            "This one is a step up after your clean pass on P One. You haven't tried this one yet"
        );

        events.extend(done("p-two", "a2", at(1, 10, 30), false));
        let d = drill(&c, &events, at(1, 10, 40)).unwrap();
        assert_eq!(d.streak, 0);
        assert_eq!(next_id(&c, &d), "e-two");
        assert_eq!(
            d.next.as_ref().unwrap().reason,
            "This one is a step easier because you missed P Two, so you can rebuild from there. You haven't tried this one yet"
        );
        assert_eq!(d.next.as_ref().unwrap().note, None);
    }

    #[test]
    fn two_misses_in_a_row_bring_the_note_first() {
        let c = catalog();
        let mut events = vec![start(at(1, 10, 0), "alpha/one")];
        events.extend(done("p-one", "a1", at(1, 10, 5), false));
        events.extend(done("e-two", "a2", at(1, 10, 20), false));
        let d = drill(&c, &events, at(1, 10, 40)).unwrap();
        let n = d.next.unwrap();
        assert_eq!(n.note.as_deref(), Some("curriculum/01_alpha/notes/01_a.md"));
        // The miss a moment ago waits a turn; the one before it comes back.
        assert_eq!(c.problems()[n.problem].id, "p-one");
    }

    #[test]
    fn three_clean_in_a_row_sticks() {
        let c = catalog();
        let mut events = vec![start(at(1, 10, 0), "alpha/one")];
        events.extend(done("p-one", "a1", at(1, 10, 5), true));
        events.extend(done("p-two", "a2", at(1, 10, 20), false));
        events.extend(done("e-two", "a3", at(1, 10, 40), true));
        events.extend(done("p-two", "a4", at(1, 11, 0), true));
        let d = drill(&c, &events, at(1, 11, 30)).unwrap();
        assert_eq!((d.streak, d.stuck), (2, None));
        events.extend(done("h-one", "a5", at(1, 11, 40), true));
        let d = drill(&c, &events, at(1, 12, 0)).unwrap();
        assert_eq!(d.streak, 3);
        assert_eq!(d.stuck, Some(at(1, 11, 45)));
        assert!(d.next.is_none());
        // Attempts after it stuck don't reopen it.
        events.extend(done("h-two", "a6", at(1, 12, 10), false));
        assert_eq!(
            drill(&c, &events, at(1, 12, 30)).unwrap().stuck,
            Some(at(1, 11, 45))
        );
    }

    #[test]
    fn the_same_problem_twice_counts_once() {
        let c = catalog();
        let mut events = vec![start(at(1, 10, 0), "alpha/one")];
        events.extend(done("p-one", "a1", at(1, 10, 5), true));
        events.extend(done("p-one", "a2", at(1, 10, 20), true));
        events.extend(done("p-one", "a3", at(1, 10, 40), true));
        let d = drill(&c, &events, at(1, 11, 0)).unwrap();
        assert_eq!((d.streak, d.stuck), (1, None));
        assert_ne!(next_id(&c, &d), "p-one");
    }

    #[test]
    fn attempts_before_the_start_do_not_count() {
        let c = catalog();
        let mut events = done("p-one", "a1", at(1, 9, 0), true);
        events.push(start(at(1, 10, 0), "alpha/one"));
        let d = drill(&c, &events, at(1, 11, 0)).unwrap();
        assert_eq!((d.streak, d.steps.len()), (0, 0));
        assert_eq!(next_id(&c, &d), "e-two");
    }

    #[test]
    fn a_short_technique_needs_fewer() {
        let c = catalog();
        let mut events = vec![start(at(1, 10, 0), "alpha/two")];
        let d = drill(&c, &events, at(1, 10, 1)).unwrap();
        assert_eq!((d.need, next_id(&c, &d).as_str()), (1, "p-three"));
        events.extend(done("p-three", "a1", at(1, 10, 5), true));
        assert!(drill(&c, &events, at(1, 11, 0)).unwrap().stuck.is_some());
    }

    #[test]
    fn the_only_problem_left_comes_back_as_another_try() {
        let c = catalog();
        let mut events = vec![start(at(1, 10, 0), "alpha/two")];
        events.extend(done("p-three", "a1", at(1, 10, 5), false));
        let d = drill(&c, &events, at(1, 10, 20)).unwrap();
        let n = d.next.unwrap();
        assert_eq!(c.problems()[n.problem].id, "p-three");
        assert_eq!(
            n.reason,
            "Let's take another try at P Three, since the last one wasn't clean"
        );
    }

    #[test]
    fn a_seen_problem_due_for_review_counts_as_the_review() {
        let c = catalog();
        let mut events = done("e-two", "a0", at(1, 9, 0), false);
        events.push(start(at(3, 10, 0), "alpha/one"));
        let d = drill(&c, &events, at(3, 11, 0)).unwrap();
        assert_eq!(next_id(&c, &d), "e-two");
        assert_eq!(d.next.unwrap().mode, mode::PRACTICE);
    }

    #[test]
    fn new_problems_lean_toward_the_case_you_keep_missing() {
        let c = catalog();
        let failed = |p: &str, id: &str, t: Timestamp| {
            let mut e = ev(t, kind::TESTS_FAILED, p, id, &[("via", "run")]);
            e.data
                .insert(mistakes::TESTS.into(), format!("test_{p}_empty:wrong"));
            e
        };
        let events = vec![
            failed("two-sum", "x1", at(1, 8, 0)),
            failed("p-three", "x2", at(1, 8, 30)),
            start(at(1, 10, 0), "alpha/one"),
        ];
        let d = drill(&c, &events, at(1, 10, 1)).unwrap();
        assert_eq!(next_id(&c, &d), "e-two");
        let why = d.next.unwrap().reason;
        assert!(
            why.starts_with("You haven't tried this one yet, and "),
            "{why}"
        );
    }
}
