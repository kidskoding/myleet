use std::collections::{HashMap, VecDeque};

use jiff::civil::Date;
use jiff::tz::TimeZone;
use jiff::{SignedDuration, Timestamp, ToSpan};

use crate::mistakes::SLOW;
use crate::progress::{Event, kind, mode};

pub const RUNGS: [i64; 5] = [1, 3, 7, 14, 30];

/// Reviews per topic that `Recall` keeps; older ones stop counting.
const TOPIC_WINDOW: usize = 10;
/// Reviews across every topic that `Recall` keeps, for topics with too little history.
const ALL_WINDOW: usize = 20;
/// A topic needs this many reviews before its own rate sets the gaps.
const TOPIC_MIN: usize = 4;
/// With fewer reviews than this in total, every gap stays at its base length.
const ALL_MIN: usize = 6;

/// How well the learner keeps each topic between reviews, from their own reviews: the
/// last few finishes of problems they had already finished on an earlier day.
#[derive(Debug, Clone, Default)]
pub struct Recall {
    by_topic: HashMap<usize, VecDeque<bool>>,
    all: VecDeque<bool>,
}

fn push(q: &mut VecDeque<bool>, clean: bool, cap: usize) {
    q.push_back(clean);
    if q.len() > cap {
        q.pop_front();
    }
}

fn rate(q: &VecDeque<bool>) -> f64 {
    q.iter().filter(|c| **c).count() as f64 / q.len() as f64
}

/// The gap multiplier for a share of clean reviews: topics the learner keeps wait
/// longer, topics they forget come back sooner.
fn scale_for(rate: f64) -> f64 {
    if rate >= 0.9 {
        1.5
    } else if rate >= 0.7 {
        1.0
    } else if rate >= 0.5 {
        0.75
    } else {
        0.5
    }
}

impl Recall {
    /// Records one review: `clean` is a pass with no hints, peeks or restarts, inside the target.
    pub fn record(&mut self, topic: Option<usize>, clean: bool) {
        if let Some(t) = topic {
            push(self.by_topic.entry(t).or_default(), clean, TOPIC_WINDOW);
        }
        push(&mut self.all, clean, ALL_WINDOW);
    }

    /// Reviews counted for a topic so far (at most the window).
    pub fn reviews(&self, topic: Option<usize>) -> usize {
        topic
            .and_then(|t| self.by_topic.get(&t))
            .map_or(0, VecDeque::len)
    }

    /// Multiplies the base gaps for problems in `topic`: the topic's own rate once it
    /// has enough reviews, otherwise the rate across every topic, otherwise 1.
    pub fn scale(&self, topic: Option<usize>) -> f64 {
        match topic.and_then(|t| self.by_topic.get(&t)) {
            Some(q) if q.len() >= TOPIC_MIN => scale_for(rate(q)),
            _ if self.all.len() >= ALL_MIN => scale_for(rate(&self.all)),
            _ => 1.0,
        }
    }
}

/// Days until the next review on `rung`, stretched or shrunk by `scale`. The first rung
/// is always one day, so a new or missed problem still comes back tomorrow.
pub fn interval_days(rung: i32, scale: f64) -> i64 {
    let base = RUNGS[rung.clamp(0, RUNGS.len() as i32 - 1) as usize];
    if rung <= 0 {
        return base;
    }
    ((base as f64 * scale).round() as i64).max(1)
}

/// How well a problem has stuck, by ladder rung, for review copy that talks mastery rather than intervals.
/// `days_since` is the days since it was last solved, so a first-rung problem from weeks ago isn't "just learned".
pub fn mastery_stage(rung: i32, days_since: i64) -> &'static str {
    match rung {
        i32::MIN..=0 if days_since <= 2 => "just learned",
        i32::MIN..=0 => "not stuck yet",
        1 => "still settling in",
        2 => "getting solid",
        3 => "mastered",
        _ => "locked in",
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub enum Status {
    Unseen,
    Learning,
    Reviewing,
    Mastered,
}

impl Status {
    pub fn as_str(self) -> &'static str {
        match self {
            Status::Unseen => "unseen",
            Status::Learning => "learning",
            Status::Reviewing => "reviewing",
            Status::Mastered => "mastered",
        }
    }
}

#[derive(Debug, Clone, PartialEq)]
pub struct State {
    pub status: Status,
    /// Index into `RUNGS`; -1 means never finished.
    pub rung: i32,
    pub last_finished: Option<Timestamp>,
    pub first_finished: Option<Timestamp>,
    pub due: Option<Timestamp>,
    pub attempts: u32,
    pub clean_passes: u32,
    pub fails: u32,
    pub hint_attempts: u32,
    pub best_elapsed: SignedDuration,
    /// The multiplier `Recall` gave the gap to `due` (1 when it was the base gap).
    pub scale: f64,
}

impl Default for State {
    fn default() -> Self {
        State {
            status: Status::Unseen,
            rung: -1,
            last_finished: None,
            first_finished: None,
            due: None,
            attempts: 0,
            clean_passes: 0,
            fails: 0,
            hint_attempts: 0,
            best_elapsed: SignedDuration::ZERO,
            scale: 1.0,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Outcome {
    None,
    Pass,
    Fail,
}

#[derive(Debug, Clone)]
pub struct Attempt {
    pub id: String,
    pub problem: String,
    pub start: Timestamp,
    pub end: Option<Timestamp>,
    pub outcome: Outcome,
    pub clean: bool,
    pub elapsed: SignedDuration,
    pub hints: u32,
    pub peeks: u32,
    pub restarts: u32,
    /// Passed, but the speed check found the time growing faster than the problem expects.
    pub slow: bool,
    pub mode: String,
}

#[derive(Default)]
struct Extra {
    runs: u32,
    passed_at: Option<Timestamp>,
    end_at: Option<Timestamp>,
    gave_up: bool,
    left: bool,
    elapsed: Option<SignedDuration>,
    slow: bool,
}

fn ms(data: &std::collections::BTreeMap<String, String>, key: &str) -> SignedDuration {
    data.get(key)
        .and_then(|v| v.parse().ok())
        .map_or(SignedDuration::ZERO, SignedDuration::from_millis)
}

pub fn attempts(events: &[Event], target: impl Fn(&str) -> SignedDuration) -> Vec<Attempt> {
    let mut index: HashMap<&str, usize> = HashMap::new();
    let mut out: Vec<Attempt> = Vec::new();
    let mut extras: Vec<Extra> = Vec::new();
    for e in events {
        // Diagnostic and checkpoint attempts do not move the review ladder.
        if e.mode == mode::PLACEMENT
            || e.mode == mode::CHECKPOINT
            || e.kind == kind::PLACEMENT_DONE
            || e.kind == kind::CHECKPOINT_DONE
            || e.kind == kind::MOCK_DONE
            || e.kind == kind::PATTERN_DRILL
            || e.kind == kind::FOLLOW_UP
            || e.kind == kind::PATTERN_CHECK
            || e.mode == mode::LEETCODE
        {
            continue;
        }
        let i = *index.entry(e.attempt.as_str()).or_insert_with(|| {
            out.push(Attempt {
                id: e.attempt.clone(),
                problem: e.problem.clone(),
                start: e.time,
                end: None,
                outcome: Outcome::None,
                clean: false,
                elapsed: SignedDuration::ZERO,
                hints: 0,
                peeks: 0,
                restarts: 0,
                slow: false,
                mode: e.mode.clone(),
            });
            extras.push(Extra::default());
            out.len() - 1
        });
        let (a, x) = (&mut out[i], &mut extras[i]);
        let passed = x.passed_at.is_some();
        match e.kind.as_str() {
            kind::TEST_RUN => x.runs += 1,
            // Looking at hints, the solution or the clock after passing does not undo the pass.
            kind::HINT_REVEALED if !passed => a.hints += 1,
            kind::SOLUTION_PEEKED if !passed => a.peeks += 1,
            kind::TIMER_RESTARTED if !passed => a.restarts += 1,
            kind::PASSED if !passed => {
                x.passed_at = Some(e.time);
                if e.data.contains_key("elapsed_ms") {
                    x.elapsed = Some(ms(&e.data, "elapsed_ms"));
                }
                x.slow = e.data.contains_key(SLOW);
            }
            kind::GAVE_UP if !x.gave_up => {
                x.gave_up = true;
                x.end_at = Some(e.time);
            }
            kind::LEFT if !x.left => {
                x.left = true;
                x.end_at.get_or_insert(e.time);
            }
            _ => {}
        }
    }
    for (a, x) in out.iter_mut().zip(&extras) {
        if let Some(passed_at) = x.passed_at {
            a.outcome = Outcome::Pass;
            a.end = Some(passed_at);
            a.elapsed = x
                .elapsed
                .unwrap_or_else(|| passed_at.duration_since(a.start));
            a.slow = x.slow;
            a.clean = a.hints == 0
                && a.peeks == 0
                && a.restarts == 0
                && !a.slow
                && a.elapsed < target(&a.problem);
        } else if x.gave_up || (x.left && x.runs > 0) {
            a.outcome = Outcome::Fail;
            a.end = x.end_at;
        }
    }
    out
}

pub fn local_day(t: Timestamp, tz: &TimeZone) -> Date {
    t.to_zoned(tz.clone()).date()
}

/// Local midnight `days` calendar days after `t`'s local day; DST-safe, unlike adding hours.
fn midnight_after(t: Timestamp, days: i64, tz: &TimeZone) -> Timestamp {
    let day = local_day(t, tz)
        .checked_add(days.days())
        .expect("due date in range");
    day.to_zoned(tz.clone())
        .expect("local midnight")
        .timestamp()
}

/// Maps a ladder rung to its status; -1 means never finished.
pub fn status_for(rung: i32) -> Status {
    match rung {
        r if r < 0 => Status::Unseen,
        0 | 1 => Status::Learning,
        2 => Status::Reviewing,
        _ => Status::Mastered,
    }
}

/// Replays every finished attempt into review states. `topic` names the module a
/// problem belongs to, so gaps follow how well the learner keeps that topic.
pub fn compute(
    events: &[Event],
    target: impl Fn(&str) -> SignedDuration,
    topic: impl Fn(&str) -> Option<usize>,
    tz: &TimeZone,
) -> HashMap<String, State> {
    compute_with_recall(events, target, topic, tz).0
}

/// `compute`, plus the `Recall` built from the same replay, for projecting later gaps.
pub fn compute_with_recall(
    events: &[Event],
    target: impl Fn(&str) -> SignedDuration,
    topic: impl Fn(&str) -> Option<usize>,
    tz: &TimeZone,
) -> (HashMap<String, State>, Recall) {
    let all = attempts(events, target);
    let mut states: HashMap<String, State> = HashMap::new();
    for a in &all {
        states.entry(a.problem.clone()).or_default();
    }
    let imported = crate::leetcode::solved_attempts(events);
    let mut finished: Vec<&Attempt> = all.iter().filter(|a| a.outcome != Outcome::None).collect();
    finished.extend(imported.iter());
    finished.sort_by_key(|a| a.end);
    let mut recall = Recall::default();
    let answers = crate::followup::results(events);
    let mut answers = answers.iter().peekable();
    let mut pending: HashMap<String, Pending> = HashMap::new();
    for a in finished {
        while let Some(r) = answers.next_if(|r| a.end.is_some_and(|end| r.time < end)) {
            follow_up(&mut states, &mut pending, r, tz);
        }
        let st = states.remove(&a.problem).unwrap_or_default();
        let t = topic(&a.problem);
        let check = pending.get(&a.problem).copied();
        let mut next = if a.mode == mode::LEETCODE {
            // Only a first touch: practice already on the ladder is never reset by an import.
            if st.rung < 0 {
                apply(st, a, tz, 1.0)
            } else {
                st
            }
        } else if a.mode == mode::DRILL {
            soft_touch(st, a)
        } else if check.is_some_and(|pd| pd.is_early_check(a, tz)) {
            // The review a missed follow-up brought forward checks the problem without
            // climbing, since it came before the gap the rung had earned.
            pending.remove(&a.problem);
            let rung = st.rung;
            let mut next = apply(st, a, tz, recall.scale(t));
            next.rung = rung;
            next.status = status_for(rung);
            next.due = Some(midnight_after(
                end_of(a),
                interval_days(rung, next.scale),
                tz,
            ));
            next
        } else {
            let review = is_review(&st, a, tz);
            if review {
                pending.remove(&a.problem);
            }
            let next = apply(st, a, tz, recall.scale(t));
            if review {
                recall.record(t, a.clean);
            }
            next
        };
        // A pass on the day of the miss reschedules from itself, so the early review is
        // put back until a later day's pass settles it.
        if let Some(pd) = pending.get_mut(&a.problem) {
            pd.plain_due = next.due;
            next.due = earlier(next.due, Some(pd.soon));
        }
        states.insert(a.problem.clone(), next);
    }
    for r in answers {
        follow_up(&mut states, &mut pending, r, tz);
    }
    (states, recall)
}

/// A missed follow-up waiting on the review it brought forward.
#[derive(Clone, Copy)]
struct Pending {
    missed: Timestamp,
    /// When that review is due.
    soon: Timestamp,
    /// When the problem would be due had the follow-up not been missed.
    plain_due: Option<Timestamp>,
}

impl Pending {
    /// A clean practice pass on a later day than the miss, before the gap the rung earned.
    fn is_early_check(&self, a: &Attempt, tz: &TimeZone) -> bool {
        let end = end_of(a);
        a.clean
            && local_day(end, tz) > local_day(self.missed, tz)
            && self.plain_due.is_some_and(|d| end < d)
    }
}

fn end_of(a: &Attempt) -> Timestamp {
    a.end.expect("finished attempts have an end")
}

fn earlier(a: Option<Timestamp>, b: Option<Timestamp>) -> Option<Timestamp> {
    match (a, b) {
        (Some(x), Some(y)) => Some(x.min(y)),
        (x, None) | (None, x) => x,
    }
}

/// A missed follow-up keeps the pass but brings the problem back within
/// `followup::GAP_DAYS`, so the question is asked again on that review. A right answer
/// to it afterwards puts the gap back; a skip changes nothing.
fn follow_up(
    states: &mut HashMap<String, State>,
    pending: &mut HashMap<String, Pending>,
    r: &crate::followup::Answered<'_>,
    tz: &TimeZone,
) {
    use crate::followup::Answer;
    let Some(st) = states.get_mut(r.problem).filter(|s| s.rung >= 0) else {
        return;
    };
    match r.answer {
        Answer::Missed => {
            let soon = midnight_after(r.time, crate::followup::GAP_DAYS, tz);
            let plain_due = pending.get(r.problem).map_or(st.due, |pd| pd.plain_due);
            pending.insert(
                r.problem.to_string(),
                Pending {
                    missed: r.time,
                    soon,
                    plain_due,
                },
            );
            st.due = earlier(st.due, Some(soon));
        }
        Answer::Right => {
            if let Some(pd) = pending.remove(r.problem) {
                st.due = pd.plain_due;
            }
        }
        Answer::Skipped => {}
    }
}

/// A finish of a problem the learner had already finished on an earlier day: the
/// moment that shows whether it stuck.
pub fn is_review(st: &State, a: &Attempt, tz: &TimeZone) -> bool {
    match (st.last_finished, a.end) {
        (Some(last), Some(end)) if st.rung >= 0 => local_day(end, tz) > local_day(last, tz),
        _ => false,
    }
}

fn record(st: &mut State, a: &Attempt) {
    st.last_finished = a.end;
    st.attempts += 1;
    if a.outcome == Outcome::Fail {
        st.fails += 1;
    }
    if a.hints > 0 {
        st.hint_attempts += 1;
    }
    if a.clean {
        st.clean_passes += 1;
    }
    if a.outcome == Outcome::Pass && (st.best_elapsed.is_zero() || a.elapsed < st.best_elapsed) {
        st.best_elapsed = a.elapsed;
    }
}

/// Records a keep-sharp drill without moving due or rung. Freshness and struggle stats
/// still update so Today can prefer cold or shaky work next time.
pub fn soft_touch(mut st: State, a: &Attempt) -> State {
    if st.rung < 0 {
        return st; // drills never introduce unseen problems
    }
    record(&mut st, a);
    st
}

/// First finish lands on 1d, a clean pass on a later day climbs one rung, a clean pass
/// on the same day changes nothing, anything else drops to 1d. `scale` stretches or
/// shrinks the gap to the next review (see `Recall::scale`).
pub fn apply(mut st: State, a: &Attempt, tz: &TimeZone, scale: f64) -> State {
    let end = a.end.expect("finished attempts have an end");
    let later_day = st
        .last_finished
        .is_none_or(|last| local_day(end, tz) > local_day(last, tz));
    if st.rung < 0 {
        st.rung = 0;
        st.first_finished = Some(end);
    } else if a.clean && later_day {
        st.rung = (st.rung + 1).min(RUNGS.len() as i32 - 1);
    } else if !a.clean {
        st.rung = 0;
    }
    record(&mut st, a);
    st.status = status_for(st.rung);
    st.scale = if st.rung > 0 { scale } else { 1.0 };
    st.due = Some(midnight_after(end, interval_days(st.rung, scale), tz));
    st
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::cell::Cell;
    use std::collections::BTreeMap;

    thread_local!(static N: Cell<u32> = const { Cell::new(0) });

    fn chicago() -> TimeZone {
        TimeZone::get("America/Chicago").unwrap()
    }

    #[test]
    fn first_rung_is_just_learned_only_while_recent() {
        assert_eq!(mastery_stage(0, 1), "just learned");
        assert_eq!(mastery_stage(0, 19), "not stuck yet");
        assert_eq!(mastery_stage(2, 19), "getting solid");
    }

    fn target(_: &str) -> SignedDuration {
        SignedDuration::from_mins(30)
    }

    fn at(day: i8, hh: i8, mm: i8) -> Timestamp {
        jiff::civil::date(2026, 10, day)
            .at(hh, mm, 0, 0)
            .to_zoned(chicago())
            .unwrap()
            .timestamp()
    }

    fn local_midnight(day: i8) -> Timestamp {
        at(day, 0, 0)
    }

    fn mins(m: i64) -> SignedDuration {
        SignedDuration::from_mins(m)
    }

    fn data(pairs: &[(&str, &str)]) -> BTreeMap<String, String> {
        pairs
            .iter()
            .map(|(k, v)| (k.to_string(), v.to_string()))
            .collect()
    }

    fn ev(t: Timestamp, k: &str, id: &str, m: &str, d: BTreeMap<String, String>) -> Event {
        Event {
            time: t,
            kind: k.into(),
            problem: "p".into(),
            attempt: id.into(),
            mode: m.into(),
            data: d,
        }
    }

    struct Step(&'static str, SignedDuration, BTreeMap<String, String>);

    fn attempt(start: Timestamp, steps: Vec<Step>) -> Vec<Event> {
        let id = N.with(|n| {
            n.set(n.get() + 1);
            format!("att{}", n.get())
        });
        let mut evs = vec![ev(
            start,
            kind::OPENED,
            &id,
            mode::PRACTICE,
            BTreeMap::new(),
        )];
        for Step(k, off, d) in steps {
            evs.push(ev(start + off, k, &id, mode::PRACTICE, d));
        }
        evs
    }

    fn run(off: SignedDuration) -> Step {
        Step(
            kind::TEST_RUN,
            off,
            data(&[("passed", "1"), ("total", "1")]),
        )
    }
    fn pass(off: SignedDuration) -> Step {
        Step(
            kind::PASSED,
            off,
            data(&[("elapsed_ms", &off.as_millis().to_string())]),
        )
    }
    fn hint(off: SignedDuration) -> Step {
        Step(kind::HINT_REVEALED, off, BTreeMap::new())
    }
    fn bare(k: &'static str, off: SignedDuration) -> Step {
        Step(k, off, BTreeMap::new())
    }
    fn clean_pass(start: Timestamp) -> Vec<Event> {
        attempt(start, vec![run(mins(5)), pass(mins(10))])
    }

    fn state(events: &[Event]) -> State {
        compute(events, target, |_| None, &chicago())
            .remove("p")
            .unwrap_or_default()
    }

    fn follow_up(t: Timestamp, result: &str) -> Event {
        ev(
            t,
            kind::FOLLOW_UP,
            "fu",
            mode::PRACTICE,
            data(&[("id", "sorted"), ("result", result)]),
        )
    }

    #[test]
    fn a_missed_follow_up_brings_the_problem_back_without_dropping_it() {
        let climbed = || {
            [
                clean_pass(at(1, 10, 0)),
                clean_pass(at(2, 10, 0)),
                clean_pass(at(5, 10, 0)),
                clean_pass(at(12, 10, 0)),
            ]
            .concat()
        };
        let st = state(&[climbed(), vec![follow_up(at(12, 10, 20), "missed")]].concat());
        assert_eq!((st.rung, st.due), (3, Some(local_midnight(15))));
        // A right answer or a skip leaves the 14-day gap alone.
        for result in ["right", "skipped"] {
            let st = state(&[climbed(), vec![follow_up(at(12, 10, 20), result)]].concat());
            assert_eq!(st.due, Some(local_midnight(26)), "{result}");
        }
        // The early review checks it without climbing, then the usual gap starts from it.
        let st = state(
            &[
                climbed(),
                vec![follow_up(at(12, 10, 20), "missed")],
                clean_pass(at(15, 10, 0)),
            ]
            .concat(),
        );
        assert_eq!((st.rung, st.due), (3, Some(local_midnight(29))));
        // Coming back on or after the gap it would have had climbs as usual.
        let st = state(
            &[
                climbed(),
                vec![follow_up(at(12, 10, 20), "missed")],
                clean_pass(at(27, 10, 0)),
            ]
            .concat(),
        );
        assert_eq!(st.rung, 4);
        // Passing again on the same day doesn't push the early review back out.
        let st = state(
            &[
                climbed(),
                vec![follow_up(at(12, 10, 20), "missed")],
                clean_pass(at(12, 11, 0)),
            ]
            .concat(),
        );
        assert_eq!((st.rung, st.due), (3, Some(local_midnight(15))));
        // Answering it right later that day puts the gap back.
        let st = state(
            &[
                climbed(),
                vec![follow_up(at(12, 10, 20), "missed")],
                clean_pass(at(12, 11, 0)),
                vec![follow_up(at(12, 11, 20), "right")],
            ]
            .concat(),
        );
        assert_eq!(st.due, Some(local_midnight(26)));
        // Never later than the gap it already had.
        let st = state(
            &[
                clean_pass(at(1, 10, 0)),
                vec![follow_up(at(1, 10, 20), "missed")],
            ]
            .concat(),
        );
        assert_eq!(st.due, Some(local_midnight(2)));
    }

    #[test]
    fn schedule_table() {
        let ladder = || {
            [
                clean_pass(at(1, 10, 0)),
                clean_pass(at(2, 10, 0)),
                clean_pass(at(5, 10, 0)),
            ]
            .concat()
        };
        // (name, events, status, rung, due day)
        type Case = (&'static str, Vec<Event>, Status, i32, Option<i8>);
        let cases: Vec<Case> = vec![
            (
                "first pass",
                clean_pass(at(1, 10, 0)),
                Status::Learning,
                0,
                Some(2),
            ),
            (
                "climb to mastered",
                [ladder(), clean_pass(at(12, 10, 0))].concat(),
                Status::Mastered,
                3,
                Some(26),
            ),
            (
                "same-day second pass",
                [clean_pass(at(1, 10, 0)), clean_pass(at(1, 18, 0))].concat(),
                Status::Learning,
                0,
                Some(2),
            ),
            (
                "hint pass drops",
                [
                    ladder(),
                    clean_pass(at(12, 10, 0)),
                    attempt(at(26, 10, 0), vec![hint(mins(1)), pass(mins(5))]),
                ]
                .concat(),
                Status::Learning,
                0,
                Some(27),
            ),
            (
                "over target drops",
                [
                    clean_pass(at(1, 10, 0)),
                    attempt(at(2, 10, 0), vec![pass(mins(40))]),
                ]
                .concat(),
                Status::Learning,
                0,
                Some(3),
            ),
            (
                "gave up drops",
                [
                    clean_pass(at(1, 10, 0)),
                    clean_pass(at(2, 10, 0)),
                    attempt(at(5, 10, 0), vec![bare(kind::GAVE_UP, mins(1))]),
                ]
                .concat(),
                Status::Learning,
                0,
                Some(6),
            ),
            (
                "left after run is fail",
                [
                    clean_pass(at(1, 10, 0)),
                    clean_pass(at(2, 10, 0)),
                    attempt(at(5, 10, 0), vec![run(mins(1)), bare(kind::LEFT, mins(2))]),
                ]
                .concat(),
                Status::Learning,
                0,
                Some(6),
            ),
            (
                "left without run is nothing",
                attempt(at(1, 10, 0), vec![bare(kind::LEFT, mins(1))]),
                Status::Unseen,
                -1,
                None,
            ),
            (
                "first finished is a fail",
                attempt(at(1, 10, 0), vec![bare(kind::GAVE_UP, mins(1))]),
                Status::Learning,
                0,
                Some(2),
            ),
            (
                "reviewing at rung 2",
                ladder(),
                Status::Reviewing,
                2,
                Some(12),
            ),
        ];
        for (name, events, status, rung, due) in cases {
            let st = state(&events);
            assert_eq!((st.status, st.rung), (status, rung), "{name}");
            assert_eq!(st.due, due.map(local_midnight), "{name}");
        }
    }

    #[test]
    fn day_rollover_uses_event_time() {
        let events = [
            attempt(at(1, 23, 40), vec![pass(mins(10))]), // passes 23:50 day 1
            attempt(at(2, 0, 5), vec![pass(mins(5))]),    // passes 00:10 day 2
        ]
        .concat();
        assert_eq!(state(&events).rung, 1);
    }

    #[test]
    fn attempts_counts_and_clean() {
        let events = [
            clean_pass(at(1, 10, 0)),
            attempt(
                at(2, 10, 0),
                vec![
                    hint(mins(1)),
                    bare(kind::SOLUTION_PEEKED, mins(2)),
                    pass(mins(5)),
                ],
            ),
        ]
        .concat();
        let atts = attempts(&events, target);
        assert_eq!(atts.len(), 2);
        assert!(atts[0].clean && atts[0].elapsed == mins(10) && atts[0].outcome == Outcome::Pass);
        assert!(!atts[1].clean && atts[1].hints == 1 && atts[1].peeks == 1);
        let st = state(&events);
        assert_eq!(
            (
                st.attempts,
                st.clean_passes,
                st.hint_attempts,
                st.best_elapsed
            ),
            (2, 1, 1, mins(5))
        );
    }

    #[test]
    fn mock_summary_is_not_an_attempt() {
        let mut events = clean_pass(at(1, 10, 0));
        events.push(Event {
            time: at(1, 11, 0),
            kind: kind::MOCK_DONE.into(),
            problem: String::new(),
            attempt: String::new(),
            mode: mode::INTERVIEW.into(),
            data: data(&[("result", "{}")]),
        });
        assert_eq!(attempts(&events, target).len(), 1);
        let states = compute(&events, target, |_| None, &chicago());
        assert_eq!(states.keys().collect::<Vec<_>>(), ["p"]);
    }

    #[test]
    fn interview_penalty_counts_toward_time() {
        // elapsed_ms already includes the 3m penalty the TUI added to the clock.
        let events = attempt(
            at(1, 10, 0),
            vec![
                Step(
                    kind::HINT_REVEALED,
                    mins(1),
                    data(&[("penalty_ms", "180000")]),
                ),
                pass(mins(31)),
            ],
        );
        let atts = attempts(&events, target);
        assert_eq!(atts[0].elapsed, mins(31));
        assert!(!atts[0].clean);
    }

    #[test]
    fn hint_after_pass_keeps_pass_clean() {
        let events = attempt(
            at(1, 10, 0),
            vec![
                pass(mins(5)),
                hint(mins(6)),
                bare(kind::SOLUTION_PEEKED, mins(7)),
            ],
        );
        let a = &attempts(&events, target)[0];
        assert!(a.clean && a.hints == 0 && a.peeks == 0, "{a:?}");
    }

    #[test]
    fn slow_pass_is_not_clean() {
        let mut events = clean_pass(at(1, 10, 0));
        let p = events.iter_mut().find(|e| e.kind == kind::PASSED).unwrap();
        p.data.insert(SLOW.into(), "O(n²)".into());
        let a = &attempts(&events, |_| mins(25))[0];
        assert_eq!((a.outcome, a.slow, a.clean), (Outcome::Pass, true, false));
    }

    #[test]
    fn apply_one_attempt() {
        let st = State {
            status: Status::Learning,
            rung: 1,
            last_finished: Some(at(2, 10, 0)),
            ..State::default()
        };
        let a = Attempt {
            id: String::new(),
            problem: "p".into(),
            start: at(5, 9, 0),
            end: Some(at(5, 10, 0)),
            outcome: Outcome::Pass,
            clean: true,
            elapsed: mins(4),
            hints: 0,
            peeks: 0,
            restarts: 0,
            slow: false,
            mode: mode::PRACTICE.into(),
        };
        let next = apply(st, &a, &chicago(), 1.0);
        assert_eq!(
            (next.rung, next.status, next.due, next.best_elapsed),
            (2, Status::Reviewing, Some(local_midnight(12)), mins(4))
        );
        let fresh = apply(State::default(), &a, &chicago(), 1.0);
        assert_eq!((fresh.rung, fresh.first_finished), (0, a.end));
    }

    /// The same events, moved onto problem `id`.
    fn on(id: &str, evs: Vec<Event>) -> Vec<Event> {
        evs.into_iter()
            .map(|mut e| {
                e.problem = id.into();
                e
            })
            .collect()
    }

    fn hinted_pass(start: Timestamp) -> Vec<Event> {
        attempt(start, vec![hint(mins(2)), run(mins(5)), pass(mins(10))])
    }

    /// Problems q0..q{n-1} each finished on day 1 and reviewed on day 3, cleanly or not.
    fn reviews(n: usize, clean: bool) -> Vec<Event> {
        reviews_of("q", n, clean)
    }

    fn reviews_of(prefix: &str, n: usize, clean: bool) -> Vec<Event> {
        (0..n)
            .flat_map(|i| {
                let id = format!("{prefix}{i}");
                let review = if clean {
                    clean_pass(at(3, 10, i as i8))
                } else {
                    hinted_pass(at(3, 10, i as i8))
                };
                [on(&id, clean_pass(at(1, 10, i as i8))), on(&id, review)].concat()
            })
            .collect()
    }

    #[test]
    fn interval_days_scales_every_rung_but_the_first() {
        assert_eq!(interval_days(0, 0.5), 1);
        assert_eq!(interval_days(0, 1.5), 1);
        assert_eq!(interval_days(1, 1.0), 3);
        assert_eq!(interval_days(2, 1.5), 11);
        assert_eq!(interval_days(2, 0.5), 4);
        assert_eq!(interval_days(4, 1.5), 45);
        assert_eq!(interval_days(1, 0.1), 1);
    }

    #[test]
    fn recall_needs_enough_reviews_before_it_moves_gaps() {
        let mut r = Recall::default();
        for _ in 0..3 {
            r.record(Some(1), true);
        }
        // Three clean reviews in one topic, five in total: too little to go on.
        assert_eq!(r.scale(Some(1)), 1.0);
        r.record(Some(1), true);
        assert_eq!(r.scale(Some(1)), 1.5);
        // A topic with no reviews borrows the overall rate once there are enough.
        assert_eq!(r.scale(Some(2)), 1.0);
        r.record(Some(3), true);
        r.record(Some(3), true);
        assert_eq!(r.scale(Some(2)), 1.5);
        assert_eq!(r.reviews(Some(1)), 4);
    }

    #[test]
    fn recall_rates_map_to_gap_multipliers() {
        let scale = |clean: usize, missed: usize| {
            let mut r = Recall::default();
            (0..clean).for_each(|_| r.record(Some(0), true));
            (0..missed).for_each(|_| r.record(Some(0), false));
            r.scale(Some(0))
        };
        assert_eq!(scale(9, 1), 1.5);
        assert_eq!(scale(8, 2), 1.0);
        assert_eq!(scale(6, 4), 0.75);
        assert_eq!(scale(2, 4), 0.5);
        // Only the last ten reviews in a topic count, so a topic can recover.
        let mut r = Recall::default();
        (0..10).for_each(|_| r.record(Some(0), false));
        (0..10).for_each(|_| r.record(Some(0), true));
        assert_eq!(r.scale(Some(0)), 1.5);
    }

    #[test]
    fn gaps_stretch_for_topics_the_learner_keeps() {
        // Six clean reviews, then p climbs from 1d to 3d on day 5: 3 days stretched to 5.
        let evs = [
            reviews(6, true),
            clean_pass(at(4, 10, 0)),
            clean_pass(at(5, 10, 0)),
        ]
        .concat();
        let st = state(&evs);
        assert_eq!((st.rung, st.scale), (1, 1.5));
        assert_eq!(st.due, Some(local_midnight(10)));
    }

    #[test]
    fn gaps_shrink_for_topics_the_learner_forgets() {
        let evs = [
            reviews(6, false),
            clean_pass(at(4, 10, 0)),
            clean_pass(at(5, 10, 0)),
        ]
        .concat();
        let st = state(&evs);
        assert_eq!((st.rung, st.scale), (1, 0.5));
        assert_eq!(st.due, Some(local_midnight(7)));
    }

    #[test]
    fn first_finishes_and_misses_still_come_back_tomorrow() {
        let evs = [reviews(6, true), hinted_pass(at(4, 10, 0))].concat();
        let st = state(&evs);
        assert_eq!((st.rung, st.scale), (0, 1.0));
        assert_eq!(st.due, Some(local_midnight(5)));
    }

    #[test]
    fn same_day_repeats_and_drills_are_not_reviews() {
        // Finishing the same problem twice in a day says nothing about memory.
        let evs = [
            (0..6)
                .flat_map(|i| {
                    let id = format!("q{i}");
                    [
                        on(&id, clean_pass(at(1, 10, i))),
                        on(&id, hinted_pass(at(1, 11, i))),
                    ]
                    .concat()
                })
                .collect::<Vec<_>>(),
            clean_pass(at(4, 10, 0)),
            clean_pass(at(5, 10, 0)),
        ]
        .concat();
        let st = state(&evs);
        assert_eq!((st.rung, st.scale), (1, 1.0));
        assert_eq!(st.due, Some(local_midnight(8)));
    }

    #[test]
    fn topics_keep_their_own_gaps() {
        // Problems starting with q are topic 1, everything else topic 0.
        let topic = |id: &str| Some(usize::from(id.starts_with('q')));
        let evs = [
            reviews_of("c", 4, true),
            reviews(4, false),
            on("a", clean_pass(at(4, 10, 0))),
            on("a", clean_pass(at(5, 10, 0))),
            on("q9", clean_pass(at(4, 11, 0))),
            on("q9", clean_pass(at(5, 11, 0))),
        ]
        .concat();
        let (states, recall) = compute_with_recall(&evs, target, topic, &chicago());
        assert_eq!(states["a"].scale, 1.5);
        assert_eq!(states["q9"].scale, 0.5);
        assert_eq!((recall.reviews(Some(0)), recall.reviews(Some(1))), (5, 5));
    }

    #[test]
    fn status_for_rung() {
        for (rung, want) in [
            (-1, Status::Unseen),
            (0, Status::Learning),
            (1, Status::Learning),
            (2, Status::Reviewing),
            (3, Status::Mastered),
            (4, Status::Mastered),
        ] {
            assert_eq!(status_for(rung), want, "{rung}");
        }
    }

    #[test]
    fn placement_and_checkpoint_are_skipped() {
        for (m, done) in [
            (mode::PLACEMENT, kind::PLACEMENT_DONE),
            (mode::CHECKPOINT, kind::CHECKPOINT_DONE),
        ] {
            let events = vec![
                ev(at(1, 10, 0), kind::OPENED, "x1", m, BTreeMap::new()),
                ev(
                    at(1, 10, 5),
                    kind::PASSED,
                    "x1",
                    m,
                    data(&[("elapsed_ms", "300000")]),
                ),
                ev(at(1, 10, 6), done, "", m, data(&[("skipped", "1")])),
            ];
            assert!(attempts(&events, target).is_empty(), "{m}");
            assert_eq!(state(&events).attempts, 0, "{m}");
        }
    }

    #[test]
    fn drill_soft_touch_does_not_move_ladder() {
        let practice = |id: &str, day: i8| {
            vec![
                ev(
                    at(day, 10, 0),
                    kind::OPENED,
                    id,
                    mode::PRACTICE,
                    BTreeMap::new(),
                ),
                ev(
                    at(day, 10, 5),
                    kind::PASSED,
                    id,
                    mode::PRACTICE,
                    data(&[("elapsed_ms", "300000")]),
                ),
            ]
        };
        let mut events = [practice("a0", 1), practice("a1", 2), practice("a2", 5)].concat();
        let before = state(&events);
        assert!(before.rung >= 2);
        let drill_at = at(10, 12, 0);
        events.extend([
            ev(
                drill_at,
                kind::OPENED,
                "drill1",
                mode::DRILL,
                BTreeMap::new(),
            ),
            ev(
                drill_at + mins(1),
                kind::HINT_REVEALED,
                "drill1",
                mode::DRILL,
                BTreeMap::new(),
            ),
            ev(
                drill_at + mins(2),
                kind::PASSED,
                "drill1",
                mode::DRILL,
                data(&[("elapsed_ms", "120000")]),
            ),
        ]);
        let after = state(&events);
        assert_eq!((after.rung, after.due), (before.rung, before.due));
        assert_eq!(after.last_finished, Some(drill_at + mins(2)));
        assert_eq!(
            (after.attempts, after.hint_attempts),
            (before.attempts + 1, before.hint_attempts + 1)
        );
    }

    #[test]
    fn timer_restart_makes_pass_unclean() {
        let events = attempt(
            at(1, 10, 0),
            vec![bare(kind::TIMER_RESTARTED, mins(1)), pass(mins(5))],
        );
        let a = &attempts(&events, target)[0];
        assert!(
            !a.clean && a.restarts == 1 && a.outcome == Outcome::Pass,
            "{a:?}"
        );
    }

    #[test]
    fn due_is_local_midnight_across_dst() {
        // US clocks fall back on 2026-11-01; 24h after Nov 1 midnight is Nov 1 23:00 local.
        let nov1 = jiff::civil::date(2026, 11, 1)
            .at(10, 0, 0, 0)
            .to_zoned(chicago())
            .unwrap()
            .timestamp();
        let events = attempt(nov1, vec![pass(mins(5))]);
        let want = jiff::civil::date(2026, 11, 2)
            .to_zoned(chicago())
            .unwrap()
            .timestamp();
        assert_eq!(state(&events).due, Some(want));
    }
}
