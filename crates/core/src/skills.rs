//! The skill model: how well the learner knows each technique, how sure we are, which
//! way it is heading, why it is weak, and what to do about it. Today and the planner
//! both pick work from it, and every recommendation carries a reason in plain words.

use std::collections::HashMap;

use jiff::civil::Date;
use jiff::tz::TimeZone;
use jiff::{SignedDuration, Timestamp};
use serde::{Deserialize, Serialize};

use crate::catalog::{Catalog, Difficulty, Problem};
use crate::mistakes::{self, HabitStat};
use crate::progress::{Event, kind};
use crate::schedule::{self, Attempt, Outcome, RUNGS, State, Status, local_day};

/// Evidence this many days old counts half as much as today's.
const HALF_LIFE_DAYS: f64 = 21.0;
/// Weighted attempts at which confidence reaches one half.
const CONFIDENCE_K: f64 = 3.0;
/// Share of mastery from attempt evidence; the rest is the review ladder.
const EVIDENCE_SHARE: f64 = 0.75;
/// Below this mastery a practised technique is a weak spot.
pub const WEAK_MASTERY: f64 = 0.7;
/// Below this confidence the planner warms up with easier problems first.
pub const LOW_CONFIDENCE: f64 = 0.5;
/// Attempts before a weakness gets a cause.
const CAUSE_MIN_ATTEMPTS: u32 = 2;
const TREND_MIN_ATTEMPTS: usize = 4;
const TREND_DELTA: f64 = 0.15;
/// Confidence and the weak-spot call count attempts in this many recent days.
pub const RECENT_DAYS: i64 = 42;
/// Recent attempts before the model calls a weak spot; fewer is a first read.
pub const SURE_ATTEMPTS: u32 = 4;
/// Recent attempts at which a read is "sure" rather than "fairly sure".
pub const VERY_SURE_ATTEMPTS: u32 = 6;
/// Attempts kept per technique for the evidence strip.
pub const HISTORY: usize = 6;
/// Weeks of clean passes in the technique detail.
pub const WEEKS: usize = 6;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Cause {
    CantStart,
    WrongApproach,
    EdgeCases,
    TooSlow,
    Forgetting,
}

impl Cause {
    /// How `n` attempts with this cause read in a sentence: "2 failed on edge cases".
    pub fn counted(self, n: u32) -> String {
        format!("{n} {}", self.happened())
    }

    /// What went wrong, as a verb phrase: "stalled before a test passed".
    pub fn happened(self) -> &'static str {
        match self {
            Cause::CantStart => "stalled before a test passed",
            Cause::WrongApproach => "missed the intended approach",
            Cause::EdgeCases => "failed on edge cases",
            Cause::TooSlow => "ran over the time target",
            Cause::Forgetting => "slipped after an earlier clean pass",
        }
    }

    /// What happened, said to the learner: "got stuck before a test passed".
    pub fn you(self) -> &'static str {
        match self {
            Cause::CantStart => "got stuck before a test passed",
            Cause::WrongApproach => "reached for an approach that doesn't fit",
            Cause::EdgeCases => "had the idea but missed edge cases",
            Cause::TooSlow => "got it right but ran past the time target",
            Cause::Forgetting => "had solved it cleanly before and then lost it",
        }
    }

    /// The cause as the part of `tech` that is still hardest, as a full sentence.
    pub fn still(self, tech: &str) -> String {
        match self {
            Cause::CantStart => {
                format!("Getting started is still the hardest part of {tech} for you.")
            }
            Cause::WrongApproach => {
                format!("Picking the right approach is still the hardest part of {tech} for you.")
            }
            Cause::EdgeCases => format!("Edge cases are still what trip you up most on {tech}."),
            Cause::TooSlow => format!("Speed is still what holds {tech} back for you."),
            Cause::Forgetting => {
                format!("{} still tends to fade for you between reviews.", cap(tech))
            }
        }
    }

    pub fn as_str(self) -> &'static str {
        match self {
            Cause::CantStart => "stuck at the start",
            Cause::WrongApproach => "wrong approach",
            Cause::EdgeCases => "edge cases",
            Cause::TooSlow => "too slow",
            Cause::Forgetting => "forgetting",
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Trend {
    Improving,
    Flat,
    Slipping,
}

/// Mastery in words: New (no attempts), Shaky, Building, Solid, Strong.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Level {
    New,
    Shaky,
    Building,
    Solid,
    Strong,
}

impl Level {
    pub fn of(mastery: f64, attempts: u32) -> Level {
        match mastery {
            _ if attempts == 0 => Level::New,
            m if m < 0.35 => Level::Shaky,
            m if m < 0.65 => Level::Building,
            m if m < 0.85 => Level::Solid,
            _ => Level::Strong,
        }
    }

    pub fn word(self) -> &'static str {
        match self {
            Level::New => "New",
            Level::Shaky => "Shaky",
            Level::Building => "Building",
            Level::Solid => "Solid",
            Level::Strong => "Strong",
        }
    }
}

/// How sure the model is, from recent attempts: 1-3 first read, 4-5 fairly sure, 6+ sure.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Sureness {
    None,
    FirstRead,
    FairlySure,
    Sure,
}

impl Sureness {
    pub fn of(recent: u32) -> Sureness {
        match recent {
            0 => Sureness::None,
            n if n < SURE_ATTEMPTS => Sureness::FirstRead,
            n if n < VERY_SURE_ATTEMPTS => Sureness::FairlySure,
            _ => Sureness::Sure,
        }
    }
}

/// How one attempt went, for the evidence strip.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Mark {
    Clean,
    Missed,
    Hint,
    Over,
}

#[derive(Debug, Clone)]
pub struct AttemptMark {
    /// Index into `Catalog::problems`.
    pub problem: usize,
    pub day: Date,
    pub mark: Mark,
    pub cause: Option<Cause>,
    /// "passed 5 of 7 tests", "31 min against 25", "hint to start".
    pub detail: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum ActionKind {
    /// Re-read the technique's note before the next problem.
    ReadNote,
    /// An easier unseen problem of the technique first.
    Warmup,
    /// Redo a problem that failed on a few tests.
    EdgeCaseRedo,
    /// Redo a problem that passed over its time target, against the clock.
    TimedRep,
    /// Redo a problem that slipped after an earlier pass.
    SpacedRedo,
    /// The next unseen problem in reading order.
    Next,
}

#[derive(Debug, Clone)]
pub struct Action {
    pub kind: ActionKind,
    /// Index into `Catalog::problems`.
    pub problem: Option<usize>,
    pub note: Option<String>,
    pub reason: String,
    /// Button text: "Edge-case drill: Number of Enclaves".
    pub title: String,
    /// Minutes at the target pace.
    pub minutes: u32,
}

/// Raw counts behind a skill; the labels count attempts by their likely cause.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize)]
pub struct Evidence {
    pub attempts: u32,
    pub passes: u32,
    pub clean: u32,
    pub fails: u32,
    pub hinted: u32,
    pub peeked: u32,
    pub gave_up: u32,
    pub restarted: u32,
    pub cant_start: u32,
    pub wrong_approach: u32,
    pub edge_cases: u32,
    pub too_slow: u32,
    pub forgot: u32,
}

/// "Which pattern fits?" answers for a technique: recognition, kept apart from mastery,
/// which only coding attempts move.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct Recognition {
    pub right: u32,
    pub missed: u32,
    /// The latest miss, while nothing since shows the pattern is fixed: neither a right
    /// answer on this technique nor a clean pass of one of its problems.
    pub open_miss: Option<Miss>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Miss {
    /// Index into `Catalog::problems`: the problem whose prompt was shown.
    pub problem: usize,
    /// The technique title the learner picked instead.
    pub picked: String,
    pub at: Timestamp,
}

#[derive(Debug, Clone)]
pub struct Skill {
    pub module: usize,
    pub technique: usize,
    /// 0 to 1; 0 with no evidence.
    pub mastery: f64,
    /// 0 to 1, growing with recent attempts.
    pub confidence: f64,
    pub trend: Option<Trend>,
    pub cause: Option<Cause>,
    pub evidence: Evidence,
    pub seen: usize,
    pub total: usize,
    /// Unseen problems in the order to start them: easier first while warming up.
    pub unseen: Vec<usize>,
    pub actions: Vec<Action>,
    /// Attempts in the last `RECENT_DAYS`.
    pub recent: u32,
    /// The last `HISTORY` attempts, oldest first.
    pub history: Vec<AttemptMark>,
    /// Clean passes per week, oldest first, the last entry being the current 7 days.
    pub clean_per_week: [u32; WEEKS],
    pub checks: Recognition,
    /// Plain-words reading of the evidence (copy rules in the skills design).
    pub diagnosis: String,
}

impl Skill {
    pub fn level(&self) -> Level {
        Level::of(self.mastery, self.evidence.attempts)
    }

    pub fn sureness(&self) -> Sureness {
        Sureness::of(self.recent)
    }

    /// A weak spot the UI may name: weak on enough recent attempts to say so.
    pub fn flagged(&self) -> bool {
        self.weak() && self.recent >= SURE_ATTEMPTS
    }

    /// A first read (1-3 recent attempts) with a cause: shown as "Early sign", never weak.
    pub fn watch(&self) -> bool {
        self.cause.is_some() && (1..SURE_ATTEMPTS).contains(&self.recent)
    }

    /// "3 of 5 attempts not clean, 2 failed on edge cases" for reason lines.
    pub fn evidence_line(&self) -> String {
        let e = &self.evidence;
        let missed = e.attempts - e.clean;
        let base = format!("{missed} of {} attempts not clean", e.attempts);
        match self.cause {
            Some(c) => format!("{base}, {}", c.counted(self.cause_count(c))),
            None => base,
        }
    }

    pub fn cause_count(&self, c: Cause) -> u32 {
        let e = &self.evidence;
        match c {
            Cause::CantStart => e.cant_start,
            Cause::WrongApproach => e.wrong_approach,
            Cause::EdgeCases => e.edge_cases,
            Cause::TooSlow => e.too_slow,
            Cause::Forgetting => e.forgot,
        }
    }

    /// How much the learner needs this technique: low mastery we are sure of ranks
    /// above low mastery we have not measured.
    pub fn need(&self) -> f64 {
        (1.0 - self.mastery) * (0.5 + 0.5 * self.confidence)
    }

    pub fn weak(&self) -> bool {
        self.evidence.attempts > 0 && self.mastery < WEAK_MASTERY
    }

    pub fn warming_up(&self) -> bool {
        self.evidence.attempts > 0
            && (self.confidence < LOW_CONFIDENCE
                || matches!(self.cause, Some(Cause::CantStart | Cause::WrongApproach)))
    }

    /// "fails 3/5 (wrong approach)" style evidence for reasons.
    pub fn struggle_text(&self) -> String {
        let e = &self.evidence;
        let missed = e.attempts - e.clean;
        let cause = self
            .cause
            .map_or(String::new(), |c| format!(", {}", c.as_str()));
        format!("{missed}/{} not clean{cause}", e.attempts)
    }
}

#[derive(Debug, Clone)]
pub struct ModuleSkill {
    pub module: usize,
    pub mastery: f64,
    pub confidence: f64,
}

#[derive(Debug, Default)]
pub struct Report {
    /// Curriculum techniques in reading order (bank modules excluded).
    pub techniques: Vec<Skill>,
    pub modules: Vec<ModuleSkill>,
    /// The repeated mistake new problems lean toward, if any.
    pub steer: Option<HabitStat>,
    index: HashMap<(usize, usize), usize>,
}

impl Report {
    pub fn get(&self, module: usize, technique: usize) -> Option<&Skill> {
        self.index
            .get(&(module, technique))
            .map(|&i| &self.techniques[i])
    }

    pub fn of(&self, p: &Problem) -> Option<&Skill> {
        self.get(p.module, p.technique)
    }
}

/// Test results of one attempt: the best run, by share of tests passed.
#[derive(Debug, Default, Clone, Copy, PartialEq, Eq)]
pub struct Runs {
    pub runs: u32,
    pub best_passed: u32,
    pub best_total: u32,
}

fn runs_by_attempt(events: &[Event]) -> HashMap<&str, Runs> {
    let mut out: HashMap<&str, Runs> = HashMap::new();
    for e in events.iter().filter(|e| e.kind == kind::TEST_RUN) {
        let r = out.entry(e.attempt.as_str()).or_default();
        r.runs += 1;
        let num = |k: &str| e.data.get(k).and_then(|v| v.parse::<u32>().ok());
        let (Some(passed), Some(total)) = (num("passed"), num("total")) else {
            continue;
        };
        // passed/total > best_passed/best_total, without floats
        if total > 0
            && u64::from(passed) * u64::from(r.best_total.max(1))
                >= u64::from(r.best_passed) * u64::from(total)
        {
            r.best_passed = passed;
            r.best_total = total;
        }
    }
    out
}

fn target_of(p: &Problem) -> SignedDuration {
    SignedDuration::try_from(p.time_target).unwrap_or(SignedDuration::ZERO)
}

/// The likely cause of one non-clean attempt; `None` for a clean pass.
pub fn classify(a: &Attempt, target: SignedDuration, r: Runs) -> Option<Cause> {
    match a.outcome {
        Outcome::Fail if r.runs == 0 || r.best_passed == 0 => Some(Cause::CantStart),
        Outcome::Fail if r.best_total > 0 && r.best_passed * 2 >= r.best_total => {
            Some(Cause::EdgeCases)
        }
        Outcome::Fail => Some(Cause::WrongApproach),
        Outcome::Pass if a.hints > 0 || a.peeks > 0 || a.slow => Some(Cause::WrongApproach),
        Outcome::Pass if a.elapsed >= target => Some(Cause::TooSlow),
        _ => None,
    }
}

/// 1 for a clean pass, partial credit for help or slowness, a little for a near miss.
pub fn score(a: &Attempt, target: SignedDuration, r: Runs) -> f64 {
    if a.outcome != Outcome::Pass {
        return if r.best_total > 0 {
            0.25 * f64::from(r.best_passed) / f64::from(r.best_total)
        } else {
            0.0
        };
    }
    let mut s = 1.0;
    if a.hints > 0 {
        s -= 0.25 + 0.1 * f64::from(a.hints - 1);
    }
    if a.peeks > 0 {
        s -= 0.4;
    }
    if a.restarts > 0 {
        s -= 0.1;
    }
    if a.slow {
        s -= 0.3;
    }
    if a.elapsed >= target {
        s -= 0.2;
    }
    f64::max(s, 0.1)
}

struct Scored<'a> {
    a: &'a Attempt,
    p: &'a Problem,
    day: Date,
    age_days: f64,
    weight: f64,
    score: f64,
    label: Option<Cause>,
    forgot: bool,
    runs: Runs,
}

fn mins(d: SignedDuration) -> i64 {
    (d.as_secs() + 59) / 60
}

fn difficulty_rank(d: Difficulty) -> u8 {
    match d {
        Difficulty::Easy => 0,
        Difficulty::Medium => 1,
        Difficulty::Hard => 2,
    }
}

pub fn assess(
    c: &Catalog,
    events: &[Event],
    states: &HashMap<String, State>,
    now: Timestamp,
    tz: &TimeZone,
) -> Report {
    let target = |id: &str| c.problem(id).map_or(SignedDuration::ZERO, target_of);
    let attempts = schedule::attempts(events, target);
    let runs = runs_by_attempt(events);
    let mut finished: Vec<&Attempt> = attempts
        .iter()
        .filter(|a| a.outcome != Outcome::None && a.end.is_some())
        .collect();
    finished.sort_by_key(|a| a.end);

    let mut first_pass = HashMap::new();
    let mut by_tech: HashMap<(usize, usize), Vec<Scored>> = HashMap::new();
    for a in finished {
        let Some(p) = c.problem(&a.problem) else {
            continue;
        };
        let end = a.end.expect("filtered");
        let day = local_day(end, tz);
        let forgot = !a.clean && first_pass.get(p.id.as_str()).is_some_and(|d| *d < day);
        if a.outcome == Outcome::Pass {
            first_pass.entry(p.id.as_str()).or_insert(day);
        }
        let r = runs.get(a.id.as_str()).copied().unwrap_or_default();
        let age_days = (now.as_second() - end.as_second()).max(0) as f64 / 86_400.0;
        let t = target_of(p);
        by_tech
            .entry((p.module, p.technique))
            .or_default()
            .push(Scored {
                a,
                p,
                day,
                age_days,
                weight: 0.5f64.powf(age_days / HALF_LIFE_DAYS),
                score: score(a, t, r),
                label: classify(a, t, r),
                forgot,
                runs: r,
            });
    }

    let mut checks: HashMap<(usize, usize), Recognition> = HashMap::new();
    for e in events.iter().filter(|e| e.kind == kind::PATTERN_CHECK) {
        let Some(p) = c.problem(&e.problem) else {
            continue;
        };
        let r = checks.entry((p.module, p.technique)).or_default();
        if e.data.get("result").map(String::as_str) == Some("right") {
            r.right += 1;
            r.open_miss = None;
        } else {
            r.missed += 1;
            r.open_miss = Some(Miss {
                problem: p.order,
                picked: e.data.get("picked").cloned().unwrap_or_default(),
                at: e.time,
            });
        }
    }

    let today = local_day(now, tz);
    let mut report = Report {
        steer: mistakes::profile(events, now).steer().cloned(),
        ..Report::default()
    };
    for (mi, m) in c.modules.iter().enumerate().filter(|(_, m)| !m.bank) {
        let (mut w_sum, mut m_sum) = (0.0, 0.0);
        for (ti, t) in m.techniques.iter().enumerate() {
            let scored = by_tech.remove(&(mi, ti)).unwrap_or_default();
            let mut r = checks.remove(&(mi, ti)).unwrap_or_default();
            // Solving one of its problems after the miss shows the pattern landed, even with a hint.
            if let Some(m) = &r.open_miss
                && scored
                    .iter()
                    .any(|x| x.a.outcome == Outcome::Pass && x.a.end > Some(m.at))
            {
                r.open_miss = None;
            }
            let mut skill = build(c, (mi, ti), &t.problems, &scored, states, today, r);
            let steer = report.steer.as_ref();
            if let Some(h) = steer {
                lean_toward(&mut skill.unseen, |&i| &c.problems()[i], h);
            }
            skill.actions = actions(c, &skill, t.note.as_ref(), &scored, steer);
            w_sum += skill.confidence;
            m_sum += skill.mastery * skill.confidence;
            report.index.insert((mi, ti), report.techniques.len());
            report.techniques.push(skill);
        }
        let n = m.techniques.len().max(1) as f64;
        report.modules.push(ModuleSkill {
            module: mi,
            mastery: if w_sum > 0.0 { m_sum / w_sum } else { 0.0 },
            confidence: w_sum / n,
        });
    }
    report
}

fn mark_of(s: &Scored) -> (Mark, String) {
    let a = s.a;
    let target = target_of(s.p);
    let tests = |r: Runs| format!("passed {} of {} tests", r.best_passed, r.best_total);
    match a.outcome {
        Outcome::Pass if a.hints > 0 || a.peeks > 0 => {
            let what = if a.peeks > 0 {
                "looked at the solution"
            } else {
                "used a hint"
            };
            (Mark::Hint, what.to_string())
        }
        Outcome::Pass if a.slow => (
            Mark::Hint,
            "passed, but was slower than expected on big inputs".to_string(),
        ),
        Outcome::Pass if a.elapsed >= target => (
            Mark::Over,
            format!("{} min against {}", mins(a.elapsed), mins(target)),
        ),
        Outcome::Pass => (
            Mark::Clean,
            format!("clean in {} min", mins(a.elapsed).max(1)),
        ),
        _ if s.runs.best_total > 0 => (Mark::Missed, tests(s.runs)),
        _ => (Mark::Missed, "stopped before any test passed".to_string()),
    }
}

fn build(
    c: &Catalog,
    (module, technique): (usize, usize),
    problems: &[usize],
    scored: &[Scored],
    states: &HashMap<String, State>,
    today: Date,
    checks: Recognition,
) -> Skill {
    let mut e = Evidence::default();
    let mut tally: HashMap<Cause, f64> = HashMap::new();
    let (mut w_sum, mut s_sum) = (0.0, 0.0);
    for s in scored {
        let a = s.a;
        e.attempts += 1;
        e.passes += u32::from(a.outcome == Outcome::Pass);
        e.fails += u32::from(a.outcome == Outcome::Fail);
        e.clean += u32::from(a.clean);
        e.hinted += u32::from(a.hints > 0);
        e.peeked += u32::from(a.peeks > 0);
        e.restarted += u32::from(a.restarts > 0);
        e.gave_up += u32::from(a.outcome == Outcome::Fail && s.runs.runs == 0);
        match s.label {
            Some(Cause::CantStart) => e.cant_start += 1,
            Some(Cause::WrongApproach) => e.wrong_approach += 1,
            Some(Cause::EdgeCases) => e.edge_cases += 1,
            Some(Cause::TooSlow) => e.too_slow += 1,
            Some(Cause::Forgetting) | None => {}
        }
        if let Some(l) = s.label {
            *tally.entry(l).or_default() += s.weight;
        }
        if s.forgot {
            e.forgot += 1;
            *tally.entry(Cause::Forgetting).or_default() += s.weight;
        }
        w_sum += s.weight;
        s_sum += s.weight * s.score;
    }

    let (mut seen, mut ladder) = (0usize, 0.0);
    let mut unseen = Vec::new();
    for &i in problems {
        match states
            .get(&c.problems()[i].id)
            .filter(|st| st.status != Status::Unseen)
        {
            Some(st) => {
                seen += 1;
                ladder += f64::from(st.rung + 1) / RUNGS.len() as f64;
            }
            None => unseen.push(i),
        }
    }
    let mastery = if w_sum > 0.0 {
        let ladder = if seen > 0 { ladder / seen as f64 } else { 0.0 };
        EVIDENCE_SHARE * (s_sum / w_sum) + (1.0 - EVIDENCE_SHARE) * ladder
    } else {
        0.0
    };
    let confidence = w_sum / (w_sum + CONFIDENCE_K);

    let cause = if e.attempts >= CAUSE_MIN_ATTEMPTS && mastery < WEAK_MASTERY {
        // Ties go to the earlier cause: forgetting first, slowness last.
        [
            Cause::Forgetting,
            Cause::CantStart,
            Cause::WrongApproach,
            Cause::EdgeCases,
            Cause::TooSlow,
        ]
        .into_iter()
        .filter_map(|cause| tally.get(&cause).map(|w| (cause, *w)))
        .fold(None, |best: Option<(Cause, f64)>, (cause, w)| match best {
            Some((_, bw)) if bw >= w => best,
            _ => Some((cause, w)),
        })
        .map(|(cause, _)| cause)
    } else {
        None
    };

    let trend = (scored.len() >= TREND_MIN_ATTEMPTS).then(|| {
        let half = scored.len() / 2;
        let mean = |xs: &[Scored]| xs.iter().map(|s| s.score).sum::<f64>() / xs.len() as f64;
        let (old, new) = scored.split_at(scored.len() - half);
        match mean(new) - mean(old) {
            d if d >= TREND_DELTA => Trend::Improving,
            d if d <= -TREND_DELTA => Trend::Slipping,
            _ => Trend::Flat,
        }
    });

    let recent = scored
        .iter()
        .filter(|s| s.age_days <= RECENT_DAYS as f64)
        .count() as u32;
    let history = scored[scored.len().saturating_sub(HISTORY)..]
        .iter()
        .map(|s| {
            let (mark, detail) = mark_of(s);
            AttemptMark {
                problem: s.p.order,
                day: s.day,
                mark,
                cause: if s.forgot {
                    Some(Cause::Forgetting)
                } else {
                    s.label
                },
                detail,
            }
        })
        .collect();
    let mut clean_per_week = [0u32; WEEKS];
    for s in scored.iter().filter(|s| s.a.clean) {
        let back = i64::from((today - s.day).get_days()).max(0) / 7;
        if let Some(slot) = (WEEKS - 1).checked_sub(back as usize) {
            clean_per_week[slot] += 1;
        }
    }
    let mut skill = Skill {
        module,
        technique,
        mastery,
        confidence,
        trend,
        cause,
        evidence: e,
        seen,
        total: problems.len(),
        unseen,
        actions: Vec::new(),
        recent,
        history,
        clean_per_week,
        checks,
        diagnosis: String::new(),
    };
    skill.diagnosis = diagnosis(c, &skill);
    if skill.warming_up() {
        skill.unseen.sort_by_key(|&i| {
            let p = &c.problems()[i];
            (difficulty_rank(p.difficulty), p.order)
        });
    }
    skill
}

/// How far down the unseen list a problem that tests the steered case may jump.
const STEER_REACH: usize = 3;

/// Moves a problem that tests `h` to the front of `unseen`, from the next few at the same
/// difficulty, so the ramp from easy to hard stays as it was.
pub(crate) fn lean_toward<'c, T>(
    unseen: &mut Vec<T>,
    problem: impl Fn(&T) -> &'c Problem,
    h: &HabitStat,
) {
    let Some(first) = unseen.first() else { return };
    let tests = |p: &Problem| p.checks.contains(&h.habit);
    if tests(problem(first)) {
        return;
    }
    let level = problem(first).difficulty;
    if let Some(at) = (1..unseen.len().min(STEER_REACH)).find(|&j| {
        let p = problem(&unseen[j]);
        p.difficulty == level && tests(p)
    }) {
        let p = unseen.remove(at);
        unseen.insert(0, p);
    }
}

/// `reason`, plus why the problem suits the steered habit when it tests that case.
fn with_habit(reason: String, p: &Problem, steer: Option<&HabitStat>) -> String {
    match steer.filter(|h| p.checks.contains(&h.habit)) {
        Some(h) => format!("{reason}, and {}", h.because()),
        None => reason,
    }
}

fn latest<'s, 'a>(scored: &'s [Scored<'a>], f: impl Fn(&Scored) -> bool) -> Option<&'s Scored<'a>> {
    scored.iter().rev().find(|s| f(s))
}

/// Proper nouns among technique titles keep their capital mid-sentence.
const PROPER: [&str; 1] = ["Kadane"];

/// Catalog titles are Title Case; mid-sentence they read "grid DFS", "merge and split",
/// "top-K", "GCD and LCM": capitalised words drop to lowercase, acronyms and names stay.
pub fn mid_sentence(title: &str) -> String {
    let word = |w: &str| {
        let mut cs = w.chars();
        let titled = cs.next().is_some_and(char::is_uppercase)
            && w.chars().count() > 1
            && cs.all(|c| !c.is_uppercase());
        if titled && !PROPER.contains(&w) {
            w.to_lowercase()
        } else {
            w.to_string()
        }
    };
    title
        .split(' ')
        .map(|w| {
            w.split('-')
                .map(|x| x.split('/').map(word).collect::<Vec<_>>().join("/"))
                .collect::<Vec<_>>()
                .join("-")
        })
        .collect::<Vec<_>>()
        .join(" ")
}

#[cfg(test)]
#[test]
fn mid_sentence_keeps_acronyms_and_names() {
    for (a, b) in [
        ("Grid DFS", "grid DFS"),
        ("Merge And Split", "merge and split"),
        ("1D DP", "1D DP"),
        ("Top-K", "top-K"),
        ("K-Way Merge", "K-way merge"),
        ("GCD And LCM", "GCD and LCM"),
        ("Kadane", "Kadane"),
        ("Root-To-Leaf Paths", "root-to-leaf paths"),
        ("Window Max/Min", "window max/min"),
    ] {
        assert_eq!(mid_sentence(a), b);
    }
    assert_eq!(with_article("in-place mutation"), "an in-place mutation");
    assert_eq!(with_article("union find"), "a union find");
    assert_eq!(with_article("1D DP"), "a 1D DP");
}

/// "2 of your 3 tries so far were clean", worded right for one attempt or all of them.
fn clean_share(clean: u32, attempts: u32) -> String {
    match (clean, attempts) {
        (1, 1) => "your one try so far was clean".to_string(),
        (k, n) if k == n => format!("all {n} of your tries so far were clean"),
        (1, n) => format!("1 of your {n} tries so far was clean"),
        (k, n) => format!("{k} of your {n} tries so far were clean"),
    }
}

/// The plain-words reading of a technique: counts first, then the cause, then what was right.
pub fn diagnosis(c: &Catalog, s: &Skill) -> String {
    let e = &s.evidence;
    let spotted = recognition_line(s);
    if e.attempts == 0 {
        return spotted.trim().trim_end_matches('.').to_string();
    }
    // The technique's name heads the card this sits under, so the sentences say "this".
    let n = e.attempts;
    let tried = match n {
        1 => "once".to_string(),
        2 => "twice".to_string(),
        n => format!("{n} times"),
    };
    let mut out = match e.clean {
        0 => format!("You've tried this {tried} and haven't had a clean pass yet."),
        1 if n == 1 => "Your one try at this was a clean pass.".to_string(),
        k if k == n => format!("All {n} of your tries at this were clean passes."),
        k => format!("You've tried this {tried}, and {k} went cleanly."),
    };
    let missed = n - e.clean;
    if let Some(cause) = s.cause.filter(|_| missed > 0) {
        let k = s.cause_count(cause).min(missed);
        let you = cause.you();
        // With clean passes beside them, the misses are "the other" tries.
        let other = e.clean > 0;
        out += &match (other, missed, k == missed) {
            (false, 1, _) => format!(" That time, you {you}."),
            (true, 1, _) => format!(" In the other one, you {you}."),
            (false, 2, true) => format!(" Both times, you {you}."),
            (false, _, true) => format!(" Each time, you {you}."),
            (true, 2, true) => format!(" In the other two, you {you}."),
            (true, _, true) => format!(" In the other {missed}, you {you}."),
            (false, _, false) => format!(" In {k} of them, you {you}."),
            (true, _, false) => format!(" In {k} of the other {missed}, you {you}."),
        };
        if let Some(h) = s.history.iter().rev().find(|h| h.cause == Some(cause)) {
            out += &format!(
                " The latest was {} ({}).",
                c.problems()[h.problem].title,
                h.detail
            );
        }
        out += match cause {
            Cause::EdgeCases => " Most tests passed each time, so your approach is right.",
            Cause::TooSlow => " Each one passed, so you have the idea, and speed is what's left.",
            Cause::Forgetting => " You had it once, and it faded.",
            Cause::CantStart | Cause::WrongApproach => "",
        };
    } else {
        out += match s.trend {
            Some(Trend::Improving) => " Your recent attempts are cleaner than the earlier ones.",
            Some(Trend::Slipping) => " Your recent attempts are less clean than the earlier ones.",
            _ => "",
        };
    }
    if s.recent > 0 && s.recent < SURE_ATTEMPTS {
        let a = if s.recent == 1 { "attempt" } else { "attempts" };
        out += &format!(
            " After {} {a}, this is an early read and could still change.",
            s.recent
        );
    }
    out += &spotted;
    // UI copy never ends a block with a period.
    out.truncate(out.trim_end_matches('.').len());
    out
}

/// "a sliding window", "an in-place mutation". Titles starting with "u" read "you"
/// ("union find"), so only a, e, i and o take "an".
pub fn with_article(noun: &str) -> String {
    let an = noun.chars().next().is_some_and(|c| "aeioAEIO".contains(c));
    format!("{} {noun}", if an { "an" } else { "a" })
}

/// " In pattern checks, you spotted this 3 of 4 times.", or "" with no checks.
fn recognition_line(s: &Skill) -> String {
    let r = &s.checks;
    let n = r.right + r.missed;
    match (n, r.right) {
        (0, _) => String::new(),
        (1, 1) => " You spotted this pattern in your only pattern check so far.".into(),
        (1, _) => " You missed this pattern in your only pattern check so far.".into(),
        (n, k) if k == n => format!(" You spotted this pattern in all {n} of your pattern checks."),
        (n, 0) => format!(" You didn't spot this pattern in any of your {n} pattern checks."),
        (n, k) => format!(" You spotted this pattern in {k} of your {n} pattern checks."),
    }
}

const NOTE_MINUTES: u32 = 10;

fn actions(
    c: &Catalog,
    s: &Skill,
    note: Option<&std::path::PathBuf>,
    scored: &[Scored],
    steer: Option<&HabitStat>,
) -> Vec<Action> {
    let tech = &c.modules[s.module].techniques[s.technique].title;
    let e = &s.evidence;
    let act = |kind, p: &Problem, title: String, reason: String| Action {
        kind,
        problem: Some(p.order),
        note: None,
        reason,
        title,
        minutes: mins(target_of(p)).max(5) as u32,
    };
    let mut out = Vec::new();
    let reread = |reason: String| Action {
        kind: ActionKind::ReadNote,
        problem: None,
        note: note.map(|p| p.to_string_lossy().replace('\\', "/")),
        reason,
        title: format!("Re-read the {} note", mid_sentence(tech)),
        minutes: NOTE_MINUTES,
    };
    let coding_cause = matches!(s.cause, Some(Cause::CantStart | Cause::WrongApproach));
    if let (Some(m), Some(_), false) = (&s.checks.open_miss, note, coding_cause) {
        let p = &c.problems()[m.problem];
        let picked = if m.picked.is_empty() {
            "another pattern".to_string()
        } else {
            mid_sentence(&m.picked)
        };
        out.push(reread(format!(
            "In a pattern check you picked {picked} for {}, but it's {} problem, so the note is worth a read before the next one",
            p.title,
            with_article(&mid_sentence(tech))
        )));
    }
    match s.cause {
        Some(cause @ (Cause::CantStart | Cause::WrongApproach)) => {
            if let Some(path) = note {
                let why = if cause == Cause::CantStart {
                    format!(
                        "You got stuck before a test passed in {} of your {} attempts, so the note is worth a second read",
                        e.cant_start, e.attempts
                    )
                } else {
                    format!(
                        "In {} of your {} attempts you reached for a different approach than this one calls for",
                        e.wrong_approach, e.attempts
                    )
                };
                out.push(Action {
                    kind: ActionKind::ReadNote,
                    problem: None,
                    note: Some(path.to_string_lossy().replace('\\', "/")),
                    reason: why,
                    title: format!("Re-read the {} note", mid_sentence(tech)),
                    minutes: NOTE_MINUTES,
                });
            }
        }
        Some(Cause::EdgeCases) => {
            if let Some(x) = latest(scored, |x| x.label == Some(Cause::EdgeCases)) {
                out.push(act(
                    ActionKind::EdgeCaseRedo,
                    x.p,
                    format!("Edge-case drill: {}", x.p.title),
                    format!(
                        "Last time {} passed {} of {} tests, so list its edge cases before you code",
                        x.p.title, x.runs.best_passed, x.runs.best_total
                    ),
                ));
            }
        }
        Some(Cause::TooSlow) => {
            if let Some(x) = latest(scored, |x| x.label == Some(Cause::TooSlow)) {
                out.push(act(
                    ActionKind::TimedRep,
                    x.p,
                    format!("Timed rep: {}", x.p.title),
                    format!(
                        "{} took you {} minutes against a {}-minute target",
                        x.p.title,
                        mins(x.a.elapsed),
                        mins(target_of(x.p))
                    ),
                ));
            }
        }
        Some(Cause::Forgetting) => {
            if let Some(x) = latest(scored, |x| x.forgot) {
                out.push(act(
                    ActionKind::SpacedRedo,
                    x.p,
                    format!("Spaced redo: {}", x.p.title),
                    format!("{} slipped after you'd passed it cleanly before", x.p.title),
                ));
            }
        }
        None => {}
    }
    if let Some(&first) = s.unseen.first() {
        let p = &c.problems()[first];
        if s.warming_up() {
            out.push(act(
                ActionKind::Warmup,
                p,
                format!("Warm-up: {}", p.title),
                with_habit(
                    format!(
                        "Start with the easiest {} problem you haven't tried",
                        mid_sentence(tech)
                    ),
                    p,
                    steer,
                ),
            ));
        } else if s.cause.is_none() {
            out.push(act(
                ActionKind::Next,
                p,
                format!("Next: {}", p.title),
                with_habit(format!("It's next in {}", mid_sentence(tech)), p, steer),
            ));
        }
    }
    out
}

fn cap(s: &str) -> String {
    crate::reason::cap(s)
}

/// The suggested next step as a sentence to the learner.
fn next_step(a: &Action, tech: &str) -> String {
    // Problem actions are titled "Warm-up: Two Sum"; the sentence wants just the problem.
    let p = a
        .title
        .split_once(": ")
        .map_or(a.title.as_str(), |(_, t)| t);
    match a.kind {
        ActionKind::ReadNote => {
            format!("Rereading the {tech} note before your next try should help.")
        }
        // The sheet's button already says what's next, so these talk about this technique's next step.
        ActionKind::Warmup => {
            format!("When you come back to {tech}, {p} is the easiest one you haven't tried.")
        }
        ActionKind::EdgeCaseRedo => {
            format!("Before you try {p} again, list its edge cases, then code.")
        }
        ActionKind::TimedRep => {
            format!("When you come back to {tech}, redo {p} against the clock.")
        }
        ActionKind::SpacedRedo => format!(
            "When you come back to {tech}, redo {p}, since it slipped after an earlier clean pass."
        ),
        ActionKind::Next => format!("When you come back to {tech}, {p} is the one to try."),
    }
}

/// What one attempt changed for its technique, for the result sheet.
#[derive(Debug, Clone, PartialEq)]
pub struct Feedback {
    pub module: usize,
    pub technique: usize,
    pub before: Level,
    pub after: Level,
    pub trend: Option<Trend>,
    /// One or two sentences: the fact, then what it means or what comes next.
    pub text: String,
    /// It was a weak spot before this attempt and isn't now.
    pub cleared: bool,
    /// Still a weak spot after it.
    pub weak: bool,
}

/// Compares the skill model without and with attempt `id`.
pub fn feedback(
    c: &Catalog,
    events: &[Event],
    id: &str,
    now: Timestamp,
    tz: &TimeZone,
) -> Option<Feedback> {
    let target = |pid: &str| c.problem(pid).map_or(SignedDuration::ZERO, target_of);
    let p = c.problem(&events.iter().find(|e| e.attempt == id)?.problem)?;
    let attempts = schedule::attempts(events, target);
    let a = attempts
        .iter()
        .find(|a| a.id == id && a.outcome != Outcome::None)?;
    let before_ev: Vec<Event> = events.iter().filter(|e| e.attempt != id).cloned().collect();
    let model = |ev: &[Event]| {
        assess(
            c,
            ev,
            &schedule::compute(ev, target, |id| c.problem(id).map(|p| p.module), tz),
            now,
            tz,
        )
    };
    let (r0, r1) = (model(&before_ev), model(events));
    let (s0, s1) = (r0.of(p)?, r1.of(p)?);
    let tech = mid_sentence(&c.technique_of(p).title);
    let (before, after) = (s0.level(), s1.level());
    let cleared = s0.flagged() && !s1.flagged();
    let e = &s1.evidence;
    let mut text = if a.clean {
        if cleared {
            format!(
                "{} is no longer a weak spot, since {}.",
                cap(&tech),
                clean_share(e.clean, e.attempts)
            )
        } else if after > before {
            format!(
                "{} moved up to {}, and {}.",
                cap(&tech),
                after.word().to_lowercase(),
                clean_share(e.clean, e.attempts)
            )
        } else if s1.flagged() {
            format!(
                "That was a clean pass on a weak spot, and {} of your {} {tech} attempts {} clean now. It stays a weak spot until more of your recent attempts are clean too.",
                e.clean,
                e.attempts,
                if e.clean == 1 { "is" } else { "are" }
            )
        } else {
            format!(
                "That was a clean pass, and {tech} stays at {}.",
                after.word().to_lowercase()
            )
        }
    } else {
        // The sheet's own note already says how the run went, so this says what it means for the technique.
        let mut more = Vec::new();
        if let (Some(c0), Some(c1)) = (s0.cause, s1.cause)
            && c0 == c1
        {
            more.push(c1.still(&tech));
        }
        if let Some(next) = s1.actions.iter().find(|x| x.kind != ActionKind::Next) {
            more.push(next_step(next, &tech));
        }
        if more.is_empty() {
            more.push(if a.outcome == Outcome::Pass {
                format!("It counts toward learning {tech}, just not as a clean pass yet.")
            } else {
                format!("It counts as a miss on {tech} for now, and the next clean pass makes up for it.")
            });
        }
        more.join(" ")
    };
    text.truncate(text.trim_end_matches('.').len());
    Some(Feedback {
        module: p.module,
        technique: p.technique,
        before,
        after,
        trend: s1.trend,
        text,
        cleared,
        weak: s1.flagged(),
    })
}

#[cfg(test)]
mod tests {
    use std::collections::BTreeMap;

    use super::*;
    use crate::progress::mode;
    use crate::testutil::{chicago, good_catalog, steered_catalog};

    #[test]
    fn clean_share_reads_right_for_one_and_all() {
        assert_eq!(clean_share(1, 1), "your one try so far was clean");
        assert_eq!(clean_share(3, 3), "all 3 of your tries so far were clean");
        assert_eq!(clean_share(1, 4), "1 of your 4 tries so far was clean");
        assert_eq!(clean_share(2, 5), "2 of your 5 tries so far were clean");
    }

    fn at(day: i8, hour: i8) -> Timestamp {
        jiff::civil::date(2026, 10, day)
            .at(hour, 0, 0, 0)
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

    /// (minute offset, kind, data)
    type Step<'a> = (i64, &'a str, &'a [(&'a str, &'a str)]);

    fn att(p: &str, id: &str, start: Timestamp, steps: &[Step]) -> Vec<Event> {
        let mut out = vec![ev(start, kind::OPENED, p, id, &[])];
        for (m, k, d) in steps {
            let t = start + SignedDuration::from_mins(*m);
            let mut data: Vec<(&str, &str)> = d.to_vec();
            let ms = (m * 60_000).to_string();
            if *k == kind::PASSED {
                data.push(("elapsed_ms", ms.as_str()));
            }
            out.push(ev(t, k, p, id, &data));
        }
        out
    }

    fn report(events: &[Event], now: Timestamp) -> (Catalog, Report) {
        let c = good_catalog();
        let target = |id: &str| c.problem(id).map_or(SignedDuration::ZERO, target_of);
        let states = schedule::compute(events, target, |_| None, &chicago());
        let r = assess(&c, events, &states, now, &chicago());
        (c, r)
    }

    // technique "one" of module alpha holds p-one (easy, 15m) and p-two (medium, 20m)
    fn one(r: &Report) -> &Skill {
        r.get(0, 0).unwrap()
    }

    const RUN0: &[(&str, &str)] = &[("passed", "0"), ("total", "8")];
    const RUN7: &[(&str, &str)] = &[("passed", "7"), ("total", "8")];
    const RUN2: &[(&str, &str)] = &[("passed", "2"), ("total", "8")];
    const RUN8: &[(&str, &str)] = &[("passed", "8"), ("total", "8")];

    #[test]
    fn no_history_is_unmeasured() {
        let (_, r) = report(&[], at(20, 12));
        let s = one(&r);
        assert_eq!(
            (s.mastery, s.confidence, s.cause, s.trend),
            (0.0, 0.0, None, None)
        );
        assert_eq!(s.actions[0].kind, ActionKind::Next);
        assert!(!s.weak());
    }

    fn check(t: Timestamp, p: &str, result: &str) -> Event {
        let mut e = ev(t, kind::PATTERN_CHECK, p, "", &[("result", result)]);
        if result == "missed" {
            e.data.insert("picked".into(), "Sliding Window".into());
        }
        e
    }

    #[test]
    fn a_missed_pattern_check_puts_the_note_first_until_it_lands() {
        let (c, r) = report(&[check(at(1, 10), "p-one", "missed")], at(2, 12));
        let s = one(&r);
        assert_eq!((s.checks.right, s.checks.missed), (0, 1));
        assert_eq!(s.actions[0].kind, ActionKind::ReadNote);
        assert!(s.actions[0].note.is_some());
        let title = &c.problem("p-one").unwrap().title;
        assert!(
            s.actions[0].reason.starts_with(&format!(
                "In a pattern check you picked sliding window for {title}, but it's a"
            )),
            "{}",
            s.actions[0].reason
        );
        assert!(!s.actions[0].reason.ends_with('.'));
        // Recognition is not mastery: a check alone moves neither.
        assert_eq!((s.mastery, s.evidence.attempts), (0.0, 0));
        assert_eq!(
            s.diagnosis,
            "You missed this pattern in your only pattern check so far"
        );

        // A right answer later closes the miss.
        let events = [
            check(at(1, 10), "p-one", "missed"),
            check(at(1, 11), "p-two", "right"),
        ];
        let (_, r) = report(&events, at(2, 12));
        let s = one(&r);
        assert_eq!(s.checks.open_miss, None);
        assert_eq!(s.actions[0].kind, ActionKind::Next);
        assert_eq!(
            s.diagnosis,
            "You spotted this pattern in 1 of your 2 pattern checks"
        );

        // So does a pass of one of its problems, even one that took a hint.
        let events = [
            vec![check(at(1, 10), "p-one", "missed")],
            att(
                "p-one",
                "a1",
                at(1, 11),
                &[(5, kind::TEST_RUN, RUN8), (6, kind::PASSED, &[])],
            ),
        ]
        .concat();
        let (_, r) = report(&events, at(2, 12));
        let s = one(&r);
        assert_eq!(s.checks.open_miss, None);
        assert_ne!(s.actions[0].kind, ActionKind::ReadNote);
        assert!(
            s.diagnosis
                .ends_with("You missed this pattern in your only pattern check so far"),
            "{}",
            s.diagnosis
        );
        let events = [
            vec![check(at(1, 10), "p-one", "missed")],
            att(
                "p-one",
                "a1",
                at(1, 11),
                &[
                    (2, kind::HINT_REVEALED, &[]),
                    (5, kind::TEST_RUN, RUN8),
                    (6, kind::PASSED, &[]),
                ],
            ),
        ]
        .concat();
        let (_, r) = report(&events, at(2, 12));
        assert_eq!(one(&r).checks.open_miss, None);
    }

    #[test]
    fn pattern_checks_are_not_attempts() {
        let events = [check(at(1, 10), "p-one", "right")];
        let target = |_: &str| SignedDuration::from_mins(20);
        assert!(schedule::attempts(&events, target).is_empty());
    }

    #[test]
    fn gave_up_without_runs_is_cant_start() {
        let events = [
            att("p-one", "a1", at(1, 10), &[(5, kind::GAVE_UP, &[])]),
            att(
                "p-two",
                "a2",
                at(2, 10),
                &[(3, kind::TEST_RUN, RUN0), (6, kind::GAVE_UP, &[])],
            ),
        ]
        .concat();
        let (_, r) = report(&events, at(3, 12));
        let s = one(&r);
        assert_eq!(s.cause, Some(Cause::CantStart));
        assert_eq!(s.evidence.cant_start, 2);
        assert!(s.weak());
        assert_eq!(s.actions[0].kind, ActionKind::ReadNote);
        assert!(
            s.actions[0]
                .reason
                .contains("stuck before a test passed in 2 of your 2 attempts"),
            "{}",
            s.actions[0].reason
        );
    }

    #[test]
    fn near_miss_fails_are_edge_cases() {
        let events = [
            att(
                "p-one",
                "a1",
                at(1, 10),
                &[(9, kind::TEST_RUN, RUN7), (10, kind::GAVE_UP, &[])],
            ),
            att(
                "p-two",
                "a2",
                at(2, 10),
                &[(9, kind::TEST_RUN, RUN7), (12, kind::GAVE_UP, &[])],
            ),
        ]
        .concat();
        let (c, r) = report(&events, at(3, 12));
        let s = one(&r);
        assert_eq!(s.cause, Some(Cause::EdgeCases));
        let a = &s.actions[0];
        assert_eq!(a.kind, ActionKind::EdgeCaseRedo);
        assert_eq!(c.problems()[a.problem.unwrap()].id, "p-two");
        assert!(a.reason.contains("7 of 8 tests"), "{}", a.reason);
    }

    #[test]
    fn hints_and_low_pass_rate_are_wrong_approach() {
        let events = [
            att(
                "p-one",
                "a1",
                at(1, 10),
                &[(3, kind::HINT_REVEALED, &[]), (8, kind::PASSED, &[])],
            ),
            att(
                "p-two",
                "a2",
                at(2, 10),
                &[(20, kind::TEST_RUN, RUN2), (25, kind::GAVE_UP, &[])],
            ),
        ]
        .concat();
        let (_, r) = report(&events, at(3, 12));
        let s = one(&r);
        assert_eq!(s.cause, Some(Cause::WrongApproach));
        assert_eq!((s.evidence.wrong_approach, s.evidence.hinted), (2, 1));
        assert_eq!(s.actions[0].kind, ActionKind::ReadNote);
    }

    #[test]
    fn passes_over_target_are_too_slow() {
        // p-one's target is 15 min, p-two's 20.
        let events = [
            att(
                "p-one",
                "a1",
                at(1, 10),
                &[(10, kind::TEST_RUN, RUN8), (30, kind::PASSED, &[])],
            ),
            att("p-two", "a2", at(2, 10), &[(40, kind::PASSED, &[])]),
        ]
        .concat();
        let (c, r) = report(&events, at(3, 12));
        let s = one(&r);
        assert_eq!(s.cause, Some(Cause::TooSlow), "mastery {}", s.mastery);
        let a = &s.actions[0];
        assert_eq!(a.kind, ActionKind::TimedRep);
        assert_eq!(c.problems()[a.problem.unwrap()].id, "p-two");
        assert!(
            a.reason
                .contains("took you 40 minutes against a 20-minute target"),
            "{}",
            a.reason
        );
    }

    #[test]
    fn failing_a_passed_problem_later_is_forgetting() {
        let events = [
            att("p-one", "a1", at(1, 10), &[(5, kind::PASSED, &[])]),
            att(
                "p-one",
                "a2",
                at(8, 10),
                &[(10, kind::TEST_RUN, RUN2), (12, kind::GAVE_UP, &[])],
            ),
            att(
                "p-one",
                "a3",
                at(9, 10),
                &[(10, kind::TEST_RUN, RUN0), (11, kind::GAVE_UP, &[])],
            ),
        ]
        .concat();
        let (c, r) = report(&events, at(10, 12));
        let s = one(&r);
        assert_eq!(s.evidence.forgot, 2);
        assert_eq!(s.cause, Some(Cause::Forgetting));
        assert_eq!(s.actions[0].kind, ActionKind::SpacedRedo);
        assert_eq!(c.problems()[s.actions[0].problem.unwrap()].id, "p-one");
    }

    #[test]
    fn clean_history_is_strong_and_confident() {
        let events: Vec<Event> = (1..=6)
            .flat_map(|d| {
                att(
                    if d % 2 == 0 { "p-one" } else { "p-two" },
                    &format!("a{d}"),
                    at(d, 10),
                    &[(5, kind::PASSED, &[])],
                )
            })
            .collect();
        let (_, r) = report(&events, at(7, 12));
        let s = one(&r);
        assert!(s.mastery > WEAK_MASTERY && s.confidence > 0.6, "{s:?}");
        assert_eq!((s.cause, s.trend), (None, Some(Trend::Flat)));
        assert!(s.need() < 0.25);
    }

    #[test]
    fn recent_evidence_outweighs_old_and_trend_follows() {
        let old_fails: Vec<Event> = (1..=3)
            .flat_map(|d| {
                att(
                    "p-one",
                    &format!("f{d}"),
                    at(d, 10),
                    &[(5, kind::GAVE_UP, &[])],
                )
            })
            .collect();
        let new_passes: Vec<Event> = (27..=29)
            .flat_map(|d| {
                att(
                    "p-two",
                    &format!("p{d}"),
                    at(d, 10),
                    &[(5, kind::PASSED, &[])],
                )
            })
            .collect();
        let (_, r) = report(&[old_fails, new_passes].concat(), at(30, 12));
        let s = one(&r);
        assert_eq!(s.trend, Some(Trend::Improving));
        assert!(s.mastery > 0.5, "recent passes dominate: {}", s.mastery);
    }

    #[test]
    fn low_confidence_warms_up_easier_first() {
        // One hinted pass on the medium problem: p-one (easy) comes next as a warm-up.
        let events = att(
            "p-two",
            "a1",
            at(1, 10),
            &[(2, kind::HINT_REVEALED, &[]), (9, kind::PASSED, &[])],
        );
        let (c, r) = report(&events, at(2, 12));
        let s = one(&r);
        assert!(s.warming_up());
        let w = s
            .actions
            .iter()
            .find(|a| a.kind == ActionKind::Warmup)
            .unwrap();
        assert_eq!(c.problems()[w.problem.unwrap()].id, "p-one");
    }

    #[test]
    fn classify_table() {
        let t = SignedDuration::from_mins(20);
        let base = crate::testutil::attempt("p", Outcome::Pass);
        let runs = |runs, best_passed, best_total| Runs {
            runs,
            best_passed,
            best_total,
        };
        let cases = [
            (Outcome::Fail, 0, 0, runs(0, 0, 0), Some(Cause::CantStart)),
            (Outcome::Fail, 0, 30, runs(2, 0, 5), Some(Cause::CantStart)),
            (Outcome::Fail, 0, 30, runs(2, 4, 5), Some(Cause::EdgeCases)),
            (
                Outcome::Fail,
                0,
                30,
                runs(2, 1, 5),
                Some(Cause::WrongApproach),
            ),
            (
                Outcome::Pass,
                1,
                5,
                runs(1, 5, 5),
                Some(Cause::WrongApproach),
            ),
            (Outcome::Pass, 0, 25, runs(1, 5, 5), Some(Cause::TooSlow)),
            (Outcome::Pass, 0, 5, runs(1, 5, 5), None),
        ];
        for (outcome, hints, m, r, want) in cases {
            let a = Attempt {
                outcome,
                hints,
                elapsed: SignedDuration::from_mins(m),
                ..base.clone()
            };
            assert_eq!(
                classify(&a, t, r),
                want,
                "{outcome:?} hints={hints} {m}m {r:?}"
            );
        }
    }

    #[test]
    fn levels_sureness_and_first_reads() {
        assert_eq!(Level::of(0.0, 0), Level::New);
        assert_eq!(Level::of(0.2, 3), Level::Shaky);
        assert_eq!(Level::of(0.5, 3), Level::Building);
        assert_eq!(Level::of(0.7, 3), Level::Solid);
        assert_eq!(Level::of(0.9, 3), Level::Strong);
        assert_eq!(
            [0, 1, 3, 4, 5, 6].map(Sureness::of),
            [
                Sureness::None,
                Sureness::FirstRead,
                Sureness::FirstRead,
                Sureness::FairlySure,
                Sureness::FairlySure,
                Sureness::Sure
            ]
        );
        // Two near misses: weak, with a cause, but only a first read.
        let events = [
            att(
                "p-one",
                "a1",
                at(1, 10),
                &[(9, kind::TEST_RUN, RUN7), (10, kind::GAVE_UP, &[])],
            ),
            att(
                "p-two",
                "a2",
                at(2, 10),
                &[(9, kind::TEST_RUN, RUN7), (12, kind::GAVE_UP, &[])],
            ),
        ]
        .concat();
        let (_, r) = report(&events, at(3, 12));
        let s = one(&r);
        assert!(s.weak() && !s.flagged() && s.watch());
        assert!(
            s.diagnosis
                .ends_with("After 2 attempts, this is an early read and could still change"),
            "{}",
            s.diagnosis
        );
        assert!(
            s.diagnosis.starts_with(
                "You've tried this twice and haven't had a clean pass yet. Both times, you had the idea but missed edge cases."
            ),
            "{}",
            s.diagnosis
        );
        assert!(
            s.diagnosis
                .contains("The latest was P Two (passed 7 of 8 tests)."),
            "{}",
            s.diagnosis
        );
        for banned in [
            "struggle",
            "bad at",
            "weak at",
            "unfortunately",
            "only",
            "!",
        ] {
            assert!(
                !s.diagnosis.to_lowercase().contains(banned),
                "{banned}: {}",
                s.diagnosis
            );
        }
    }

    #[test]
    fn four_recent_misses_flag_a_weak_spot_with_history() {
        let events: Vec<Event> = (1..=4)
            .flat_map(|d| {
                att(
                    "p-two",
                    &format!("m{d}"),
                    at(d, 10),
                    &[(9, kind::TEST_RUN, RUN7), (10, kind::GAVE_UP, &[])],
                )
            })
            .chain(att("p-one", "c1", at(5, 10), &[(5, kind::PASSED, &[])]))
            .collect();
        let (c, r) = report(&events, at(6, 12));
        let s = one(&r);
        assert!(s.flagged() && !s.watch());
        assert_eq!((s.recent, s.sureness()), (5, Sureness::FairlySure));
        assert_eq!(s.history.len(), 5);
        assert_eq!(s.history[0].mark, Mark::Missed);
        assert_eq!(s.history[0].cause, Some(Cause::EdgeCases));
        assert_eq!(s.history[4].mark, Mark::Clean);
        assert_eq!(c.problems()[s.history[4].problem].id, "p-one");
        assert_eq!(s.clean_per_week.iter().sum::<u32>(), 1);
        assert_eq!(
            s.clean_per_week[WEEKS - 1],
            1,
            "this week's clean pass is last"
        );
        assert!(
            s.evidence_line()
                .starts_with("4 of 5 attempts not clean, 4 failed on edge cases"),
            "{}",
            s.evidence_line()
        );
        let a = &s.actions[0];
        assert_eq!(a.title, "Edge-case drill: P Two");
        assert!(a.minutes >= 5);
        // Old attempts drop out of the recent window.
        let (_, later) = report(&events, at(6, 12) + SignedDuration::from_hours(24 * 60));
        assert_eq!(one(&later).recent, 0);
    }

    #[test]
    fn feedback_compares_before_and_after_an_attempt() {
        let mut events: Vec<Event> = (1..=4)
            .flat_map(|d| {
                att(
                    "p-two",
                    &format!("m{d}"),
                    at(d, 10),
                    &[(9, kind::TEST_RUN, RUN7), (10, kind::GAVE_UP, &[])],
                )
            })
            .collect();
        events.extend(att(
            "p-two",
            "miss",
            at(5, 10),
            &[(9, kind::TEST_RUN, RUN7), (10, kind::GAVE_UP, &[])],
        ));
        let c = good_catalog();
        let f = feedback(&c, &events, "miss", at(6, 12), &chicago()).unwrap();
        assert!(
            f.text
                .starts_with("Edge cases are still what trip you up most on one."),
            "{}",
            f.text
        );
        assert!(
            f.text
                .ends_with("Before you try P Two again, list its edge cases, then code"),
            "{}",
            f.text
        );
        assert!(f.weak && !f.cleared);
        events.extend(att("p-one", "win", at(6, 10), &[(5, kind::PASSED, &[])]));
        let f = feedback(&c, &events, "win", at(6, 12), &chicago()).unwrap();
        assert!(f.after >= f.before);
        assert!(!f.text.contains("Next,"), "{}", f.text);
        assert!(feedback(&c, &events, "nope", at(6, 12), &chicago()).is_none());
    }

    #[test]
    fn best_run_wins() {
        let events = [
            ev(at(1, 10), kind::TEST_RUN, "p", "x", RUN2),
            ev(at(1, 11), kind::TEST_RUN, "p", "x", RUN7),
            ev(at(1, 12), kind::TEST_RUN, "p", "x", RUN0),
        ];
        assert_eq!(
            runs_by_attempt(&events)["x"],
            Runs {
                runs: 3,
                best_passed: 7,
                best_total: 8
            }
        );
    }

    fn missed_empty(t: Timestamp) -> Vec<Event> {
        ["two-sum", "p-three"]
            .iter()
            .enumerate()
            .map(|(i, p)| {
                ev(
                    t,
                    kind::TESTS_FAILED,
                    p,
                    &format!("a{i}"),
                    &[("via", "run"), ("tests", "test_empty_list:wrong")],
                )
            })
            .collect()
    }

    #[test]
    fn new_problems_lean_toward_the_case_you_keep_missing() {
        let c = steered_catalog();
        let now = at(14, 12);
        let order = |events: &[Event]| {
            let r = assess(&c, events, &HashMap::new(), now, &chicago());
            let s = r.get(0, 0).unwrap().clone();
            (c.problems()[s.unseen[0]].id.clone(), s.actions)
        };
        assert_eq!(order(&[]).0, "p-one");
        let (first, actions) = order(&missed_empty(at(13, 12)));
        assert_eq!(first, "p-two");
        assert!(
            actions[0]
                .reason
                .ends_with("it tests an empty input, a case you missed in 2 problems this week"),
            "{}",
            actions[0].reason
        );
    }
}
