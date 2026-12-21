//! The personalized planner: a day-by-day plan from today to the interview date (or
//! four weeks), built from the learner's history, skill model, availability windows,
//! daily budget, pace and target companies.
//!
//! It simulates the review ladder forward: every planned review is assumed to pass
//! cleanly and climbs a rung, every new problem lands on the 1-day rung. Each day
//! fills, in order: due reviews (most overdue first), a mock interview when one is
//! due, a check-in, new problems (one technique at a time from the mastery queue: focus
//! topics weakest first, then what dream companies lean on, then reading order; inside an
//! interview's prep window, its list, as triage splits it, instead), then outside prep at most
//! one unseen check on a technique at the gate and one problem for a technique that reads
//! Solid short of it, one targeted drill from the skill model, keep-sharp drills on days
//! with nothing new, then outside prep about once a week a bank problem from a dream
//! company's list. Load never passes the budget; whatever does not fit rolls to
//! the next day. The plan is recomputed from the real history every time, so a missed
//! day simply moves its work forward.
//! Same inputs, same plan: no randomness and every sort has a total order.

use std::cmp::Reverse;
use std::collections::{BTreeMap, HashMap, HashSet, VecDeque};

use jiff::civil::{Date, Weekday};
use jiff::tz::TimeZone;
use jiff::{SignedDuration, Timestamp, ToSpan};
use serde::{Deserialize, Serialize};

use crate::catalog::{Catalog, Difficulty, Problem, bank_map};
use crate::job::{Job, holds_back};
use crate::mastery::{self, Stage};
use crate::mistakes::HabitStat;
use crate::progress::{Event, kind, mode};
use crate::reason::{self, Facts, and_list};
use crate::schedule::{self, Attempt, Outcome, RUNGS, State, Status, local_day};
use crate::skills::{self, ActionKind, Cause, Level, Report, Skill};
use crate::{checkpoint, interview, session};

/// Plan length when there is no interview date.
pub const DEFAULT_DAYS: i64 = 28;
/// Plans stop here however far away the interview is; the plan is rebuilt daily anyway.
pub const MAX_DAYS: i64 = 182;
/// Added to a measured weak spot's priority so weaknesses lead new work.
const WEAK_BONUS: f64 = 0.5;
/// The last days before the interview introduce nothing new.
const REVIEW_ONLY_DAYS: i64 = 2;
/// Kept free of reviews each day (outside the review-only days) so a new problem always
/// fits; a backlog then clears over a few more days instead of crowding out new work.
const NEW_RESERVE_MINUTES: u32 = 25;
/// Days shorter than this can't hold a review and a new problem, so they take turns: a day
/// after one without new work keeps room for a new problem, and its reviews wait a day.
const NEW_RESERVE_MIN_CAP: u32 = 45;
/// On those short days, reviews overdue by more than this many days take the day back.
const SHORT_DAY_SLIP_DAYS: i64 = 2;
/// On an interview day with a known time: at most this much review, ending this long before it.
const WARMUP_MINUTES: u32 = 20;
const WARMUP_GAP_MINUTES: u32 = 60;
const REVIEW_SHARE: f64 = 0.6;
const MIN_ITEM_MINUTES: u32 = 5;
const NOTE_MINUTES: u32 = 10;
const CHECKPOINT_MINUTES: u32 = 30;
const CHECKPOINT_GAP_DAYS: i64 = 7;
const BREAK_MINUTES: u32 = 10;
/// Problems started before mock interviews are worth it.
const MOCK_MIN_SEEN: usize = 8;
const MOCK_EVERY_DAYS: i64 = 7;
/// A mock for an interview with a named company lands this many days before it.
const COMPANY_MOCK_DAYS: i64 = 3;
/// Relevance of a focus topic's techniques: as much as the technique a target company leans on most.
const FOCUS_RELEVANCE: f64 = 1.0;
/// How much more the next interview's company set counts than other targets.
const NEXT_COMPANY_WEIGHT: usize = 2;
const MOCK_EVERY_DAYS_NEAR: i64 = 3;
/// Days before an interview with a company when new work comes only from that company's list.
const PREP_DAYS: i64 = 21;
const NEAR_DAYS: i64 = 14;
/// Days ahead at which the interview starts weighting company relevance up.
const PROXIMITY_DAYS: f64 = 60.0;
const KEEP_SHARP_PER_DAY: usize = 2;
/// Days before another unseen check after a failed one.
const CHECK_RETRY_DAYS: i64 = 3;
/// Days between new problems for a technique that reads Solid but is short of the gate.
const REINFORCE_GAP_DAYS: i64 = 3;
/// Days between dream-company bank problems, counted from the last bank attempt.
const BANK_GAP_DAYS: i64 = 7;
const KEEP_SHARP_REST_DAYS: i64 = 3;
/// New problems a depth topic is budgeted in triage.
const PROBLEMS_PER_DEPTH: usize = 3;
const MAX_DEPTH_TOPICS: usize = 6;
const ORDER_WEIGHT: f64 = 0.3;
const MIN_PACE_SAMPLES: usize = 2;
const MIN_HOUR_SAMPLES: usize = 3;
const DEFAULT_HOUR: u32 = 19;
const SLACK_MINUTES: u32 = 30;
const DAY_MINUTES: u32 = 24 * 60;

/// One interview: a date and, optionally, a company (a playlist slug).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Interview {
    /// YYYY-MM-DD.
    pub date: String,
    #[serde(default)]
    pub company: Option<String>,
    /// `HH:MM` local start, when known: the day then gets a short warm-up before it.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub time: Option<String>,
    /// The company's display name; filled in on the plan, ignored in settings.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub name: Option<String>,
}

/// Settings the planner reads. Field names match the Worker's `/api/me` settings, so
/// the client can pass those through unchanged; unknown fields are ignored.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct Settings {
    /// YYYY-MM-DD.
    pub interview_date: Option<String>,
    /// Every interview. When empty, `interview_date` stands in as one with no company.
    pub interviews: Vec<Interview>,
    /// Company slugs: a playlist id without its `NNN_` prefix, e.g. `google`.
    pub target_companies: Vec<String>,
    /// Module ids the learner asked to focus on, e.g. `graphs`.
    pub focus_topics: Vec<String>,
    pub new_per_day: u32,
    pub daily_minutes: u32,
    pub session_minutes: u32,
    pub availability: Vec<Window>,
    /// YYYY-MM-DD dates with no practice.
    pub days_off: Vec<String>,
    /// Budget on Saturdays and Sundays; `daily_minutes` when unset.
    pub weekend_minutes: Option<u32>,
    /// One-day budget overrides, `YYYY-MM-DD` to minutes ("Shorter day").
    pub day_minutes: BTreeMap<String, u32>,
    /// Sessions the learner dragged to another window or day.
    pub moves: Vec<Move>,
    /// Times the learner is busy in their own calendar; no session overlaps one.
    pub busy: Vec<Busy>,
    /// The job answer from onboarding (the account's `goal`).
    pub job: Option<Job>,
}

impl Default for Settings {
    fn default() -> Settings {
        Settings {
            interview_date: None,
            interviews: Vec::new(),
            target_companies: Vec::new(),
            focus_topics: Vec::new(),
            new_per_day: 3,
            daily_minutes: 60,
            session_minutes: 45,
            availability: Vec::new(),
            days_off: Vec::new(),
            weekend_minutes: None,
            day_minutes: BTreeMap::new(),
            moves: Vec::new(),
            busy: Vec::new(),
            job: None,
        }
    }
}

impl Settings {
    /// Folds `interview_date` into `interviews`, points `interview_date` at the nearest
    /// interview after today (else today's, else the latest once all have passed), and adds
    /// the company of each interview from today on to the targets. Safe to apply twice.
    pub fn resolved(&self, today: Date) -> Settings {
        let mut s = self.clone();
        if s.interviews.is_empty()
            && let Some(d) = &s.interview_date
        {
            s.interviews.push(Interview {
                date: d.clone(),
                company: None,
                time: None,
                name: None,
            });
        }
        s.interviews.sort_by(|a, b| a.date.cmp(&b.date));
        let today_s = today.to_string();
        // Today's interview is still a target, but the plan paces toward the next one.
        let next = s
            .interviews
            .iter()
            .find(|i| i.date > today_s)
            .or_else(|| s.interviews.iter().find(|i| i.date == today_s));
        if let Some(n) = next.or(s.interviews.last()) {
            s.interview_date = Some(n.date.clone());
        }
        let wanted: Vec<String> = s
            .interviews
            .iter()
            .filter(|i| i.date >= today_s)
            .filter_map(|i| i.company.clone())
            .collect();
        for c in wanted {
            if !s.target_companies.contains(&c) {
                s.target_companies.push(c);
            }
        }
        s
    }

    /// The budget for a date before one-day overrides.
    pub fn budget_on(&self, day: Date) -> u32 {
        let weekend = day.weekday().to_monday_zero_offset() >= 5;
        match (weekend, self.weekend_minutes) {
            (true, Some(m)) => m,
            _ => self.daily_minutes,
        }
    }
}

/// Practice time moved from one slot to another: `minutes` starting at `from_start` on
/// `from` now happen at `to_start` on `to`. The planner refills both days, so the moved
/// block holds whatever is due on its new day.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Move {
    pub from: String,
    pub from_start: String,
    pub to: String,
    pub to_start: String,
    pub minutes: u32,
}

/// A busy block from the learner's calendar, UTC milliseconds, `[start_ms, end_ms)`.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub struct Busy {
    pub start_ms: i64,
    pub end_ms: i64,
}

/// The minutes of `day` (local) that `busy` covers. A block whose time can't be read
/// covers the whole day: unknown time is busy, never free.
fn busy_on(day: Date, busy: &[Busy], tz: &TimeZone) -> Vec<(u32, u32)> {
    let local = |ms: i64| {
        Timestamp::from_millisecond(ms)
            .ok()
            .map(|t| t.to_zoned(tz.clone()))
    };
    let minute = |z: &jiff::Zoned| z.hour() as u32 * 60 + z.minute() as u32;
    let mut out = Vec::new();
    for b in busy.iter().filter(|b| b.end_ms > b.start_ms) {
        let (Some(s), Some(e)) = (local(b.start_ms), local(b.end_ms)) else {
            return vec![(0, DAY_MINUTES)];
        };
        if s.date() > day || e.date() < day {
            continue;
        }
        let from = if s.date() < day { 0 } else { minute(&s) };
        let to = if e.date() > day {
            DAY_MINUTES
        } else {
            // A block ending at 10:00:30 still covers the 10:00 minute.
            minute(&e) + u32::from(e.second() > 0 || e.subsec_nanosecond() > 0)
        };
        if from < to {
            out.push((from, to));
        }
    }
    out
}

/// A window on one date, `HH:MM` to `HH:MM`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Span {
    pub start: String,
    pub end: String,
}

pub fn hhmm(m: u32) -> String {
    format!("{:02}:{:02}", m / 60, m % 60)
}

/// A weekly practice window, e.g. `{"days": ["mon","tue"], "start": "19:00", "end": "20:30"}`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Window {
    pub days: Vec<String>,
    pub start: String,
    /// `24:00` is allowed; windows never cross midnight.
    pub end: String,
}

pub const WEEKDAYS: [&str; 7] = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];

/// Minutes after midnight of `HH:MM`; `24:00` only when `end`.
pub fn parse_hhmm(s: &str, end: bool) -> Option<u32> {
    let (h, m) = s.split_once(':')?;
    if h.len() != 2 || m.len() != 2 {
        return None;
    }
    let (h, m): (u32, u32) = (h.parse().ok()?, m.parse().ok()?);
    let v = h * 60 + m;
    (m < 60 && (h < 24 || (end && v == DAY_MINUTES))).then_some(v)
}

/// Checks windows the way the planner reads them; the Worker validates with this too.
pub fn validate_windows(ws: &[Window]) -> Result<(), String> {
    for w in ws {
        if w.days.is_empty() || !w.days.iter().all(|d| WEEKDAYS.contains(&d.as_str())) {
            return Err(format!("availability days must be some of {WEEKDAYS:?}"));
        }
        let (Some(s), Some(e)) = (parse_hhmm(&w.start, false), parse_hhmm(&w.end, true)) else {
            return Err("availability times must be HH:MM".to_string());
        };
        if s >= e {
            return Err("availability start must be before end".to_string());
        }
    }
    Ok(())
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ItemKind {
    Review,
    New,
    Drill,
    Note,
    Mock,
    Checkpoint,
}

/// The reason tag an item wears: the same hold colours as Today's queue.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Tag {
    #[default]
    Review,
    /// A weak spot measured on at least `skills::SURE_ATTEMPTS` recent attempts.
    Weak,
    New,
    Progress,
    Sharp,
    Mock,
    Check,
    /// An unseen check problem, shown without its technique.
    Unseen,
}

/// A short "why this one" phrase with a Lucide icon name, for Today's next-up.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Chip {
    pub icon: String,
    pub text: String,
}

fn chip(icon: &str, text: String) -> Chip {
    Chip {
        icon: icon.into(),
        text,
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct PlanItem {
    pub kind: ItemKind,
    #[serde(default)]
    pub tag: Tag,
    /// Problem id for review, new and drill items.
    pub problem: Option<String>,
    pub title: String,
    pub technique: Option<String>,
    pub minutes: u32,
    /// One short sentence on why this item is here.
    pub reason: String,
    /// Note path (relative to the content root) for note items.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub note: Option<String>,
    /// Up to three short reasons, most specific first.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub chips: Vec<Chip>,
    /// An unseen check: the UI hides `technique` and opens the workspace with the topic hidden.
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub check: bool,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Session {
    /// `YYYY-MM-DD-N`, stable for a given day and slot so calendar updates replace it.
    pub id: String,
    pub start_ms: i64,
    pub end_ms: i64,
    pub minutes: u32,
    pub title: String,
    pub items: Vec<PlanItem>,
    /// The date this block was dragged from.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub moved_from: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Day {
    pub date: String,
    pub weekday: String,
    /// No windows, a day off, or nothing left in today's windows.
    pub rest: bool,
    pub minutes: u32,
    pub sessions: Vec<Session>,
    /// The day's budget (0 on a day off).
    #[serde(default)]
    pub cap: u32,
    #[serde(default)]
    pub off: bool,
    /// The whole day's practice windows, moves applied (today's are not trimmed to now).
    #[serde(default)]
    pub windows: Vec<Span>,
}

/// The retired per-technique goal; `Plan.forecast` is always empty.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Coverage {
    pub module: String,
    pub technique: String,
    pub title: String,
    pub module_title: String,
    /// Target companies whose playlists lean on this technique.
    pub companies: Vec<String>,
    pub goal: usize,
    pub started_now: usize,
    /// Started problems already on the mastered rung.
    #[serde(default)]
    pub mastered_now: usize,
    pub projected: usize,
    /// `on_track`, `behind` (short at the interview date) or `open` (short at the end of a
    /// plan with no date, which keeps going after it).
    pub status: String,
    pub behind_by: usize,
    pub mastery: f64,
    pub confidence: f64,
    pub cause: Option<Cause>,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct Pace {
    /// Median clean-or-not pass time per difficulty, seconds.
    pub median_secs: BTreeMap<String, i64>,
    /// Your time over the default target per difficulty; 1.0 without enough samples.
    pub speed: BTreeMap<String, f64>,
    /// Minutes the plan budgets for a new problem per difficulty.
    pub new_minutes: BTreeMap<String, u32>,
    /// Local hour you pass most problems in, with at least 3 passes.
    pub best_hour: Option<u32>,
    /// Median minutes for a review (a pass on a problem passed before).
    #[serde(default)]
    pub review_minutes: Option<u32>,
    /// Passes the medians come from.
    #[serde(default)]
    pub sample: usize,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct Summary {
    pub days_left: Option<i64>,
    pub sessions: usize,
    pub minutes: u32,
    pub reviews: usize,
    pub new: usize,
    pub drills: usize,
    pub mocks: usize,
    pub checkpoints: usize,
    /// Always true and `behind` always empty since goals per technique gave way to
    /// mastery; kept until the web app stops reading them.
    pub on_track: bool,
    pub behind: Vec<String>,
    pub headline: String,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct Plan {
    pub version: u32,
    pub generated_ms: i64,
    pub tz: String,
    pub start: String,
    /// Last planned day, inclusive.
    pub end: String,
    pub interview_date: Option<String>,
    /// Today's and later interviews, soonest first, for flags on the chart and calendar.
    #[serde(default)]
    pub interviews: Vec<Interview>,
    pub pace: Pace,
    pub days: Vec<Day>,
    /// Always empty: goals per technique gave way to `mastering`. Kept until the web
    /// app stops reading it.
    #[serde(default)]
    pub forecast: Vec<Coverage>,
    pub summary: Summary,
    /// What changed since the last plan, newest first; the UI shows the first.
    #[serde(default)]
    pub notes: Vec<Note>,
    /// The interview today's new work prepares for, and how much of its list fits before it.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub prep: Option<PrepCover>,
    /// With no interview prep running: the dream companies' topics as the same checklist,
    /// projected over the plan's days. `date` is the plan's last day.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub dream: Option<PrepCover>,
    /// Every upcoming interview with a company list, soonest first: its checklist against
    /// its own date, and when its prep starts.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub readiness: Vec<PrepCover>,
    /// The technique new work goes to and where it stands, outside interview prep (the
    /// prep checklist has the slot then).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub mastering: Option<Mastering>,
    /// Techniques mastered since the last day with practice before today, newest first, in
    /// and out of interview prep (checks happen in triage too).
    #[serde(default)]
    pub mastered: Vec<MasteredTech>,
    /// Unseen hard problems the job answer holds back; read by `notes`.
    #[serde(skip)]
    pub held_back: usize,
    /// The technique today's new work goes to outside interview prep; read by `notes`.
    #[serde(skip)]
    pub current: Option<String>,
}

/// The "Now mastering" card: the current technique, what comes after it, and when the
/// focus and dream-company topics are projected to be mastered.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Default)]
#[serde(default)]
pub struct Mastering {
    pub module: String,
    pub module_title: String,
    pub technique: String,
    pub technique_title: String,
    /// One of the learner's focus topics.
    pub focus: bool,
    /// `learning`, `solid` or `gate`.
    pub stage: String,
    /// Every problem in the technique, in reading order.
    pub problems: Vec<MasteringProblem>,
    /// Its problems with a review due now.
    pub reviews_waiting: usize,
    /// The next 3 techniques in queue order.
    pub up_next: Vec<UpNext>,
    /// Each focus or dream-company module the plan masters before it ends, soonest first.
    pub milestones: Vec<Milestone>,
    /// Techniques mastered since the last day with practice before today, newest first.
    pub mastered: Vec<MasteredTech>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Default)]
pub struct MasteringProblem {
    pub id: String,
    pub title: String,
    /// The review state: `unseen`, `learning`, `reviewing` or `mastered`.
    pub state: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Default)]
pub struct UpNext {
    pub technique_title: String,
    pub module_title: String,
    pub focus: bool,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Default)]
pub struct Milestone {
    pub module_title: String,
    /// YYYY-MM-DD: the simulated day its last technique reaches Mastered.
    pub date: String,
    pub focus: bool,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Default)]
pub struct MasteredTech {
    pub technique_title: String,
    /// The problem id of the passed check; None when it ran out of unseen problems.
    pub checked_with: Option<String>,
    /// The playlist slug of the first dream company whose list has `checked_with`.
    pub company: Option<String>,
    /// RFC 3339.
    pub at: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct PrepCover {
    pub company: String,
    /// The company's slug; empty on the dream checklist.
    #[serde(default)]
    pub slug: String,
    pub date: String,
    /// List problems not yet solved when the plan was made.
    pub left: usize,
    /// How many of those the plan places before the interview.
    pub planned: usize,
    /// The big topics the list leans on, most leaned on first: the interview's checklist.
    #[serde(default)]
    pub topics: Vec<PrepTopic>,
    /// The topic today's first new work is on, when it's one still to get ready.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub today: Option<String>,
    /// The first day new work goes to this interview's list; empty on the dream checklist.
    #[serde(default)]
    pub starts: String,
    /// Prep starts earlier than the usual three weeks because that isn't enough at your pace.
    #[serde(default)]
    pub early: bool,
}

impl PrepCover {
    /// Topics mastered, or done with their triage work by the interview.
    pub fn covered(&self) -> usize {
        self.topics
            .iter()
            .filter(|t| t.status == "mastered" || t.ready_by.is_some())
            .count()
    }
}

/// One checkbox: a module the company's list leans on.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct PrepTopic {
    pub module: String,
    pub title: String,
    /// Its triage class: `mastered` (reviews only), `depth` or `warmup`.
    pub status: String,
    /// The day its triage work is done (today when there is none), when that's before the
    /// interview.
    pub ready_by: Option<String>,
    /// The first day the plan practices it before the interview.
    #[serde(default)]
    pub practiced_by: Option<String>,
    /// Ready because of your LeetCode history rather than practice here.
    pub from_leetcode: bool,
    /// What your results there show, for a topic that isn't ready: "twice you had the idea but
    /// missed edge cases, and 3 of its reviews are waiting".
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub why: Option<String>,
}

/// A re-plan note: what changed, in counts, and what it means for the date.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Note {
    /// `missed`, `away`, `great_day`, `over_budget`, `cram`, `date_passed`, `resume`,
    /// `backlog`, `job`, `triage`.
    pub kind: String,
    /// The bold first sentence.
    pub title: String,
    pub body: String,
    #[serde(default)]
    pub actions: Vec<NoteAction>,
}

/// `kind` is `weekday_minutes` (value = minutes), `availability`, `set_date`,
/// `clear_date` or `open_plan`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct NoteAction {
    pub kind: String,
    pub label: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub value: Option<u32>,
}

fn add_days(d: Date, n: i64) -> Date {
    d.checked_add(n.days()).expect("plan dates in range")
}

fn days_between(from: Date, to: Date) -> i64 {
    i64::from((to - from).get_days())
}

fn weekday_name(w: Weekday) -> &'static str {
    WEEKDAYS[w.to_monday_zero_offset() as usize]
}

fn local_ts(day: Date, minutes: u32, tz: &TimeZone) -> Timestamp {
    add_days(day, i64::from(minutes / DAY_MINUTES))
        .at(
            (minutes % DAY_MINUTES / 60) as i8,
            (minutes % 60) as i8,
            0,
            0,
        )
        .to_zoned(tz.clone())
        .expect("local time in range")
        .timestamp()
}

fn ceil_minutes(d: SignedDuration) -> u32 {
    ((d.as_secs().max(0) + 59) / 60) as u32
}

fn target_of(p: &Problem) -> SignedDuration {
    SignedDuration::try_from(p.time_target).unwrap_or(SignedDuration::ZERO)
}

/// The slug a company is selected by: the playlist id without its order prefix.
pub fn company_slug(playlist_id: &str) -> &str {
    match playlist_id.split_once('_') {
        Some((n, rest)) if !n.is_empty() && n.bytes().all(|b| b.is_ascii_digit()) => rest,
        _ => playlist_id,
    }
}

/// Per technique: (company title, tracked playlist problems in it) for each target
/// company, most first.
pub fn relevance(
    c: &Catalog,
    companies: &[String],
) -> HashMap<(usize, usize), Vec<(String, usize)>> {
    let mut out: HashMap<(usize, usize), Vec<(String, usize)>> = HashMap::new();
    for pl in c.playlists.iter().filter(|pl| {
        companies
            .iter()
            .any(|s| s == company_slug(&pl.id) || *s == pl.id)
    }) {
        let mut counts: BTreeMap<(usize, usize), usize> = BTreeMap::new();
        for p in pl.entries.iter().filter_map(|e| e.problem) {
            let p = &c.problems()[p];
            *counts.entry((p.module, p.technique)).or_default() += 1;
        }
        for (k, n) in counts {
            out.entry(k).or_default().push((pl.title.clone(), n));
        }
    }
    for v in out.values_mut() {
        v.sort_by(|a, b| b.1.cmp(&a.1).then(a.0.cmp(&b.0)));
    }
    out
}

/// How close the interview is, 0 (far or none) to 1 (today).
pub fn proximity(today: Date, interview: Option<Date>) -> f64 {
    interview.map_or(0.0, |d| {
        1.0 - (days_between(today, d).max(0) as f64 / PROXIMITY_DAYS).min(1.0)
    })
}

/// Ranking for new work: need, boosted by company relevance (more so near the
/// interview), a bonus for measured weak spots, and a gentle pull toward reading order.
pub fn priority(skill: &Skill, relevance: f64, proximity: f64, order_rank: f64) -> f64 {
    let weak = if skill.weak() { WEAK_BONUS } else { 0.0 };
    skill.need() * (1.0 + relevance * (1.0 + proximity)) + weak - ORDER_WEIGHT * order_rank
}

fn pace_of(c: &Catalog, attempts: &[Attempt], tz: &TimeZone) -> Pace {
    let mut times: BTreeMap<&str, Vec<SignedDuration>> = BTreeMap::new();
    let mut hours = [0usize; 24];
    for a in attempts.iter().filter(|a| a.outcome == Outcome::Pass) {
        let Some(p) = c.problem(&a.problem) else {
            continue;
        };
        times
            .entry(p.difficulty.as_str())
            .or_default()
            .push(a.elapsed);
        if let Some(end) = a.end {
            hours[end.to_zoned(tz.clone()).hour() as usize] += 1;
        }
    }
    let mut pace = Pace {
        sample: attempts
            .iter()
            .filter(|a| a.outcome == Outcome::Pass)
            .count(),
        ..Pace::default()
    };
    for d in [Difficulty::Easy, Difficulty::Medium, Difficulty::Hard] {
        let default = SignedDuration::try_from(d.default_time_target()).expect("small");
        let mut speed = 1.0;
        if let Some(ts) = times.get_mut(d.as_str()) {
            ts.sort();
            let median = ts[ts.len() / 2];
            pace.median_secs.insert(d.as_str().into(), median.as_secs());
            if ts.len() >= MIN_PACE_SAMPLES {
                speed = (median.as_secs_f64() / default.as_secs_f64()).clamp(0.5, 2.0);
            }
        }
        pace.speed.insert(d.as_str().into(), speed);
        pace.new_minutes
            .insert(d.as_str().into(), ceil_minutes(default.mul_f64(speed)));
    }
    let total: usize = hours.iter().sum();
    if total >= MIN_HOUR_SAMPLES {
        // max_by_key keeps the last maximum; reverse so ties go to the earliest hour.
        pace.best_hour = (0..24u32).rev().max_by_key(|&h| hours[h as usize]);
    }
    pace
}

#[derive(Debug, Clone, Copy)]
struct Sim {
    rung: i32,
    due: Date,
    last: Date,
}

struct TechQ {
    skill: usize,
    queue: VecDeque<usize>,
    priority: f64,
    order: usize,
    note: Option<(String, String)>,
    /// Where it stands now, then as the simulation moves it forward.
    stage: Stage,
    rank: QueueRank,
    /// In the mastery queue: mixed practice is not.
    queued: bool,
    /// Learning again after it read Solid: reviews and drills, never new work.
    regressed: bool,
    /// Attempts the simulation placed, toward the gate's sureness.
    sim_attempts: u32,
    /// Given a new problem on the day being simulated: it reads Solid once that fits.
    new_today: bool,
    /// Has attempts here, so a Learning technique keeps the current spot over higher ranks.
    attempted: bool,
    /// The day it last got a new problem, for spacing reinforcement problems.
    last_new: Option<Date>,
    /// No check before this day, after a failed one.
    check_after: Option<Date>,
    /// Problems never touched here or on LeetCode: the only ones a check may use.
    unseen: HashSet<usize>,
    /// The simulated day it first reads Mastered (today when it already does).
    mastered_on: Option<Date>,
}

/// Queue position: focus topics weakest first, then what dream companies lean on, then the rest.
#[derive(Debug, PartialEq, Eq, PartialOrd, Ord, Clone, Copy)]
enum QueueRank {
    Focus(usize),
    Company(Reverse<u64>),
    Rest,
}

/// Index into `techs` of the technique that gets new work now: the first by (rank, order)
/// still Learning, never a relapsed one, with a problem left to start and none started
/// today in the simulation. One that already has attempts goes ahead of rank order, so
/// it keeps the spot until it reads Solid even when focus needs reorder the ranks.
fn current_technique(techs: &[TechQ]) -> Option<usize> {
    queue_order(techs).first().copied()
}

/// The techniques that can still take the current spot, in the order they take it.
fn queue_order(techs: &[TechQ]) -> Vec<usize> {
    let open = |t: &TechQ| {
        t.queued
            && t.stage == Stage::Learning
            && !t.regressed
            && !t.queue.is_empty()
            && !t.new_today
    };
    let mut out: Vec<usize> = (0..techs.len()).filter(|&i| open(&techs[i])).collect();
    out.sort_by_key(|&i| (!techs[i].attempted, techs[i].rank, techs[i].order));
    out
}

/// One clean simulated attempt: a Solid technique reaches the gate after `SURE_ATTEMPTS`
/// placed attempts once its problems average the second rung, and is mastered there when
/// none of its problems is left unseen, as `mastery::derive` reads it.
fn sim_attempt(t: &mut TechQ, sim: &HashMap<usize, Sim>, problems: &[usize]) {
    t.sim_attempts += 1;
    let rungs: Vec<i32> = problems
        .iter()
        .filter_map(|pi| sim.get(pi))
        .map(|s| s.rung)
        .collect();
    let avg = rungs.iter().sum::<i32>() as f64 / rungs.len().max(1) as f64;
    if t.stage == Stage::Solid && t.sim_attempts >= skills::SURE_ATTEMPTS && avg >= 1.0 {
        t.stage = if t.unseen.iter().all(|pi| sim.contains_key(pi)) {
            Stage::Mastered
        } else {
            Stage::Gate
        };
    }
}

enum Effect {
    Review(usize),
    /// The technique's queue (none for a playlist-only problem) and the problem.
    New(Option<usize>, usize),
    Drill(usize),
    Note(usize),
    /// An unseen check on the technique's problem: clean in the simulation, so Mastered.
    Check(usize, usize),
    /// A dream company's bank problem: practice outside the skill model.
    Bank(usize),
    Mock,
    Checkpoint,
    Action(usize),
}

struct Chosen {
    item: PlanItem,
    effect: Effect,
}

/// An upcoming interview with a company list, prepared for in the `lead` days before it.
struct Prep {
    title: String,
    slug: String,
    date: Date,
    /// The company's list, most asked first.
    problems: Vec<usize>,
    /// Days before the date its prep starts: `PREP_DAYS`, or more when that isn't enough.
    lead: i64,
}

impl Prep {
    fn has(&self, pi: usize) -> bool {
        self.problems.contains(&pi)
    }

    /// "It's on the DRW list, and your interview is in 6 days." Just the list when the
    /// reason already said how far away the interview is.
    fn sentence(&self, today: Date, reason: &str) -> String {
        if reason.contains("interview is") {
            return format!("It's on the {} list.", self.title);
        }
        let when = match days_between(today, self.date) {
            1 => "tomorrow".to_string(),
            n => format!("in {n} days"),
        };
        format!(
            "It's on the {} list, and your interview is {when}.",
            self.title
        )
    }
}

/// Every upcoming interview with a company list, soonest first. `leads[i]` overrides the
/// i-th one's `PREP_DAYS`.
fn preps_for(c: &Catalog, settings: &Settings, today: Date, leads: &[i64]) -> Vec<Prep> {
    let mut out: Vec<Prep> = settings
        .interviews
        .iter()
        .filter_map(|i| {
            let date = i.date.parse::<Date>().ok().filter(|d| *d > today)?;
            let slug = i.company.as_ref()?;
            let pl = c
                .playlists
                .iter()
                .find(|pl| company_slug(&pl.id) == slug || pl.id == *slug)?;
            Some(Prep {
                title: pl.title.clone(),
                slug: slug.clone(),
                date,
                problems: pl.entries.iter().filter_map(|e| e.problem).collect(),
                lead: PREP_DAYS,
            })
        })
        .collect();
    out.sort_by_key(|pp| pp.date);
    for (pp, &l) in out.iter_mut().zip(leads) {
        pp.lead = l.max(PREP_DAYS);
    }
    out
}

/// One technique a company's list leans on, worked on during prep as its module's class says.
struct TopicQ {
    /// Index into `techs` (and `Report::techniques`).
    ti: usize,
    module: usize,
    /// Never practiced here or on LeetCode: the note and a warm-up come first.
    ramp: bool,
    note_done: bool,
    warm_done: bool,
    /// Its list problems you haven't solved, easiest first.
    list: VecDeque<usize>,
    /// List problems the company has in it, for weighing topics against each other.
    weight: usize,
    placed: usize,
    started: bool,
    from_leetcode: bool,
}

/// One checkbox: a module the list leans on, classed by triage.
struct ModQ {
    module: usize,
    class: TriageClass,
    /// A warm-up's one problem, until placed. A depth topic is done once none of its
    /// techniques reads Learning in the simulation; a mastered one has nothing to do.
    need: usize,
    weight: usize,
    placed: usize,
    ready_by: Option<Date>,
    /// The first day the plan practices it.
    first: Option<Date>,
    started: bool,
    from_leetcode: bool,
}

/// Problems to place before a technique counts as ready, by where it stands now.
fn need_of(level: Level) -> usize {
    match level {
        Level::New => 3,
        Level::Shaky => 2,
        Level::Building => 1,
        Level::Solid | Level::Strong => 0,
    }
}

enum Step {
    Note,
    Warm(usize),
    List(usize),
    More(usize),
}

enum Undo {
    Note(usize),
    /// Topic, problem, whether it was the ramp's warm-up, whether it took the module's need.
    Problem(usize, usize, bool, bool),
}

/// A company topic's part in the prep window.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum TriageClass {
    /// Every technique in it is Mastered: reviews only.
    Mastered,
    /// Among the weakest the list leans on hardest: new work until it reads Solid.
    Depth,
    /// One problem, so nothing in the interview is completely new.
    Warmup,
}

impl TriageClass {
    fn status(self) -> &'static str {
        match self {
            TriageClass::Mastered => "mastered",
            TriageClass::Depth => "depth",
            TriageClass::Warmup => "warmup",
        }
    }
}

/// A module on an interview's checklist, as triage weighs it.
struct TopicState {
    module: String,
    /// List problems in it.
    weight: usize,
    /// Mean mastery of the techniques the list touches there.
    mastery: f64,
    mastered: bool,
    /// Has a technique still Learning: only such a topic can go deep.
    learning: bool,
}

/// Depth topics: `clamp((slots - warm-ups) / PROBLEMS_PER_DEPTH, 1, MAX_DEPTH_TOPICS)`, where
/// the `open` topics not going deep are the warm-ups, so the largest depth count that fits.
fn triage_depth_count(slots: usize, open: usize) -> usize {
    if open == 0 {
        return 0;
    }
    (slots.saturating_sub(open) / (PROBLEMS_PER_DEPTH - 1))
        .clamp(1, MAX_DEPTH_TOPICS)
        .min(open)
}

/// Classes each topic (given in reading order) for an interview's prep window: depth goes
/// to the highest `weight x (1 - mastery)` among topics with a technique still Learning,
/// ties to the earlier topic.
fn triage(topics: &[TopicState], new_slots: usize) -> Vec<(String, TriageClass)> {
    let rank = |i: usize| topics[i].weight as f64 * (1.0 - topics[i].mastery);
    let open = topics.iter().filter(|t| !t.mastered).count();
    let k = triage_depth_count(new_slots, open);
    let mut weak: Vec<usize> = (0..topics.len())
        .filter(|&i| !topics[i].mastered && topics[i].learning)
        .collect();
    weak.sort_by(|&a, &b| rank(b).total_cmp(&rank(a)).then(a.cmp(&b)));
    let depth: HashSet<usize> = weak.into_iter().take(k).collect();
    topics
        .iter()
        .enumerate()
        .map(|(i, t)| {
            let class = if t.mastered {
                TriageClass::Mastered
            } else if depth.contains(&i) {
                TriageClass::Depth
            } else {
                TriageClass::Warmup
            };
            (t.module.clone(), class)
        })
        .collect()
}

/// The interview a day prepares for: the soonest one after it whose prep has started.
fn prep_on(preps: &[Prep], day: Date) -> Option<usize> {
    preps
        .iter()
        .position(|pp| day < pp.date && days_between(day, pp.date) <= pp.lead)
}

struct Ctx<'a> {
    c: &'a Catalog,
    report: &'a Report,
    pace: &'a Pace,
    rel: &'a HashMap<(usize, usize), Vec<(String, usize)>>,
    /// Modules the learner picked as focus topics.
    focus: &'a HashSet<usize>,
    states: &'a HashMap<String, State>,
    today: Date,
    interview: Option<Date>,
    /// Days since each LeetCode-imported problem was solved there.
    lc_days: &'a HashMap<String, i64>,
    /// Problems whose last answered follow-up question was missed.
    missed_follow_ups: &'a HashMap<String, Timestamp>,
    /// While set, other target companies sit out: only this one is named.
    prep: Option<&'a Prep>,
}

/// Up to three chips, no repeats.
fn push_chip(chips: &mut Vec<Chip>, c: Option<Chip>) {
    if let Some(c) = c
        && chips.len() < 3
        && !chips.iter().any(|x| x.text == c.text)
    {
        chips.push(c);
    }
}

impl Ctx<'_> {
    fn new_minutes(&self, p: &Problem) -> u32 {
        let speed = self
            .pace
            .speed
            .get(p.difficulty.as_str())
            .copied()
            .unwrap_or(1.0);
        ceil_minutes(target_of(p).mul_f64(speed)).max(MIN_ITEM_MINUTES)
    }

    fn review_minutes(&self, p: &Problem) -> u32 {
        ((f64::from(self.new_minutes(p)) * REVIEW_SHARE).ceil() as u32).max(MIN_ITEM_MINUTES)
    }

    fn item(
        &self,
        kind: ItemKind,
        tag: Tag,
        p: &Problem,
        minutes: u32,
        reason: String,
    ) -> PlanItem {
        PlanItem {
            kind,
            tag,
            problem: Some(p.id.clone()),
            title: p.title.clone(),
            technique: Some(self.c.technique_of(p).title.clone()),
            minutes,
            reason,
            note: None,
            chips: Vec::new(),
            check: false,
        }
    }

    fn reread(&self, p: &Problem, path: &str, reason: &str) -> PlanItem {
        PlanItem {
            kind: ItemKind::Note,
            tag: self.weak_or(p, Tag::Progress),
            problem: None,
            title: format!("Re-read: {}", self.c.technique_of(p).title),
            technique: Some(self.c.technique_of(p).title.clone()),
            minutes: NOTE_MINUTES,
            reason: reason.to_string(),
            note: Some(path.to_string()),
            chips: vec![chip("book-open", "Re-read the note first".into())],
            check: false,
        }
    }

    fn tech(&self, p: &Problem) -> String {
        skills::mid_sentence(&self.c.technique_of(p).title)
    }

    /// The weak tag needs enough recent attempts to say so; otherwise it is work in progress.
    fn weak_or(&self, p: &Problem, other: Tag) -> Tag {
        if self.report.of(p).is_some_and(Skill::flagged) {
            Tag::Weak
        } else {
            other
        }
    }

    fn company(&self, p: &Problem) -> Option<(&str, usize)> {
        let sets = self.rel.get(&(p.module, p.technique))?;
        match self.prep {
            // A problem on the list says so instead (`Prep::sentence`).
            Some(pp) if pp.has(p.order) => None,
            Some(pp) => sets.iter().find(|(c, _)| *c == pp.title),
            None => sets.first(),
        }
        .map(|(c, n)| (c.as_str(), *n))
    }

    fn company_chip(&self, p: &Problem) -> Option<Chip> {
        let (company, _) = self.company(p)?;
        Some(chip(
            "building-2",
            format!("{company} leans on {}", self.tech(p)),
        ))
    }

    fn review(&self, p: &Problem, s: &Sim) -> PlanItem {
        // Worded from today, since the reason is read today even on a later day's item:
        // when you last solved it, then what a clean pass does for you now.
        let ago = |d: Date| match days_between(d, self.today) {
            0 => "today".to_string(),
            1 => "yesterday".to_string(),
            n => format!("{n} days ago"),
        };
        let solved = self.states.get(&p.id).is_some_and(|st| st.attempts > 0);
        let mut reason = if s.last > self.today || !solved {
            // Planned, not done yet: a problem the plan teaches first, then brings back.
            format!(
                "This comes back after you practice it {}, to check that it stuck.",
                day_name(s.last, self.today)
            )
        } else {
            match s.rung {
                i32::MIN..=0 => format!(
                    "You first solved this {}, but it's still new to you. Solving it again now helps it stick.",
                    ago(s.last)
                ),
                1 => format!(
                    "You last solved this {}, but it hasn't fully stuck yet. A clean pass now moves it up a level.",
                    ago(s.last)
                ),
                2 => format!(
                    "You last solved this {}, and it's getting solid. A clean pass now brings it close to mastered.",
                    ago(s.last)
                ),
                3 => format!(
                    "You last solved this {}, and you've mastered it. A quick pass keeps it that way.",
                    ago(s.last)
                ),
                _ => format!(
                    "You last solved this {}, and it's locked in. This is just a quick check to keep it there.",
                    ago(s.last)
                ),
            }
        };
        // A LeetCode solve is the whole story for a problem only solved there.
        if let Some(n) = self.lc_days.get(&p.id) {
            reason = format!("{}.", reason::cap(&reason::leetcode_clause(*n)));
        }
        if solved && s.last <= self.today && self.missed_follow_ups.contains_key(&p.id) {
            reason = format!("{reason} {}.", crate::followup::MISSED_REASON);
        }
        // Like new work, a review says when its pattern matters for a target company.
        if let Some((co, n)) = self.company(p) {
            let count = if n == 1 {
                "one".to_string()
            } else {
                n.to_string()
            };
            reason = format!(
                "{reason} {} comes up in {count} of {co}'s problems.",
                reason::cap(&self.tech(p))
            );
        }
        if let Some(pp) = self.prep.filter(|pp| pp.has(p.order)) {
            reason = format!("{reason} {}", pp.sentence(self.today, &reason));
        }
        // UI text never ends on a period; the ones between sentences stay.
        let reason = reason.trim_end_matches('.').to_string();
        let mut it = self.item(
            ItemKind::Review,
            Tag::Review,
            p,
            self.review_minutes(p),
            reason,
        );
        let mut label =
            crate::schedule::mastery_stage(s.rung, days_between(s.last, self.today).max(0))
                .to_string();
        label[..1].make_ascii_uppercase();
        it.chips.push(chip("repeat", label));
        it
    }

    /// What the learner's own data says about this problem, for the "Why this one" line.
    fn facts(&self, p: &Problem, warmup: bool) -> Facts {
        let skill = self.report.of(p);
        let st = self.states.get(&p.id);
        let last = skill.and_then(|s| {
            s.history
                .iter()
                .rev()
                .find(|m| self.c.problems()[m.problem].id == p.id)
                .map(|m| (m.mark, m.cause, days_between(m.day, self.today)))
        });
        let rung = st.map_or(-1, |s| s.rung);
        let weakest = skill.is_some_and(|s| {
            s.evidence.attempts > 0
                && self
                    .report
                    .techniques
                    .iter()
                    .filter(|t| t.evidence.attempts > 0)
                    .all(|t| t.need() <= s.need())
        });
        Facts {
            tech: self.tech(p),
            gloss: self.c.technique_of(p).gloss.clone(),
            last,
            clean_days: RUNGS.get((rung + 1) as usize).copied(),
            on_ladder: rung >= 0,
            level: skill.map(Skill::level),
            weakest,
            warmup,
            first_in_tech: skill.is_none_or(|s| s.evidence.attempts == 0),
            company: self.company(p).map(|(c, n)| (c.to_string(), n)),
            sets: self
                .rel
                .get(&(p.module, p.technique))
                .map_or_else(Vec::new, |v| {
                    v.iter()
                        .map(|(c, _)| c.clone())
                        .filter(|c| self.prep.is_none_or(|pp| *c == pp.title))
                        .collect()
                }),
            focus: self
                .focus
                .contains(&p.module)
                .then(|| skills::mid_sentence(&self.c.module_of(p).title)),
            days_left: self.interview.map(|d| days_between(self.today, d)),
            pace: self
                .pace
                .median_secs
                .get(p.difficulty.as_str())
                .map(|s| (p.difficulty.as_str().to_string(), (*s as u32).div_ceil(60))),
            habit: self.steer_for(p).map(HabitStat::because),
        }
    }

    /// The repeated mistake `p` has a test for, when it's the one new problems lean toward.
    fn steer_for(&self, p: &Problem) -> Option<&HabitStat> {
        self.report
            .steer
            .as_ref()
            .filter(|h| p.checks.contains(&h.habit))
    }

    fn new_item(&self, p: &Problem, weak_mods: &HashMap<String, &'static str>) -> PlanItem {
        let tech = self.tech(p);
        let skill = self.report.of(p);
        let started = self.states.get(&p.id).is_some_and(|st| st.attempts > 0);
        let flagged = skill.is_some_and(Skill::flagged);
        let mut chips = Vec::new();
        let tag = if flagged {
            push_chip(
                &mut chips,
                Some(chip("crosshair", format!("Weak spot: {tech}"))),
            );
            Tag::Weak
        } else if skill.is_some_and(Skill::warming_up) {
            push_chip(&mut chips, Some(chip("footprints", "Warm-up".into())));
            Tag::New
        } else if started {
            push_chip(
                &mut chips,
                Some(chip("history", "Started, not passed yet".into())),
            );
            Tag::Progress
        } else if let Some(by) = weak_mods
            .get(&self.c.module_of(p).id)
            .filter(|_| skill.is_none_or(|s| s.evidence.attempts == 0))
        {
            let m = &self.c.module_of(p).title;
            let by = match *by {
                "diagnostic" => "Diagnostic",
                "check-in" => "Check-in",
                other => other,
            };
            push_chip(
                &mut chips,
                Some(chip(
                    "list-checks",
                    format!("{by} flagged {}", skills::mid_sentence(m)),
                )),
            );
            Tag::New
        } else if self.company(p).is_some() || skill.is_some_and(|s| s.seen > 0) {
            Tag::New
        } else {
            push_chip(
                &mut chips,
                Some(chip("book-open", "Next in the curriculum".into())),
            );
            Tag::New
        };
        let listed = self.prep.filter(|pp| pp.has(p.order));
        if let Some(pp) = listed {
            chips.insert(0, chip("building-2", format!("On the {} list", pp.title)));
            chips.truncate(3);
        }
        push_chip(
            &mut chips,
            self.steer_for(p)
                .map(|h| chip("circle-alert", h.habit.chip().to_string())),
        );
        push_chip(&mut chips, self.company_chip(p));
        let mut reason = reason::build(&self.facts(p, skill.is_some_and(Skill::warming_up)));
        if let Some(pp) = listed {
            reason = format!(
                "{}. {}",
                reason.trim_end_matches('.'),
                pp.sentence(self.today, &reason)
            )
            .trim_end_matches('.')
            .to_string();
        }
        let mut it = self.item(ItemKind::New, tag, p, self.new_minutes(p), reason);
        it.chips = chips;
        it
    }
}

/// "30 min", "1 h", "1 h 30".
pub fn fmt_minutes(m: u32) -> String {
    match (m / 60, m % 60) {
        (0, r) => format!("{r} min"),
        (h, 0) => format!("{h} h"),
        (h, r) => format!("{h} h {r}"),
    }
}

/// Packs items, in order, into sessions inside the windows. Returns
/// (start minute, end minute, item indices) and how many items fit.
fn pack(
    windows: &[(u32, u32)],
    minutes: &[u32],
    session_len: u32,
) -> (Vec<(u32, u32, Vec<usize>)>, usize) {
    let mut out = Vec::new();
    let mut i = 0;
    for &(ws, we) in windows {
        let mut cur = ws;
        while i < minutes.len() {
            let (mut dur, mut idx) = (0, Vec::new());
            while i < minutes.len() {
                let m = minutes[i];
                // A session may stretch to hold one long item.
                if cur + dur + m <= we && (dur + m <= session_len || idx.is_empty()) {
                    idx.push(i);
                    dur += m;
                    i += 1;
                } else {
                    break;
                }
            }
            if idx.is_empty() {
                break;
            }
            out.push((cur, cur + dur, idx));
            cur += dur + BREAK_MINUTES;
        }
    }
    out.sort_by_key(|s| s.0);
    (out, i)
}

fn session_title(items: &[PlanItem]) -> String {
    let count = |k| items.iter().filter(|i| i.kind == k).count();
    let mut parts = Vec::new();
    let plural = |n: usize, one: &str, many: &str| {
        if n == 1 {
            format!("1 {one}")
        } else {
            format!("{n} {many}")
        }
    };
    for (k, one, many) in [
        (ItemKind::Review, "review", "reviews"),
        (ItemKind::New, "new", "new"),
        (ItemKind::Drill, "drill", "drills"),
    ] {
        let n = count(k);
        if n > 0 {
            parts.push(plural(n, one, many));
        }
    }
    if count(ItemKind::Mock) > 0 {
        parts.push("mock interview".into());
    }
    if count(ItemKind::Checkpoint) > 0 {
        parts.push("check-in".into());
    }
    if count(ItemKind::Note) > 0 {
        parts.push("note".into());
    }
    let mut cs = parts.join(", ").chars().collect::<Vec<_>>();
    if let Some(c) = cs.first_mut() {
        *c = c.to_ascii_uppercase();
    }
    cs.into_iter().collect()
}

/// Builds the plan with its re-plan notes. `tz_name` is echoed into the plan for
/// calendar export.
pub fn plan(
    c: &Catalog,
    events: &[Event],
    settings: &Settings,
    now: Timestamp,
    tz: &TimeZone,
    tz_name: &str,
) -> Result<Plan, String> {
    let settings = &settings.resolved(local_day(now, tz));
    let mut p = build(c, events, settings, now, tz, tz_name)?;
    p.notes = notes(c, events, settings, now, tz, &p);
    Ok(p)
}

/// One-day changes parsed from settings: windows moved in, out, and budget overrides.
struct DayEdits {
    /// (date, start, end, moved from)
    added: Vec<(Date, u32, u32, Date)>,
    /// (date, start, end)
    removed: Vec<(Date, u32, u32)>,
    caps: HashMap<Date, u32>,
}

fn day_edits(settings: &Settings) -> Result<DayEdits, String> {
    let date = |s: &str, what: &str| s.parse::<Date>().map_err(|e| format!("{what} {s:?}: {e}"));
    let mut out = DayEdits {
        added: Vec::new(),
        removed: Vec::new(),
        caps: HashMap::new(),
    };
    for (d, m) in &settings.day_minutes {
        out.caps
            .insert(date(d, "day_minutes")?, (*m).min(DAY_MINUTES));
    }
    for mv in &settings.moves {
        let (from, to) = (date(&mv.from, "moves.from")?, date(&mv.to, "moves.to")?);
        let (Some(fs), Some(ts)) = (
            parse_hhmm(&mv.from_start, false),
            parse_hhmm(&mv.to_start, false),
        ) else {
            return Err("moves times must be HH:MM".to_string());
        };
        let m = mv.minutes.clamp(MIN_ITEM_MINUTES, DAY_MINUTES);
        if (from, fs) == (to, ts) {
            continue;
        }
        out.removed.push((from, fs, (fs + m).min(DAY_MINUTES)));
        out.added.push((to, ts, (ts + m).min(DAY_MINUTES), from));
    }
    Ok(out)
}

/// `ws` minus `[s, e)`.
fn subtract(ws: &[(u32, u32)], s: u32, e: u32) -> Vec<(u32, u32)> {
    let mut out = Vec::new();
    for &(a, b) in ws {
        if e <= a || b <= s {
            out.push((a, b));
            continue;
        }
        if a < s {
            out.push((a, s));
        }
        if e < b {
            out.push((e, b));
        }
    }
    out
}

/// Merges overlapping or touching windows, keeping the first one's position in the order.
fn merge(ws: Vec<(u32, u32)>) -> Vec<(u32, u32)> {
    let mut out: Vec<(u32, u32)> = Vec::new();
    for (s, e) in ws {
        if let Some(w) = out.iter_mut().find(|w| s <= w.1 && w.0 <= e) {
            *w = (w.0.min(s), w.1.max(e));
        } else {
            out.push((s, e));
        }
    }
    out
}

/// Plans built to size interview prep: one, then up to three more while an interview's
/// topics still don't fit before its date.
const LEAD_PASSES: usize = 4;

/// How one interview's prep went in a plan: topic problems still unplaced by its date,
/// the ones placed, and the prep days they were placed over.
struct Shortfall {
    need: usize,
    placed: usize,
    days: i64,
    lead: i64,
    /// Days from today to the interview: the longest the lead can be.
    until: i64,
}

/// The plan, with an interview's prep started early when three weeks at your pace leave
/// its topics short: the problems it fell short by, at the rate its prep placed them,
/// become extra days at the front, and the plan that gets the most topics ready wins.
fn build(
    c: &Catalog,
    events: &[Event],
    settings: &Settings,
    now: Timestamp,
    tz: &TimeZone,
    tz_name: &str,
) -> Result<Plan, String> {
    let score = |plan: &Plan| plan.readiness.iter().map(PrepCover::covered).sum::<usize>();
    let (plan, mut short) = build_with(c, events, settings, now, tz, tz_name, &[])?;
    let mut best = (score(&plan), plan);
    for _ in 1..LEAD_PASSES {
        let leads: Vec<i64> = short
            .iter()
            .map(|s| {
                if s.need == 0 || s.lead >= s.until {
                    return s.lead;
                }
                let rate = if s.placed > 0 && s.days > 0 {
                    s.placed as f64 / s.days as f64
                } else {
                    f64::from(settings.new_per_day.max(1))
                };
                (s.lead + (s.need as f64 / rate).ceil() as i64).min(s.until)
            })
            .collect();
        if leads.iter().zip(&short).all(|(l, s)| *l == s.lead) {
            break;
        }
        // An earlier start only wins when it gets more of the topics ready in time, so
        // `early` never gives a reason for a start that changed nothing.
        let (next, next_short) = build_with(c, events, settings, now, tz, tz_name, &leads)?;
        let scored = score(&next);
        if scored > best.0 {
            best = (scored, next);
        }
        short = next_short;
    }
    Ok(best.1)
}

#[allow(clippy::too_many_arguments)]
fn build_with(
    c: &Catalog,
    events: &[Event],
    settings: &Settings,
    now: Timestamp,
    tz: &TimeZone,
    tz_name: &str,
    leads: &[i64],
) -> Result<(Plan, Vec<Shortfall>), String> {
    validate_windows(&settings.availability)?;
    for i in &settings.interviews {
        i.date
            .parse::<Date>()
            .map_err(|e| format!("interviews {:?}: {e}", i.date))?;
    }
    let interview = match &settings.interview_date {
        Some(s) => Some(
            s.parse::<Date>()
                .map_err(|e| format!("interview_date {s:?}: {e}"))?,
        ),
        None => None,
    };
    let mut days_off = HashSet::new();
    for d in &settings.days_off {
        days_off.insert(
            d.parse::<Date>()
                .map_err(|e| format!("days_off {d:?}: {e}"))?,
        );
    }
    let edits = day_edits(settings)?;
    let session_minutes = settings.session_minutes.max(MIN_ITEM_MINUTES);

    let target = |id: &str| c.problem(id).map_or(SignedDuration::ZERO, target_of);
    let attempts = schedule::attempts(events, target);
    let module_of = |id: &str| c.problem(id).map(|p| p.module);
    let (states, recall): (HashMap<String, State>, _) =
        schedule::compute_with_recall(events, target, module_of, tz);
    let report = skills::assess(c, events, &states, now, tz);
    let mut pace = pace_of(c, &attempts, tz);
    pace.review_minutes = crate::habits::review_minutes(c, events);
    let rel = relevance(c, &settings.target_companies);
    let focus_mods: HashSet<usize> = (0..c.modules.len())
        .filter(|&m| settings.focus_topics.contains(&c.modules[m].id))
        .collect();
    let today = local_day(now, tz);
    let interview = interview.filter(|d| *d > today);
    let lc_days = crate::leetcode::solved_days(events, &states, today, tz);
    let preps = preps_for(c, settings, today, leads);
    let missed_follow_ups = crate::followup::missed(events);
    let ctx = Ctx {
        lc_days: &lc_days,
        missed_follow_ups: &missed_follow_ups,
        prep: prep_on(&preps, today).map(|i| &preps[i]),
        c,
        report: &report,
        pace: &pace,
        rel: &rel,
        focus: &focus_mods,
        states: &states,
        today,
        interview,
    };
    // The plan keeps going after an interview: at least four weeks, and past the date
    // when it's sooner, so practice carries on (toward the next interview, if any).
    // It runs through every interview with a company too, so each gets its prep.
    let rolling = add_days(today, DEFAULT_DAYS);
    let end = interview
        .into_iter()
        .chain(preps.last().map(|pp| pp.date))
        .fold(rolling, Date::max)
        .min(add_days(today, MAX_DAYS));
    // Every upcoming interview, so each day paces toward the next one on or after it.
    let mut upcoming: Vec<Date> = settings
        .interviews
        .iter()
        .filter_map(|i| i.date.parse::<Date>().ok())
        .chain(interview)
        .filter(|d| *d > today)
        .collect();
    upcoming.sort();
    upcoming.dedup();
    // Interview days from today on, with the earliest known start time; None when no time is set.
    let mut iv_days: HashMap<Date, Option<u32>> = HashMap::new();
    for i in &settings.interviews {
        let Ok(d) = i.date.parse::<Date>() else {
            continue;
        };
        if d < today {
            continue;
        }
        let t = i.time.as_deref().and_then(|t| parse_hhmm(t, false));
        let e = iv_days.entry(d).or_insert(t);
        *e = match (*e, t) {
            (Some(a), Some(b)) => Some(a.min(b)),
            (a, b) => a.or(b),
        };
    }
    let prox = proximity(today, interview);

    // Weekly windows (minutes after midnight), or one daily window at your best hour.
    let mut week: [Vec<(u32, u32)>; 7] = Default::default();
    if settings.availability.is_empty() {
        let start = pace.best_hour.unwrap_or(DEFAULT_HOUR) * 60;
        week = std::array::from_fn(|i| {
            let budget = match (i >= 5, settings.weekend_minutes) {
                (true, Some(m)) => m,
                _ => settings.daily_minutes,
            };
            vec![(
                start,
                (start + budget.min(DAY_MINUTES) + SLACK_MINUTES).min(DAY_MINUTES),
            )]
        });
    } else {
        for w in &settings.availability {
            let s = parse_hhmm(&w.start, false).expect("validated");
            let e = parse_hhmm(&w.end, true).expect("validated");
            for d in &w.days {
                let i = WEEKDAYS.iter().position(|x| x == d).expect("validated");
                week[i].push((s, e));
            }
        }
    }
    // The window holding your best hour fills first, then the rest by start time.
    let best = pace.best_hour.map(|h| h * 60);
    for ws in &mut week {
        ws.sort();
        ws.dedup();
        ws.sort_by_key(|&(s, e)| (!best.is_some_and(|b| s <= b && b < e), s));
    }

    let mut sim: HashMap<usize, Sim> = HashMap::new();
    for (id, st) in states.iter().filter(|(_, st)| st.status != Status::Unseen) {
        let Some(p) = c.problem(id) else { continue };
        let last = st.last_finished.map_or(today, |t| local_day(t, tz));
        let due = st.due.map_or(today, |t| local_day(t, tz));
        sim.insert(
            p.order,
            Sim {
                rung: st.rung.max(0),
                due,
                last,
            },
        );
    }

    let weak_mods = session::weak_modules(events);
    let lc = crate::leetcode::load(events);
    let n_tech = report.techniques.len().max(1) as f64;
    let max_rel = rel
        .values()
        .map(|v| v.iter().map(|x| x.1).sum::<usize>())
        .max()
        .unwrap_or(1)
        .max(1) as f64;
    // The company you meet next counts double until that interview.
    let focus = next_company(settings).and_then(|slug| company_name(c, slug));
    let stages: HashMap<(usize, usize), mastery::TechMastery> =
        mastery::derive(c, events, &report, now, tz)
            .into_iter()
            .map(|m| ((m.module, m.technique), m))
            .collect();
    let mut first_open: HashMap<&str, Timestamp> = HashMap::new();
    for e in events.iter().filter(|e| e.kind == kind::OPENED) {
        let t = first_open.entry(e.problem.as_str()).or_insert(e.time);
        *t = (*t).min(e.time);
    }
    // Each dream-company problem's best place on a list, for picking check problems.
    let mut asked: HashMap<usize, usize> = HashMap::new();
    for pl in c.playlists.iter().filter(|pl| {
        settings
            .target_companies
            .iter()
            .any(|s| s == company_slug(&pl.id) || *s == pl.id)
    }) {
        for (at, pi) in pl
            .entries
            .iter()
            .enumerate()
            .filter_map(|(at, e)| Some((at, e.problem?)))
        {
            let best = asked.entry(pi).or_insert(at);
            *best = (*best).min(at);
        }
    }
    // Dream-company bank problems, most asked first: (place, problem, company, the
    // curriculum modules its bank topic draws on).
    let mut bank_list: Vec<(usize, usize, &str, Vec<usize>)> = Vec::new();
    for pl in c.playlists.iter().filter(|pl| {
        settings
            .target_companies
            .iter()
            .any(|s| s == company_slug(&pl.id) || *s == pl.id)
    }) {
        for (at, pi) in pl
            .entries
            .iter()
            .enumerate()
            .filter_map(|(at, e)| Some((at, e.problem?)))
        {
            let p = &c.problems()[pi];
            if !c.modules[p.module].bank || bank_list.iter().any(|b| b.1 == pi && b.0 <= at) {
                continue;
            }
            bank_list.retain(|b| b.1 != pi);
            let topic = &c.modules[p.module].techniques[p.technique].id;
            let mods = bank_map::curriculum_modules(topic)
                .iter()
                .filter_map(|id| c.modules.iter().position(|m| !m.bank && m.id == *id))
                .collect();
            bank_list.push((at, pi, pl.title.as_str(), mods));
        }
    }
    bank_list.sort_by_key(|b| (b.0, b.1));
    let mut last_bank = attempts
        .iter()
        .filter(|a| {
            c.problem(&a.problem)
                .is_some_and(|p| c.modules[p.module].bank)
        })
        .filter_map(|a| a.end)
        .max()
        .map(|t| local_day(t, tz));
    // Focus topics are worked one after the other, the weakest first.
    let mean_need = |m: usize| {
        let ts: Vec<f64> = report
            .techniques
            .iter()
            .filter(|s| s.module == m)
            .map(Skill::need)
            .collect();
        ts.iter().sum::<f64>() / ts.len().max(1) as f64
    };
    let mut focus_rank: Vec<usize> = focus_mods.iter().copied().collect();
    focus_rank.sort_by(|&a, &b| mean_need(b).total_cmp(&mean_need(a)).then(a.cmp(&b)));
    let mut techs: Vec<TechQ> = Vec::new();
    for (i, s) in report.techniques.iter().enumerate() {
        let sets = rel.get(&(s.module, s.technique));
        let weighted = sets.map_or(0, |v| {
            v.iter()
                .map(|(t, n)| {
                    if Some(t) == focus.as_ref() {
                        n * NEXT_COMPANY_WEIGHT
                    } else {
                        *n
                    }
                })
                .sum::<usize>()
        });
        let focused = focus_mods.contains(&s.module);
        let r = weighted as f64 / max_rel;
        let r = if focused { r.max(FOCUS_RELEVANCE) } else { r };
        let mut skill_need = s.clone();
        if s.evidence.attempts == 0 && weak_mods.contains_key(&c.modules[s.module].id) {
            skill_need.mastery = 0.0;
            skill_need.confidence = 1.0;
        } else if s.evidence.attempts == 0
            && lc
                .as_ref()
                .is_some_and(|i| i.strong(&c.modules[s.module].id))
        {
            // Plenty of LeetCode solves here: start from the middle, not from zero.
            skill_need.mastery = 0.5;
            skill_need.confidence = 0.5;
        }
        let note = s
            .actions
            .iter()
            .find(|a| a.kind == ActionKind::ReadNote)
            .and_then(|a| a.note.clone().map(|n| (n, a.reason.clone())));
        let m = stages.get(&(s.module, s.technique));
        let last_new = c.modules[s.module].techniques[s.technique]
            .problems
            .iter()
            .filter_map(|&pi| first_open.get(c.problems()[pi].id.as_str()))
            .map(|&t| local_day(t, tz))
            .max();
        techs.push(TechQ {
            skill: i,
            queue: s
                .unseen
                .iter()
                .copied()
                .filter(|&pi| !holds_back(settings.job, &c.problems()[pi], s.level()))
                .collect(),
            priority: priority(&skill_need, r, prox, i as f64 / n_tech),
            order: i,
            note,
            stage: m.map_or(Stage::Learning, |m| m.stage),
            rank: match focus_rank.iter().position(|&m| m == s.module) {
                Some(at) => QueueRank::Focus(at),
                None if weighted > 0 => QueueRank::Company(Reverse((r * 1000.0).round() as u64)),
                None => QueueRank::Rest,
            },
            queued: m.is_some(),
            regressed: m.is_some_and(|m| m.stage == Stage::Learning && m.was_solid),
            sim_attempts: 0,
            new_today: false,
            attempted: s.evidence.attempts > 0,
            last_new,
            check_after: m
                .filter(|m| m.failed_checks > 0)
                .and_then(|m| m.last_check_at)
                .map(|t| add_days(local_day(t, tz), CHECK_RETRY_DAYS)),
            unseen: m.map_or_else(HashSet::new, |m| m.unseen.iter().copied().collect()),
            mastered_on: m.filter(|m| m.stage == Stage::Mastered).map(|_| today),
        });
    }
    let tech_of: HashMap<(usize, usize), usize> = techs
        .iter()
        .enumerate()
        .map(|(i, t)| {
            let s = &report.techniques[t.skill];
            ((s.module, s.technique), i)
        })
        .collect();
    let new_today = states
        .values()
        .filter(|st| st.first_finished.is_some_and(|f| local_day(f, tz) == today))
        .count() as u32;
    // New-problem slots in an interview's prep window: its practice days before the
    // review-only tail, at `new_per_day` each.
    let window_slots = |pp: &Prep| -> usize {
        let mut n = 0;
        let mut d = add_days(pp.date, -pp.lead).max(today);
        while d < pp.date {
            let budget = edits.caps.get(&d).copied().unwrap_or(settings.budget_on(d));
            let left = upcoming
                .iter()
                .find(|u| **u >= d)
                .map(|u| days_between(d, *u));
            if !days_off.contains(&d) && budget > 0 && left.is_none_or(|l| l > REVIEW_ONLY_DAYS) {
                n += settings
                    .new_per_day
                    .saturating_sub(if d == today { new_today } else { 0 })
                    as usize;
            }
            d = add_days(d, 1);
        }
        n
    };
    // Each interview's list as topic checkboxes (the techniques it leans on, ready once
    // your level there reaches solid), plus the whole list in order for after they're done.
    let mut prep_topics: Vec<Vec<TopicQ>> = Vec::new();
    let mut prep_mods: Vec<Vec<ModQ>> = Vec::new();
    let mut prep_qs: Vec<VecDeque<usize>> = Vec::new();
    for pp in &preps {
        let left: Vec<usize> = pp
            .problems
            .iter()
            .copied()
            .filter(|pi| !sim.contains_key(pi))
            .collect();
        let mut topics: Vec<TopicQ> = Vec::new();
        for &pi in &pp.problems {
            let p = &c.problems()[pi];
            let Some(ti) = (0..techs.len()).find(|&i| {
                let s = &report.techniques[techs[i].skill];
                (s.module, s.technique) == (p.module, p.technique)
            }) else {
                continue;
            };
            // Mixed practice chains other topics; it isn't a topic of its own.
            if c.modules[p.module].id.contains("mixed") {
                continue;
            }
            let t = match topics.iter().position(|t| t.ti == ti) {
                Some(at) => &mut topics[at],
                None => {
                    let s = &report.techniques[techs[ti].skill];
                    let from_leetcode = s.evidence.attempts == 0
                        && lc
                            .as_ref()
                            .is_some_and(|i| i.strong(&c.modules[s.module].id));
                    topics.push(TopicQ {
                        ti,
                        module: s.module,
                        ramp: s.evidence.attempts == 0 && !from_leetcode,
                        note_done: false,
                        warm_done: false,
                        list: VecDeque::new(),
                        weight: 0,
                        placed: 0,
                        started: s.evidence.attempts > 0,
                        from_leetcode,
                    });
                    topics.last_mut().expect("just pushed")
                }
            };
            t.weight += 1;
            let level = report.techniques[techs[ti].skill].level();
            if left.contains(&pi) && !holds_back(settings.job, p, level) {
                t.list.push_back(pi);
            }
        }
        for t in &mut topics {
            let mut v: Vec<usize> = t.list.drain(..).collect();
            v.sort_by_key(|&pi| c.problems()[pi].difficulty as u8);
            t.list = v.into();
        }
        let mut mods: Vec<ModQ> = Vec::new();
        for t in &topics {
            let solid = techs[t.ti].stage != Stage::Learning;
            match mods.iter_mut().find(|m| m.module == t.module) {
                Some(m) => {
                    m.weight += t.weight;
                    m.started |= t.started;
                    m.from_leetcode &= t.from_leetcode || solid;
                }
                None => mods.push(ModQ {
                    module: t.module,
                    class: TriageClass::Warmup,
                    need: 0,
                    weight: t.weight,
                    placed: 0,
                    ready_by: None,
                    first: None,
                    started: t.started,
                    from_leetcode: t.from_leetcode,
                }),
            }
        }
        let mut reading: Vec<usize> = (0..mods.len()).collect();
        reading.sort_by_key(|&i| mods[i].module);
        let states: Vec<TopicState> = reading
            .iter()
            .map(|&i| {
                let m = &mods[i];
                let ms: Vec<f64> = topics
                    .iter()
                    .filter(|t| t.module == m.module)
                    .map(|t| report.techniques[techs[t.ti].skill].mastery)
                    .collect();
                let mut own = techs
                    .iter()
                    .filter(|t| t.queued && report.techniques[t.skill].module == m.module);
                TopicState {
                    module: c.modules[m.module].id.clone(),
                    weight: m.weight,
                    mastery: ms.iter().sum::<f64>() / ms.len().max(1) as f64,
                    mastered: own.clone().next().is_some()
                        && own.all(|t| t.stage == Stage::Mastered),
                    learning: topics
                        .iter()
                        .any(|t| t.module == m.module && techs[t.ti].stage == Stage::Learning),
                }
            })
            .collect();
        for (&i, (_, class)) in reading.iter().zip(triage(&states, window_slots(pp))) {
            let m = &mut mods[i];
            m.class = class;
            m.need = usize::from(class == TriageClass::Warmup);
            m.from_leetcode &= class == TriageClass::Warmup
                && topics
                    .iter()
                    .all(|t| t.module != m.module || techs[t.ti].stage != Stage::Learning);
        }
        mods.sort_by_key(|m| std::cmp::Reverse(m.weight));
        prep_topics.push(topics);
        prep_mods.push(mods);
        prep_qs.push(left.into());
    }
    let prep_left = prep_qs.clone();
    let mut prep_today: Option<usize> = None;
    let mut prep_days = vec![0i64; preps.len()];
    // Topic problems each interview's own prep placed, for the pace its lead is sized by.
    let mut prep_own = vec![0usize; preps.len()];
    // Targeted drills from the skill model, most needed technique first.
    let mut pending: Vec<(f64, usize, usize)> = Vec::new();
    for (ti, t) in techs.iter().enumerate() {
        for (ai, a) in report.techniques[t.skill].actions.iter().enumerate() {
            if matches!(
                a.kind,
                ActionKind::EdgeCaseRedo | ActionKind::TimedRep | ActionKind::SpacedRedo
            ) {
                pending.push((t.priority, ti, ai));
            }
        }
    }
    pending.sort_by(|a, b| b.0.total_cmp(&a.0).then(a.1.cmp(&b.1)));
    let mut pending: VecDeque<(usize, usize)> =
        pending.into_iter().map(|(_, t, a)| (t, a)).collect();

    let mut last_mock = attempts
        .iter()
        .filter(|a| a.mode == mode::INTERVIEW)
        .map(|a| a.end.unwrap_or(a.start))
        .max()
        .map(|t| local_day(t, tz));
    let last_ck_time = events
        .iter()
        .filter(|e| e.kind == kind::CHECKPOINT_DONE)
        .map(|e| e.time)
        .max();
    let mut last_ck = last_ck_time.map(|t| local_day(t, tz));
    let mut passes_since = attempts
        .iter()
        .filter(|a| a.outcome == Outcome::Pass && a.mode == mode::PRACTICE)
        .filter(|a| last_ck_time.is_none_or(|s| a.end.unwrap_or(a.start) > s))
        .count();
    let used_today: u32 = attempts
        .iter()
        .filter(|a| a.end.is_some_and(|e| local_day(e, tz) == today))
        .filter_map(|a| a.end.map(|e| ceil_minutes(e.duration_since(a.start))))
        .sum();
    let now_minute = {
        let z = now.to_zoned(tz.clone());
        let m = z.hour() as u32 * 60 + z.minute() as u32;
        m.div_ceil(5) * 5
    };

    let mut days = Vec::new();
    let mut day = today;
    // Whether the last day with practice time had new work, for short days' turns.
    let mut last_had_new = new_today > 0;
    let mut current_title = None;
    // Today's current technique and the ones queued after it, outside interview prep.
    let mut queue_now: Vec<usize> = Vec::new();
    while day < end {
        let off = days_off.contains(&day);
        let mut windows: Vec<(u32, u32)> = Vec::new();
        let mut moved_wins: Vec<(u32, u32)> = Vec::new();
        let mut moved_in: Vec<(u32, u32, Date)> = Vec::new();
        let mut cap = edits
            .caps
            .get(&day)
            .copied()
            .unwrap_or(settings.budget_on(day).min(DAY_MINUTES));
        let mut full_windows = Vec::new();
        if !off {
            let mut moved = Vec::new();
            for &(_, s, e, from) in edits.added.iter().filter(|a| a.0 == day) {
                moved_in.push((s, e, from));
                moved.push((s, e));
                cap += e - s;
            }
            let moved = merge(moved);
            let mut base = week[day.weekday().to_monday_zero_offset() as usize].clone();
            let mut gaps = Vec::new();
            for &(_, s, e) in edits.removed.iter().filter(|r| r.0 == day) {
                base = subtract(&base, s, e);
                cap = cap.saturating_sub(e - s);
                gaps.push((e, e + BREAK_MINUTES));
            }
            full_windows = merge(moved.iter().copied().chain(base.iter().copied()).collect());
            full_windows.sort();
            // A moved block keeps its dropped time; the usual windows give way around it.
            gaps.extend(
                moved
                    .iter()
                    .map(|&(s, e)| (s.saturating_sub(BREAK_MINUTES), e + BREAK_MINUTES)),
            );
            for (s, e) in gaps {
                base = subtract(&base, s, e.min(DAY_MINUTES));
            }
            moved_wins = moved;
            windows = merge(base);
        } else {
            cap = 0;
        }
        // Interview days: a short review warm-up that ends an hour before a known start
        // time, and nothing when the time isn't set.
        match iv_days.get(&day).copied() {
            Some(Some(t)) => {
                let until = t.saturating_sub(WARMUP_GAP_MINUTES);
                windows = subtract(&windows, until, DAY_MINUTES);
                moved_wins = subtract(&moved_wins, until, DAY_MINUTES);
                full_windows = subtract(&full_windows, until, DAY_MINUTES);
                cap = cap.min(WARMUP_MINUTES);
            }
            Some(None) => {
                windows.clear();
                moved_wins.clear();
                full_windows.clear();
                cap = 0;
            }
            None => {}
        }
        for (s, e) in busy_on(day, &settings.busy, tz) {
            windows = subtract(&windows, s, e);
            moved_wins = subtract(&moved_wins, s, e);
            full_windows = subtract(&full_windows, s, e);
        }
        let day_cap = cap;
        if day == today {
            let clip = |ws: Vec<(u32, u32)>| -> Vec<(u32, u32)> {
                ws.into_iter()
                    .filter_map(|(s, e)| (s.max(now_minute) < e).then_some((s.max(now_minute), e)))
                    .collect()
            };
            windows = clip(windows);
            moved_wins = clip(moved_wins);
            cap = cap.saturating_sub(used_today);
        }
        let moved_room: u32 = moved_wins.iter().map(|(s, e)| e - s).sum();
        let room: u32 = windows.iter().map(|(s, e)| e - s).sum::<u32>() + moved_room;
        cap = cap.min(room);
        let mut chosen: Vec<Chosen> = Vec::new();
        for t in &mut techs {
            t.new_today = false;
        }
        let current_now = current_technique(&techs);
        if day == today && prep_on(&preps, day).is_none() {
            queue_now = queue_order(&techs);
            current_title = current_now.map(|i| {
                let s = &report.techniques[techs[i].skill];
                c.modules[s.module].techniques[s.technique].title.clone()
            });
        }
        let mut used = 0;
        // The first item of a day may run past the budget, or a long problem could
        // never be planned on a short budget.
        let fits = |used: u32, m: u32| used + m <= cap || (used == 0 && cap > 0 && m <= room);
        let days_left = upcoming
            .iter()
            .find(|d| **d >= day)
            .map(|d| days_between(day, *d));
        let review_only = days_left.is_some_and(|n| n <= REVIEW_ONLY_DAYS);
        let mut due: Vec<(i64, usize, Sim)> = sim
            .iter()
            .filter(|(_, s)| s.due <= day)
            .map(|(&p, s)| (days_between(s.due, day), p, *s))
            .collect();
        due.sort_by(|a, b| b.0.cmp(&a.0).then(a.1.cmp(&b.1)));
        let new_left =
            settings
                .new_per_day
                .saturating_sub(if day == today { new_today } else { 0 })
                > 0;
        // A short day takes its turn at new work unless reviews have waited too long.
        let new_turn = cap < NEW_RESERVE_MIN_CAP
            && !review_only
            && !last_had_new
            && new_left
            && due.first().is_none_or(|d| d.0 <= SHORT_DAY_SLIP_DAYS);
        // Reviews leave room for one new problem, so every day mixes the two.
        let company_mock = company_mock_on(c, settings, day);
        let mock_minutes = ceil_minutes(interview::ROUND_LENGTH);
        let review_cap = if review_only || (cap < NEW_RESERVE_MIN_CAP && !new_turn) {
            cap
        } else {
            cap.saturating_sub(NEW_RESERVE_MINUTES)
        };
        // The company mock 3 days before keeps its time, however many reviews are due.
        let review_cap = if company_mock.is_some() && sim.len() >= MOCK_MIN_SEEN {
            review_cap.min(cap.saturating_sub(mock_minutes))
        } else {
            review_cap
        };
        let fits_review = |used: u32, m: u32| {
            used + m <= review_cap || (used == 0 && cap > 0 && m <= room && !new_turn)
        };

        // 1. Due reviews, most overdue first. Ones that don't fit roll to the next day.
        let mut today_problems: HashSet<usize> = HashSet::new();
        for &(_, pi, s) in &due {
            let p = &c.problems()[pi];
            let m = ctx.review_minutes(p);
            if fits_review(used, m) {
                used += m;
                today_problems.insert(pi);
                chosen.push(Chosen {
                    item: ctx.review(p, &s),
                    effect: Effect::Review(pi),
                });
            }
        }

        // 2. Mock interviews: weekly, every few days near the date, and one the day before.
        let near = days_left.is_some_and(|n| n <= NEAR_DAYS);
        let every = if near {
            MOCK_EVERY_DAYS_NEAR
        } else {
            MOCK_EVERY_DAYS
        };
        let since = last_mock.map(|l| days_between(l, day));
        let final_day = days_left == Some(1);
        if sim.len() >= MOCK_MIN_SEEN
            && (since.is_none_or(|s| s >= every)
                || ((final_day || company_mock.is_some()) && since != Some(0)))
            && fits(used, mock_minutes)
        {
            used += mock_minutes;
            let reason = match days_left {
                _ if company_mock.is_some() => format!(
                    "Your {} interview is in {COMPANY_MOCK_DAYS} days, so let's rehearse it with a timed mock. Pick {} on the mock page",
                    company_mock.as_deref().unwrap_or_default(),
                    company_mock.as_deref().unwrap_or_default()
                ),
                Some(1) => {
                    "This is your last mock before the interview, so treat it like the real thing"
                        .to_string()
                }
                Some(n) if near => {
                    format!(
                        "Your interview is in {n} days, so we'll run a mock every {every} days to get you used to the clock"
                    )
                }
                _ => format!(
                    "This week's mock runs {mock_minutes} minutes like a real round, and it won't tell you the technique, so spotting it is part of the practice"
                ),
            };
            chosen.push(Chosen {
                item: PlanItem {
                    kind: ItemKind::Mock,
                    tag: Tag::Mock,
                    problem: None,
                    title: company_mock
                        .as_ref()
                        .map_or("Mock interview".into(), |n| format!("{n} mock interview")),
                    technique: None,
                    minutes: mock_minutes,
                    reason,
                    note: None,
                    chips: vec![chip("timer", "Timed like the real thing".into())],
                    check: false,
                },
                effect: Effect::Mock,
            });
        }

        // 3. Check-ins after enough passes, at most weekly.
        if passes_since >= checkpoint::CHECK_IN_EVERY
            && last_ck.is_none_or(|l| days_between(l, day) >= CHECKPOINT_GAP_DAYS)
            && fits(used, CHECKPOINT_MINUTES)
        {
            used += CHECKPOINT_MINUTES;
            chosen.push(Chosen {
                item: PlanItem {
                    kind: ItemKind::Checkpoint,
                    tag: Tag::Check,
                    problem: None,
                    title: "Check-in".into(),
                    technique: None,
                    minutes: CHECKPOINT_MINUTES,
                    reason: if last_ck.is_some() {
                        format!("You've passed {passes_since} problems since your last check-in, so let's see what's sticking")
                    } else {
                        format!(
                            "You've passed {passes_since} problems so far, so let's see what's sticking with your first check-in"
                        )
                    },
                    note: None,
                    chips: vec![chip("list-checks", "Is it sticking?".into())],
                    check: false,
                },
                effect: Effect::Checkpoint,
            });
        }

        // 4. New problems: the mastery queue's current technique, or the prep window's triage.
        let mut placed_new = 0;
        let active = prep_on(&preps, day);
        let mut prep_undo: Vec<(usize, Undo)> = Vec::new();
        if let Some(a) = active.filter(|_| !review_only) {
            prep_days[a] += 1;
        }

        if !review_only {
            let slots =
                settings
                    .new_per_day
                    .saturating_sub(if day == today { new_today } else { 0 })
                    as usize;
            // An unseen check on a technique at the gate; inside prep, only on a list problem.
            let mut check_pick = (0..techs.len())
                .filter(|&i| {
                    let t = &techs[i];
                    t.queued
                        && t.stage == Stage::Gate
                        && !t.new_today
                        && t.check_after.is_none_or(|d| d <= day)
                })
                .filter_map(|i| {
                    // A dream company's problem first, most asked first, then queue order.
                    let (_, _, pi) = techs[i]
                        .queue
                        .iter()
                        .enumerate()
                        .filter(|&(_, pi)| {
                            techs[i].unseen.contains(pi)
                                && !today_problems.contains(pi)
                                && active.is_none_or(|a| preps[a].has(*pi))
                        })
                        .map(|(at, &pi)| (asked.get(&pi).copied().unwrap_or(usize::MAX), at, pi))
                        .min()?;
                    Some((techs[i].rank, techs[i].order, i, pi))
                })
                .min();
            let place_check = |ti: usize,
                               pi: usize,
                               used: &mut u32,
                               techs: &mut [TechQ],
                               chosen: &mut Vec<Chosen>| {
                let p = &c.problems()[pi];
                let m = ctx.new_minutes(p);
                if !fits(*used, m) {
                    return false;
                }
                *used += m;
                techs[ti].queue.retain(|&q| q != pi);
                techs[ti].new_today = true;
                chosen.push(Chosen {
                    item: PlanItem {
                        kind: ItemKind::New,
                        tag: Tag::Unseen,
                        problem: Some(p.id.clone()),
                        title: p.title.clone(),
                        technique: None,
                        minutes: m,
                        reason: reason::check(techs[ti].check_after.is_some()),
                        note: None,
                        chips: vec![chip("eye-off", "Topic hidden".into())],
                        check: true,
                    },
                    effect: Effect::Check(ti, pi),
                });
                true
            };
            // Before an interview with a company, its topics stand alone, as triage classed
            // them: each warm-up's one problem and depth topics until no technique reads
            // Learning, the least-covered topic each time so every one gets reached; then
            // spare room goes to depth topics in turn, warm-ups' Learning techniques and the
            // rest of the list. Mastered topics get reviews only. Other companies and the
            // curriculum wait.
            if let Some(a) = active {
                // The list fills the time reviews leave, not the usual new-per-day count.
                let mut mods_today: HashSet<usize> = HashSet::new();
                // A note is read right before its warm-up, not stacked with other notes.
                let mut follow: Option<usize> = None;
                let mut checked: Option<usize> = None;
                loop {
                    let topics = &mut prep_topics[a];
                    let step_of = |t: &TopicQ, techs: &[TechQ]| -> Option<Step> {
                        let fresh =
                            |pi: &usize| !sim.contains_key(pi) && !today_problems.contains(pi);
                        // A first look starts with the note, and so does a pending re-read
                        // (a missed pattern check, or attempts that never got started).
                        let has_note = c.modules[t.module].techniques
                            [report.techniques[techs[t.ti].skill].technique]
                            .note
                            .is_some();
                        if !t.note_done && ((t.ramp && has_note) || techs[t.ti].note.is_some()) {
                            return Some(Step::Note);
                        }
                        if t.ramp && !t.warm_done {
                            if let Some(&pi) = techs[t.ti].queue.iter().find(|pi| fresh(pi)) {
                                return Some(Step::Warm(pi));
                            }
                        }
                        if let Some(&pi) = t.list.iter().find(|pi| fresh(pi)) {
                            return Some(Step::List(pi));
                        }
                        techs[t.ti]
                            .queue
                            .iter()
                            .find(|pi| fresh(pi))
                            .map(|&pi| Step::More(pi))
                    };
                    let minutes = |st: &Step| match st {
                        Step::Note => NOTE_MINUTES,
                        Step::Warm(pi) | Step::List(pi) | Step::More(pi) => {
                            ctx.new_minutes(&c.problems()[*pi])
                        }
                    };
                    let mod_placed = |m: usize, ts: &[TopicQ]| {
                        ts.iter()
                            .filter(|t| t.module == m)
                            .map(|t| t.placed)
                            .sum::<usize>()
                    };
                    // A topic with nothing left to practice is as covered as it can get.
                    for m in prep_mods[a]
                        .iter_mut()
                        .filter(|m| m.need > 0 && m.placed > 0)
                    {
                        let left = topics.iter().filter(|t| t.module == m.module).any(|t| {
                            t.list
                                .iter()
                                .chain(&techs[t.ti].queue)
                                .any(|pi| !sim.contains_key(pi) && !today_problems.contains(pi))
                        });
                        if !left && day < preps[a].date {
                            m.need = 0;
                            m.ready_by.get_or_insert(day);
                        }
                    }
                    let mods = &mut prep_mods[a];
                    let modq = |m: usize, ms: &[ModQ]| {
                        ms.iter()
                            .position(|x| x.module == m)
                            .expect("every topic has its module")
                    };
                    // 0: a depth topic's Learning technique, or a warm-up's one problem.
                    // 1: more for depth topics, in turn. 2: a warm-up topic's Learning
                    // technique. Never a mastered topic, nor the technique checked today.
                    let tier = |t: &TopicQ, techs: &[TechQ]| {
                        let m = &mods[modq(t.module, mods)];
                        let learning = techs[t.ti].stage == Stage::Learning;
                        if Some(t.ti) == checked {
                            return None;
                        }
                        match m.class {
                            TriageClass::Mastered => None,
                            TriageClass::Depth if learning && !techs[t.ti].new_today => Some(0),
                            TriageClass::Depth => Some(1),
                            TriageClass::Warmup if m.need > 0 => Some(0),
                            TriageClass::Warmup if learning => Some(2),
                            TriageClass::Warmup => None,
                        }
                    };
                    let mut cands: Vec<(u8, usize, Step)> = topics
                        .iter()
                        .enumerate()
                        .filter_map(|(i, t)| Some((tier(t, &techs)?, i, step_of(t, &techs)?)))
                        .filter(|(_, _, st)| fits(used, minutes(st)))
                        .collect();
                    cands.sort_by_key(|(tr, i, _)| {
                        let t = &topics[*i];
                        (
                            follow != Some(*i),
                            *tr,
                            mods_today.contains(&t.module),
                            mod_placed(t.module, topics),
                            std::cmp::Reverse(mods[modq(t.module, mods)].weight),
                            t.placed,
                            std::cmp::Reverse(t.weight),
                        )
                    });
                    // Past the triage work, one unseen check on a list problem first.
                    if cands.first().is_none_or(|c| c.0 > 0 && follow != Some(c.1))
                        && let Some((_, _, ti, pi)) = check_pick.take()
                        && !today_problems.contains(&pi)
                        && !techs[ti].new_today
                        && place_check(ti, pi, &mut used, &mut techs, &mut chosen)
                    {
                        checked = Some(ti);
                        placed_new += 1;
                        today_problems.insert(pi);
                        continue;
                    }
                    if let Some((_, i, st)) = cands.into_iter().next() {
                        follow = matches!(st, Step::Note).then_some(i);
                        let t = &mut topics[i];
                        mods_today.insert(t.module);
                        let ti = t.ti;
                        if let Step::Note = st {
                            let tech = &c.modules[t.module].techniques
                                [report.techniques[techs[ti].skill].technique];
                            t.note_done = true;
                            used += NOTE_MINUTES;
                            if day < preps[a].date {
                                let at = modq(t.module, mods);
                                mods[at].first.get_or_insert(day);
                            }
                            prep_undo.push((chosen.len(), Undo::Note(i)));
                            let item = match techs[ti].note.clone().filter(|_| !t.ramp) {
                                Some((path, reason)) => PlanItem {
                                    kind: ItemKind::Note,
                                    tag: Tag::Progress,
                                    problem: None,
                                    title: format!("Re-read: {}", tech.title),
                                    technique: Some(tech.title.clone()),
                                    minutes: NOTE_MINUTES,
                                    reason,
                                    note: Some(path),
                                    chips: vec![chip("book-open", "Re-read the note first".into())],
                                    check: false,
                                },
                                None => PlanItem {
                                    kind: ItemKind::Note,
                                    tag: Tag::New,
                                    problem: None,
                                    title: format!("Read: {}", tech.title),
                                    technique: Some(tech.title.clone()),
                                    minutes: NOTE_MINUTES,
                                    reason: format!(
                                        "You haven't practiced {} yet, so the note comes first and the problems after it will make sense.",
                                        skills::mid_sentence(&tech.title)
                                    ),
                                    note: tech
                                        .note
                                        .as_ref()
                                        .map(|n| n.to_string_lossy().replace('\\', "/")),
                                    chips: vec![chip("book-open", "Read the note first".into())],
                                    check: false,
                                },
                            };
                            chosen.push(Chosen {
                                item,
                                effect: Effect::Note(ti),
                            });
                            continue;
                        }
                        let (pi, warm) = match st {
                            Step::Warm(pi) => (pi, true),
                            Step::List(pi) | Step::More(pi) => (pi, false),
                            Step::Note => unreachable!("handled above"),
                        };
                        if warm {
                            t.warm_done = true;
                        }
                        t.list.retain(|&q| q != pi);
                        t.placed += 1;
                        let at = modq(t.module, mods);
                        let mq = &mut mods[at];
                        let took = mq.need > 0;
                        mq.need = mq.need.saturating_sub(1);
                        mq.placed += 1;
                        prep_own[a] += 1;
                        if day < preps[a].date {
                            mq.first.get_or_insert(day);
                        }
                        if took && mq.need == 0 && day < preps[a].date {
                            mq.ready_by = Some(day);
                        }
                        techs[ti].queue.retain(|&q| q != pi);
                        techs[ti].new_today = true;
                        prep_undo.push((chosen.len(), Undo::Problem(i, pi, warm, took)));
                        let p = &c.problems()[pi];
                        used += ctx.new_minutes(p);
                        placed_new += 1;
                        today_problems.insert(pi);
                        chosen.push(Chosen {
                            item: ctx.new_item(p, &weak_mods),
                            effect: Effect::New(Some(ti), pi),
                        });
                        continue;
                    }
                    // Out of topic work or room: the rest of the list in order, outside
                    // mastered topics and the technique checked today.
                    prep_qs[a].retain(|pi| !sim.contains_key(pi));
                    let Some(at) = prep_qs[a].iter().position(|&pi| {
                        let p = &c.problems()[pi];
                        !today_problems.contains(&pi)
                            && prep_mods[a]
                                .iter()
                                .all(|q| q.module != p.module || q.class != TriageClass::Mastered)
                            && checked.is_none_or(|ti| {
                                let s = &report.techniques[techs[ti].skill];
                                (s.module, s.technique) != (p.module, p.technique)
                            })
                            && fits(used, ctx.new_minutes(p))
                    }) else {
                        break;
                    };
                    let pi = prep_qs[a].remove(at).expect("position is in range");
                    let p = &c.problems()[pi];
                    let ti = techs.iter().position(|t| {
                        let s = &report.techniques[t.skill];
                        (s.module, s.technique) == (p.module, p.technique)
                    });
                    if let Some(ti) = ti {
                        techs[ti].queue.retain(|&q| q != pi);
                    }
                    used += ctx.new_minutes(p);
                    placed_new += 1;
                    today_problems.insert(pi);
                    chosen.push(Chosen {
                        item: ctx.new_item(p, &weak_mods),
                        effect: Effect::New(ti, pi),
                    });
                }
            }
            if active.is_none() {
                // Outside prep, the first slot goes to the current technique, unless it is
                // the only one and a check wants it; then the check and one reinforcement
                // problem for a technique that reads Solid short of the gate; then more
                // current work.
                for round in 0..2 {
                    let cap = if round == 0 {
                        slots
                            .saturating_sub(usize::from(check_pick.is_some()))
                            .min(1)
                    } else {
                        slots
                    };
                    while placed_new < cap {
                        let Some(ti) = current_technique(&techs) else {
                            break;
                        };
                        let Some(&pi) = techs[ti].queue.front() else {
                            break;
                        };
                        let p = &c.problems()[pi];
                        let m = ctx.new_minutes(p);
                        let note_m = if techs[ti].note.is_some() {
                            NOTE_MINUTES
                        } else {
                            0
                        };
                        if !fits(used, m + note_m) {
                            break;
                        }
                        techs[ti].new_today = true;
                        if let Some((path, reason)) = &techs[ti].note {
                            chosen.push(Chosen {
                                item: ctx.reread(p, path, reason),
                                effect: Effect::Note(ti),
                            });
                        }
                        used += m + note_m;
                        techs[ti].queue.pop_front();
                        placed_new += 1;
                        today_problems.insert(pi);
                        chosen.push(Chosen {
                            item: ctx.new_item(p, &weak_mods),
                            effect: Effect::New(Some(ti), pi),
                        });
                    }
                    if round == 1 {
                        break;
                    }
                    if let Some((_, _, ti, pi)) = check_pick.take().filter(|_| placed_new < slots)
                        && place_check(ti, pi, &mut used, &mut techs, &mut chosen)
                    {
                        placed_new += 1;
                        today_problems.insert(pi);
                    }
                    let reinforce = (0..techs.len())
                        .filter(|&i| {
                            let t = &techs[i];
                            t.queued
                                && t.stage == Stage::Solid
                                && !t.new_today
                                && t.last_new
                                    .is_none_or(|d| days_between(d, day) >= REINFORCE_GAP_DAYS)
                                && t.queue
                                    .front()
                                    .is_some_and(|pi| !today_problems.contains(pi))
                        })
                        // The one that has waited longest.
                        .min_by_key(|&i| (techs[i].last_new, techs[i].rank, techs[i].order));
                    if let Some(ti) = reinforce.filter(|_| placed_new < slots) {
                        let pi = techs[ti].queue[0];
                        let p = &c.problems()[pi];
                        let note_m = techs[ti].note.as_ref().map_or(0, |_| NOTE_MINUTES);
                        let m = ctx.new_minutes(p) + note_m;
                        if fits(used, m) {
                            used += m;
                            if let Some((path, reason)) = &techs[ti].note {
                                chosen.push(Chosen {
                                    item: ctx.reread(p, path, reason),
                                    effect: Effect::Note(ti),
                                });
                            }
                            techs[ti].queue.pop_front();
                            techs[ti].new_today = true;
                            placed_new += 1;
                            today_problems.insert(pi);
                            chosen.push(Chosen {
                                item: ctx.new_item(p, &weak_mods),
                                effect: Effect::New(Some(ti), pi),
                            });
                        }
                    }
                }
            }
        }

        // A short day's turn at new work that found nothing to place goes back to its reviews.
        let new_placed = chosen.iter().any(|ch| {
            matches!(
                ch.effect,
                Effect::New(..) | Effect::Note(_) | Effect::Check(..)
            )
        });
        if new_turn && !new_placed {
            for &(_, pi, s) in &due {
                let p = &c.problems()[pi];
                let m = ctx.review_minutes(p);
                if !today_problems.contains(&pi) && fits(used, m) {
                    used += m;
                    today_problems.insert(pi);
                    chosen.push(Chosen {
                        item: ctx.review(p, &s),
                        effect: Effect::Review(pi),
                    });
                }
            }
        }

        // 5. One targeted drill (timed rep, edge-case redo, spaced redo) per day.
        if let Some(pos) = pending.iter().position(|&(t, a)| {
            let pi = report.techniques[techs[t].skill].actions[a]
                .problem
                .expect("drills name a problem");
            !today_problems.contains(&pi) && sim.get(&pi).is_none_or(|s| s.due > day)
        }) {
            let (t, a) = pending[pos];
            let action = &report.techniques[techs[t].skill].actions[a];
            let pi = action.problem.expect("drills name a problem");
            let p = &c.problems()[pi];
            let m = ctx.review_minutes(p);
            if fits(used, m) {
                used += m;
                today_problems.insert(pi);
                let mut item = ctx.item(
                    ItemKind::Drill,
                    ctx.weak_or(p, Tag::Progress),
                    p,
                    m,
                    action.reason.clone(),
                );
                push_chip(
                    &mut item.chips,
                    match action.kind {
                        ActionKind::EdgeCaseRedo => {
                            Some(chip("crosshair", "Edge-case drill".into()))
                        }
                        ActionKind::TimedRep => Some(chip("timer", "Timed rep".into())),
                        ActionKind::SpacedRedo => Some(chip("repeat", "Spaced redo".into())),
                        _ => None,
                    },
                );
                push_chip(&mut item.chips, ctx.company_chip(p));
                chosen.push(Chosen {
                    item,
                    effect: Effect::Action(pos),
                });
            }
        }

        // 6. Keep sharp on days with nothing new: weakest, coldest started problems.
        if placed_new == 0 {
            let mut cands: Vec<(f64, Date, usize)> = sim
                .iter()
                .filter(|(p, s)| {
                    s.due > day
                        && !today_problems.contains(p)
                        && days_between(s.last, day) >= KEEP_SHARP_REST_DAYS
                })
                .map(|(&pi, s)| {
                    let p = &c.problems()[pi];
                    let need = report.of(p).map_or(0.0, Skill::need);
                    let r = if rel.contains_key(&(p.module, p.technique)) {
                        1.0
                    } else {
                        0.0
                    };
                    (need + r, s.last, pi)
                })
                .collect();
            cands.sort_by(|a, b| b.0.total_cmp(&a.0).then(a.1.cmp(&b.1)).then(a.2.cmp(&b.2)));
            let mut techs_used = HashSet::new();
            let mut n = 0;
            for (_, last, pi) in cands {
                let p = &c.problems()[pi];
                let m = ctx.review_minutes(p);
                if n >= KEEP_SHARP_PER_DAY || !fits(used, m) {
                    continue;
                }
                if !techs_used.insert((p.module, p.technique)) {
                    continue;
                }
                used += m;
                n += 1;
                let ago = days_between(last, day);
                let reason = match ctx.company(p) {
                    Some((co, _)) => {
                        format!(
                            "{co} leans on {}, and you last did this one {ago} days ago, so a quick pass keeps it fresh",
                            ctx.tech(p)
                        )
                    }
                    None => format!(
                        "You last did this one {ago} days ago, so a quick pass keeps it fresh"
                    ),
                };
                let mut item = ctx.item(ItemKind::Drill, Tag::Sharp, p, m, reason);
                item.chips.push(chip("rotate-ccw", "Keep sharp".into()));
                push_chip(&mut item.chips, ctx.company_chip(p));
                chosen.push(Chosen {
                    item,
                    effect: Effect::Drill(pi),
                });
            }
        }

        // 7. About once a week outside prep, a bank problem from a dream company's list whose
        // topic draws on a technique being worked on or mastered. It sits outside the skill
        // model, so it is the day's last item and never counts toward `new_per_day`.
        if active.is_none()
            && !review_only
            && last_bank.is_none_or(|d| days_between(d, day) >= BANK_GAP_DAYS)
        {
            let level_in = |m: usize| {
                techs
                    .iter()
                    .enumerate()
                    .filter(|&(i, t)| {
                        report.techniques[t.skill].module == m
                            && (Some(i) == current_now || t.stage == Stage::Mastered)
                    })
                    .map(|(_, t)| report.techniques[t.skill].level())
                    .max()
            };
            let pick = bank_list.iter().find_map(|(_, pi, co, mods)| {
                if sim.contains_key(pi) || today_problems.contains(pi) {
                    return None;
                }
                let level = mods.iter().filter_map(|&m| level_in(m)).max()?;
                (!holds_back(settings.job, &c.problems()[*pi], level)).then_some((*pi, *co))
            });
            if let Some((pi, co)) = pick {
                let p = &c.problems()[pi];
                let m = ctx.new_minutes(p);
                if fits(used, m) {
                    today_problems.insert(pi);
                    let mut item = ctx.item(ItemKind::New, Tag::New, p, m, reason::bank(co));
                    item.chips = vec![chip("building-2", format!("On your {co} practice set"))];
                    chosen.push(Chosen {
                        item,
                        effect: Effect::Bank(pi),
                    });
                }
            }
        }

        // Pack into sessions; only what fits takes effect, the rest rolls forward.
        let minutes: Vec<u32> = chosen.iter().map(|ch| ch.item.minutes).collect();
        // Moved blocks take the trailing items, so the usual sessions keep their leading ones.
        let mut split = minutes.len();
        if !moved_wins.is_empty() {
            let mut tail = 0;
            while split > 0 && (split == minutes.len() || tail + minutes[split - 1] <= moved_room) {
                tail += minutes[split - 1];
                split -= 1;
            }
        }
        let (mut slots, fitted) = pack(&windows, &minutes[..split], session_minutes);
        let (more, extra) = pack(&moved_wins, &minutes[fitted..], session_minutes);
        slots.extend(
            more.into_iter()
                .map(|(s, e, idx)| (s, e, idx.into_iter().map(|i| i + fitted).collect())),
        );
        slots.sort_by_key(|s| s.0);
        let fitted = fitted + extra;
        // Topic progress placed on items that didn't fit goes back as it was.
        if let Some(a) = active {
            for (idx, u) in prep_undo.into_iter().rev().filter(|(i, _)| *i >= fitted) {
                match u {
                    Undo::Note(i) => {
                        let t = &mut prep_topics[a][i];
                        t.note_done = false;
                        if let Some(m) = prep_mods[a].iter_mut().find(|m| m.module == t.module)
                            && m.first == Some(day)
                            && m.placed == 0
                        {
                            m.first = None;
                        }
                    }
                    Undo::Problem(i, pi, warm, took) => {
                        let t = &mut prep_topics[a][i];
                        t.placed -= 1;
                        prep_own[a] -= 1;
                        if let Some(m) = prep_mods[a].iter_mut().find(|m| m.module == t.module) {
                            m.need += usize::from(took);
                            m.placed -= 1;
                            if m.ready_by == Some(day) {
                                m.ready_by = None;
                            }
                            if m.first == Some(day) && m.placed == 0 {
                                m.first = None;
                            }
                        }
                        if warm {
                            t.warm_done = false;
                        } else if preps[a].has(pi) {
                            t.list.push_front(pi);
                        }
                    }
                }
                let _ = idx;
            }
        }
        // Today's topic is the first one whose work actually fit today.
        if day == today {
            prep_today = active.and_then(|a| {
                chosen.iter().take(fitted).find_map(|ch| match &ch.effect {
                    Effect::New(Some(ti), _) | Effect::Note(ti) => {
                        let m = report.techniques[techs[*ti].skill].module;
                        prep_mods[a]
                            .iter()
                            .any(|q| q.module == m && q.class != TriageClass::Mastered)
                            .then_some(m)
                    }
                    _ => None,
                })
            });
        }
        // New work for another interview's topics, or before its prep starts, counts toward
        // its checklist too: practice is practice, whichever list put it here.
        for ch in chosen.iter().take(fitted) {
            let (ti, pi) = match ch.effect {
                Effect::New(Some(ti), pi) => (ti, Some(pi)),
                Effect::Note(ti) => (ti, None),
                _ => continue,
            };
            for b in (0..preps.len()).filter(|&b| Some(b) != active && day < preps[b].date) {
                let Some(t) = prep_topics[b].iter_mut().find(|t| t.ti == ti) else {
                    continue;
                };
                let Some(pi) = pi else {
                    t.note_done = true;
                    continue;
                };
                t.warm_done = true;
                t.list.retain(|&q| q != pi);
                t.placed += 1;
                if let Some(m) = prep_mods[b].iter_mut().find(|m| m.module == t.module) {
                    m.placed += 1;
                    m.first.get_or_insert(day);
                    if m.need > 0 {
                        m.need -= 1;
                        if m.need == 0 {
                            m.ready_by = Some(day);
                        }
                    }
                }
            }
        }
        let mut chosen: Vec<Option<Chosen>> = chosen.into_iter().map(Some).collect();
        for ch in chosen.iter_mut().skip(fitted).rev() {
            if let Some(Chosen {
                effect: Effect::Check(ti, pi),
                ..
            }) = ch
            {
                techs[*ti].queue.push_front(*pi);
                ch.take();
                continue;
            }
            if let Some(Chosen {
                effect: Effect::New(ti, pi),
                ..
            }) = ch.take()
            {
                if let Some(ti) = ti {
                    techs[ti].queue.push_front(pi);
                }
                if let Some(a) = active.filter(|&a| preps[a].has(pi)) {
                    prep_qs[a].push_front(pi);
                }
            }
        }
        let mut done_actions = Vec::new();
        let mut sessions = Vec::new();
        let mut bank_today = None;
        for (n, (s, e, idx)) in slots.into_iter().enumerate() {
            let mut items = Vec::new();
            for i in idx {
                let ch = chosen[i].take().expect("each item packs once");
                match ch.effect {
                    Effect::Review(pi) => {
                        let st = sim.get_mut(&pi).expect("reviews come from sim");
                        if day > st.last {
                            st.rung = (st.rung + 1).min(RUNGS.len() as i32 - 1);
                        }
                        let topic = Some(c.problems()[pi].module);
                        st.due =
                            add_days(day, schedule::interval_days(st.rung, recall.scale(topic)));
                        st.last = day;
                        passes_since += 1;
                        let p = &c.problems()[pi];
                        if let Some(&ti) = tech_of.get(&(p.module, p.technique)) {
                            sim_attempt(
                                &mut techs[ti],
                                &sim,
                                &c.modules[p.module].techniques[p.technique].problems,
                            );
                        }
                    }
                    Effect::New(ti, pi) => {
                        sim.insert(
                            pi,
                            Sim {
                                rung: 0,
                                due: add_days(day, RUNGS[0]),
                                last: day,
                            },
                        );
                        if let Some(ti) = ti {
                            let t = &mut techs[ti];
                            t.last_new = Some(day);
                            if t.stage == Stage::Learning {
                                t.stage = Stage::Solid;
                                t.regressed = false;
                            }
                            let p = &c.problems()[pi];
                            sim_attempt(
                                t,
                                &sim,
                                &c.modules[p.module].techniques[p.technique].problems,
                            );
                        }
                        passes_since += 1;
                    }
                    Effect::Note(ti) => techs[ti].note = None,
                    Effect::Check(ti, pi) => {
                        sim.insert(
                            pi,
                            Sim {
                                rung: 0,
                                due: add_days(day, RUNGS[0]),
                                last: day,
                            },
                        );
                        techs[ti].stage = Stage::Mastered;
                        techs[ti].last_new = Some(day);
                        passes_since += 1;
                    }
                    Effect::Bank(pi) => {
                        sim.insert(
                            pi,
                            Sim {
                                rung: 0,
                                due: add_days(day, RUNGS[0]),
                                last: day,
                            },
                        );
                        last_bank = Some(day);
                        bank_today = Some(pi);
                        passes_since += 1;
                    }
                    Effect::Drill(pi) => {
                        if let Some(st) = sim.get_mut(&pi) {
                            st.last = day;
                        }
                    }
                    Effect::Action(pos) => done_actions.push(pos),
                    Effect::Mock => last_mock = Some(day),
                    Effect::Checkpoint => {
                        last_ck = Some(day);
                        passes_since = 0;
                    }
                }
                items.push(ch.item);
            }
            interleave(&mut items);
            let minutes = items.iter().map(|i| i.minutes).sum();
            let moved_from = moved_in
                .iter()
                .find(|&&(ms, me, _)| ms <= s && s < me)
                .map(|m| m.2.to_string());
            sessions.push(Session {
                id: format!("{day}-{}", n + 1),
                start_ms: local_ts(day, s, tz).as_millisecond(),
                end_ms: local_ts(day, e, tz).as_millisecond(),
                minutes,
                title: session_title(&items),
                items,
                moved_from,
            });
        }
        space_checks(c, &mut sessions);
        for t in techs.iter_mut().filter(|t| t.stage == Stage::Mastered) {
            t.mastered_on.get_or_insert(day);
        }
        // A depth topic is done the day none of its techniques reads Learning any more.
        for b in (0..preps.len()).filter(|&b| day < preps[b].date) {
            for m in prep_mods[b]
                .iter_mut()
                .filter(|m| m.class == TriageClass::Depth && m.ready_by.is_none())
            {
                if prep_topics[b]
                    .iter()
                    .all(|t| t.module != m.module || techs[t.ti].stage != Stage::Learning)
                {
                    m.ready_by = Some(day);
                }
            }
        }
        // The bank problem stays last, whatever the session's reordering did.
        if let Some(id) = bank_today.map(|pi| c.problems()[pi].id.as_str())
            && let Some(items) = sessions.last_mut().map(|s| &mut s.items)
            && let Some(k) = items.iter().position(|i| i.problem.as_deref() == Some(id))
        {
            let it = items.remove(k);
            items.push(it);
        }
        if day_cap > 0 {
            last_had_new = (day == today && new_today > 0)
                || sessions
                    .iter()
                    .flat_map(|s| &s.items)
                    .any(|i| matches!(i.kind, ItemKind::New | ItemKind::Note));
        }
        done_actions.sort_unstable();
        for pos in done_actions.into_iter().rev() {
            pending.remove(pos);
        }
        days.push(Day {
            date: day.to_string(),
            weekday: weekday_name(day.weekday()).into(),
            rest: sessions.is_empty(),
            minutes: sessions.iter().map(|s| s.minutes).sum(),
            sessions,
            cap: day_cap,
            off,
            windows: full_windows
                .iter()
                .map(|&(s, e)| Span {
                    start: hhmm(s),
                    end: hhmm(e),
                })
                .collect(),
        });
        day = add_days(day, 1);
    }

    let summary = summarize(&days, today, interview);
    // Each interview's checklist; the one today's new work is for is also `prep`.
    let now_ts = now;
    let readiness: Vec<PrepCover> = preps
        .iter()
        .enumerate()
        .filter(|(_, pp)| pp.date <= end)
        .map(|(i, pp)| {
            let ids: HashSet<&str> = prep_left[i]
                .iter()
                .map(|&pi| c.problems()[pi].id.as_str())
                .collect();
            let date = pp.date.to_string();
            PrepCover {
                company: pp.title.clone(),
                slug: pp.slug.clone(),
                left: ids.len(),
                planned: days
                    .iter()
                    .filter(|d| d.date < date)
                    .flat_map(|d| d.sessions.iter().flat_map(|s| &s.items))
                    .filter(|it| {
                        it.kind == ItemKind::New
                            && it.problem.as_deref().is_some_and(|id| ids.contains(id))
                    })
                    .count(),
                topics: prep_mods[i]
                    .iter()
                    .map(|m| PrepTopic {
                        module: c.modules[m.module].id.clone(),
                        title: c.modules[m.module].title.clone(),
                        status: m.class.status().into(),
                        ready_by: m.ready_by.map(|d| d.to_string()),
                        practiced_by: m.first.map(|d| d.to_string()),
                        from_leetcode: m.from_leetcode,
                        why: if m.class == TriageClass::Mastered {
                            None
                        } else {
                            topic_why(
                                c,
                                &report,
                                &states,
                                now_ts,
                                m.module,
                                prep_topics[i]
                                    .iter()
                                    .filter(|t| t.module == m.module)
                                    .map(|t| techs[t.ti].skill),
                            )
                        },
                    })
                    .collect(),
                today: (prep_on(&preps, today) == Some(i))
                    .then(|| prep_today.map(|m| c.modules[m].title.clone()))
                    .flatten(),
                starts: add_days(pp.date, -pp.lead).max(today).to_string(),
                early: pp.lead > PREP_DAYS,
                date,
            }
        })
        .collect();
    let prep = prep_on(&preps, today).and_then(|i| {
        let date = preps[i].date.to_string();
        readiness
            .iter()
            .find(|r| r.slug == preps[i].slug && r.date == date)
            .cloned()
    });
    let short: Vec<Shortfall> = preps
        .iter()
        .enumerate()
        .map(|(i, pp)| Shortfall {
            // An interview past the plan's end has no checklist, so it never pulls prep earlier.
            need: if pp.date > end {
                0
            } else {
                prep_mods[i]
                    .iter()
                    .map(|m| match m.class {
                        TriageClass::Depth => prep_topics[i]
                            .iter()
                            .filter(|t| t.module == m.module && m.ready_by.is_none())
                            .filter(|t| techs[t.ti].stage == Stage::Learning)
                            .count(),
                        _ => m.need,
                    })
                    .sum()
            },
            placed: prep_own[i],
            days: prep_days[i],
            lead: pp.lead,
            until: days_between(today, pp.date),
        })
        .collect();
    let dream = if prep.is_none() {
        dream_cover(c, &rel, &report, &stages, lc.as_ref(), &days, settings)
    } else {
        None
    };
    let mastered = mastered_moments(c, events, &stages, &attempts, settings, now, tz);
    let mastering = queue_now.first().map(|&ti| {
        let s = &report.techniques[techs[ti].skill];
        let (module, tech) = (
            &c.modules[s.module],
            &c.modules[s.module].techniques[s.technique],
        );
        let mut milestone_mods: Vec<usize> = focus_mods
            .iter()
            .copied()
            .chain(rel.keys().map(|k| k.0))
            .filter(|&m| !c.modules[m].bank)
            .collect();
        milestone_mods.sort_unstable();
        milestone_mods.dedup();
        let mut milestones: Vec<(Date, usize)> = milestone_mods
            .into_iter()
            .filter_map(|m| {
                let own: Vec<&TechQ> = techs
                    .iter()
                    .filter(|t| t.queued && report.techniques[t.skill].module == m)
                    .collect();
                let already = own.iter().all(|t| {
                    let k = &report.techniques[t.skill];
                    stages
                        .get(&(k.module, k.technique))
                        .is_some_and(|x| x.stage == Stage::Mastered)
                });
                if own.is_empty() || already {
                    return None;
                }
                own.iter()
                    .map(|t| t.mastered_on)
                    .collect::<Option<Vec<Date>>>()
                    .and_then(|ds| ds.into_iter().max())
                    .map(|d| (d, m))
            })
            .collect();
        milestones.sort_unstable();
        Mastering {
            module: module.id.clone(),
            module_title: module.title.clone(),
            technique: tech.id.clone(),
            technique_title: tech.title.clone(),
            focus: focus_mods.contains(&s.module),
            stage: match stages.get(&(s.module, s.technique)).map(|m| m.stage) {
                Some(Stage::Gate) => "gate",
                Some(Stage::Solid) => "solid",
                _ => "learning",
            }
            .into(),
            problems: tech
                .problems
                .iter()
                .map(|&pi| {
                    let p = &c.problems()[pi];
                    MasteringProblem {
                        id: p.id.clone(),
                        title: p.title.clone(),
                        state: states
                            .get(&p.id)
                            .map_or(Status::Unseen, |st| st.status)
                            .as_str()
                            .into(),
                    }
                })
                .collect(),
            reviews_waiting: tech
                .problems
                .iter()
                .filter(|&&pi| {
                    states.get(&c.problems()[pi].id).is_some_and(|st| {
                        st.status != Status::Unseen && st.due.is_some_and(|d| d <= now)
                    })
                })
                .count(),
            up_next: queue_now[1..]
                .iter()
                .take(3)
                .map(|&i| {
                    let s = &report.techniques[techs[i].skill];
                    UpNext {
                        technique_title: c.modules[s.module].techniques[s.technique].title.clone(),
                        module_title: c.modules[s.module].title.clone(),
                        focus: focus_mods.contains(&s.module),
                    }
                })
                .collect(),
            milestones: milestones
                .into_iter()
                .map(|(d, m)| Milestone {
                    module_title: c.modules[m].title.clone(),
                    date: d.to_string(),
                    focus: focus_mods.contains(&m),
                })
                .collect(),
            mastered: mastered.clone(),
        }
    });
    Ok((
        Plan {
            version: 1,
            generated_ms: now.as_millisecond(),
            tz: tz_name.to_string(),
            start: today.to_string(),
            end: days.last().map_or(today.to_string(), |d| d.date.clone()),
            interview_date: interview.map(|d| d.to_string()),
            interviews: settings
                .interviews
                .iter()
                .filter(|i| i.date >= today.to_string())
                .map(|i| Interview {
                    name: i.company.as_deref().and_then(|s| company_name(c, s)),
                    ..i.clone()
                })
                .collect(),
            pace,
            days,
            forecast: Vec::new(),
            summary,
            notes: Vec::new(),
            mastering,
            mastered,
            dream,
            prep,
            readiness,
            current: current_title,
            held_back: report
                .techniques
                .iter()
                .map(|s| {
                    s.unseen
                        .iter()
                        .filter(|&&pi| holds_back(settings.job, &c.problems()[pi], s.level()))
                        .count()
                })
                .sum(),
        },
        short,
    ))
}

/// Techniques mastered since the start of the last day with practice before today (today
/// when there is none), newest first. One mastered with nothing unseen left counts from
/// the moment it read so.
fn mastered_moments(
    c: &Catalog,
    events: &[Event],
    stages: &HashMap<(usize, usize), mastery::TechMastery>,
    attempts: &[Attempt],
    settings: &Settings,
    now: Timestamp,
    tz: &TimeZone,
) -> Vec<MasteredTech> {
    let today = local_day(now, tz);
    let since = attempts
        .iter()
        .filter(|a| a.mode != mode::LEETCODE)
        .filter_map(|a| a.end)
        .map(|t| local_day(t, tz))
        .filter(|d| *d < today)
        .max()
        .unwrap_or(today)
        .to_zoned(tz.clone())
        .map_or(now, |z| z.timestamp());
    let mut out: Vec<(Timestamp, usize, usize, MasteredTech)> = stages
        .values()
        .filter(|m| m.stage == Stage::Mastered)
        .filter_map(|m| {
            let at = match m.mastered_at {
                Some(t) => Some(t).filter(|t| *t >= since)?,
                None => {
                    mastery::out_of_unseen_at(c, events, (m.module, m.technique), since, now, tz)?
                }
            };
            let pi = m
                .checked_with
                .as_deref()
                .and_then(|id| c.problem(id))
                .map(|p| p.order);
            let company = pi.and_then(|pi| {
                settings.target_companies.iter().find_map(|s| {
                    c.playlists
                        .iter()
                        .find(|pl| company_slug(&pl.id) == s || pl.id == *s)
                        .filter(|pl| pl.entries.iter().any(|e| e.problem == Some(pi)))
                        .map(|pl| company_slug(&pl.id).to_string())
                })
            });
            Some((
                at,
                m.module,
                m.technique,
                MasteredTech {
                    technique_title: c.modules[m.module].techniques[m.technique].title.clone(),
                    checked_with: m.checked_with.clone(),
                    company,
                    at: at.to_string(),
                },
            ))
        })
        .collect();
    out.sort_by(|a, b| b.0.cmp(&a.0).then((a.1, a.2).cmp(&(b.1, b.2))));
    out.into_iter().map(|x| x.3).collect()
}

fn weekday_long(d: Date) -> &'static str {
    [
        "Monday",
        "Tuesday",
        "Wednesday",
        "Thursday",
        "Friday",
        "Saturday",
        "Sunday",
    ][d.weekday().to_monday_zero_offset() as usize]
}

/// "today", "tomorrow", "Sunday" (this week) or "Nov 23".
fn day_name(d: Date, today: Date) -> String {
    match days_between(today, d) {
        0 => "today".into(),
        1 => "tomorrow".into(),
        2..=6 => weekday_long(d).into(),
        _ => d.strftime("%b %-d").to_string(),
    }
}

/// The days the plan first reviews these problems on, in date order.
fn review_days(plan: &Plan, problems: &HashSet<&str>) -> Vec<Date> {
    let mut seen = HashSet::new();
    let mut out = Vec::new();
    for d in &plan.days {
        let mut hit = false;
        for p in d
            .sessions
            .iter()
            .flat_map(|s| &s.items)
            .filter(|i| i.kind == ItemKind::Review)
            .filter_map(|i| i.problem.as_deref())
            .filter(|p| problems.contains(p))
        {
            hit |= seen.insert(p);
        }
        if hit && let Ok(date) = d.date.parse() {
            out.push(date);
        }
    }
    out
}

/// The interview's company, for copy: the first target company's playlist title.
fn company_title(c: &Catalog, settings: &Settings) -> Option<String> {
    company_name(
        c,
        next_company(settings).or(settings.target_companies.first())?,
    )
}

/// The dream companies' checklist: each module their lists lean on, `mastered` once every
/// technique in it is, otherwise `depth`, worked until its weakest listed technique reads
/// Solid, with when the plan first practices it and when it gets there (today when it
/// already does). With no interview there is no triage, so nothing is a warm-up.
fn dream_cover(
    c: &Catalog,
    rel: &HashMap<(usize, usize), Vec<(String, usize)>>,
    report: &Report,
    stages: &HashMap<(usize, usize), mastery::TechMastery>,
    lc: Option<&crate::leetcode::Import>,
    days: &[Day],
    settings: &Settings,
) -> Option<PrepCover> {
    let names: Vec<String> = settings
        .target_companies
        .iter()
        .filter_map(|s| company_name(c, s))
        .collect();
    if names.is_empty() {
        return None;
    }
    // (module, need, weight, from LeetCode)
    let mut mods: Vec<(usize, usize, usize, bool)> = Vec::new();
    for (&(m, t), sets) in rel {
        let module = &c.modules[m];
        if module.bank || module.id.contains("mixed") {
            continue;
        }
        let Some(s) = report.get(m, t) else { continue };
        let lc_ready = s.evidence.attempts == 0 && lc.is_some_and(|i| i.strong(&module.id));
        let need = if lc_ready { 0 } else { need_of(s.level()) };
        let weight: usize = sets.iter().map(|x| x.1).sum();
        match mods.iter_mut().find(|x| x.0 == m) {
            Some(x) => {
                x.1 = x.1.max(need);
                x.2 += weight;
                x.3 &= lc_ready || need == 0;
            }
            None => mods.push((m, need, weight, lc_ready)),
        }
    }
    if mods.is_empty() {
        return None;
    }
    mods.sort_by_key(|x| (std::cmp::Reverse(x.2), x.0));
    let topics = mods
        .into_iter()
        .map(|(m, need, _, lc_ready)| {
            let mut placed = 0;
            let (mut first, mut ready_by) = (None, None);
            for d in days {
                for it in d.sessions.iter().flat_map(|s| &s.items) {
                    let here = it
                        .problem
                        .as_deref()
                        .and_then(|id| c.problem(id))
                        .is_some_and(|p| p.module == m);
                    if it.kind == ItemKind::New && here {
                        placed += 1;
                        first.get_or_insert(d.date.clone());
                        if need > 0 && placed == need {
                            ready_by.get_or_insert(d.date.clone());
                        }
                    }
                }
            }
            let mut own = stages.values().filter(|x| x.module == m).peekable();
            let mastered = own.peek().is_some() && own.all(|x| x.stage == Stage::Mastered);
            let start = days.first().map(|d| d.date.clone());
            PrepTopic {
                module: c.modules[m].id.clone(),
                title: c.modules[m].title.clone(),
                status: if mastered { "mastered" } else { "depth" }.into(),
                ready_by: match (mastered, need) {
                    (true, _) => None,
                    (false, 0) => start,
                    _ => ready_by,
                },
                practiced_by: if mastered || need == 0 { None } else { first },
                from_leetcode: !mastered && need == 0 && lc_ready,
                why: None,
            }
        })
        .collect();
    Some(PrepCover {
        company: and_list(&names),
        slug: String::new(),
        date: days.last().map(|d| d.date.clone()).unwrap_or_default(),
        left: 0,
        planned: 0,
        topics,
        today: None,
        starts: String::new(),
        early: false,
    })
}

/// What your results show about a topic that isn't ready yet: the cause most tries on its
/// weakest listed technique ran into, and its reviews that are due.
fn topic_why(
    c: &Catalog,
    report: &Report,
    states: &HashMap<String, State>,
    now: Timestamp,
    module: usize,
    skills: impl Iterator<Item = usize>,
) -> Option<String> {
    let weakest = skills
        .map(|i| &report.techniques[i])
        .filter(|s| s.evidence.attempts > 0)
        .min_by(|a, b| a.mastery.total_cmp(&b.mastery));
    let cause = weakest.and_then(|s| {
        let k = s.cause?;
        let n = s.cause_count(k);
        let you = k.you();
        match n {
            0 => None,
            1 => Some(format!("once, you {you}")),
            2 => Some(format!("twice, you {you}")),
            n => Some(format!("{n} times, you {you}")),
        }
    });
    let due = states
        .iter()
        .filter(|(id, st)| {
            st.due.is_some_and(|d| d <= now) && c.problem(id).is_some_and(|p| p.module == module)
        })
        .count();
    let due = match due {
        0 => None,
        1 => Some("one of its reviews is waiting".to_string()),
        n => Some(format!("{n} of its reviews are waiting")),
    };
    match (cause, due) {
        (Some(a), Some(b)) => Some(format!("{a}, and {b}")),
        (a, b) => a.or(b),
    }
}

/// The company whose interview is `COMPANY_MOCK_DAYS` after `day`: that day gets its mock.
fn company_mock_on(c: &Catalog, settings: &Settings, day: Date) -> Option<String> {
    settings
        .interviews
        .iter()
        .filter_map(|iv| Some((iv.company.as_deref()?, iv.date.parse::<Date>().ok()?)))
        .find(|(_, d)| days_between(day, *d) == COMPANY_MOCK_DAYS)
        .and_then(|(slug, _)| company_name(c, slug))
}

/// The company of the interview the plan paces toward, if it names one.
fn next_company(settings: &Settings) -> Option<&String> {
    settings
        .interviews
        .iter()
        .find(|i| Some(&i.date) == settings.interview_date.as_ref())
        .and_then(|i| i.company.as_ref())
}

fn company_name(c: &Catalog, slug: &str) -> Option<String> {
    c.playlists
        .iter()
        .find(|pl| company_slug(&pl.id) == slug || pl.id == slug)
        .map(|pl| pl.title.clone())
}

const BACKLOG_REVIEWS: usize = 20;
const CRAM_DAYS: i64 = 7;
const GREAT_DAY_EXTRA: usize = 2;
const AWAY_DAYS: i64 = 3;
/// Days after an interview its "back on" line can still show.
const RESUME_NOTE_DAYS: i64 = 7;

/// What changed since yesterday's plan, newest first. Never adds load or blame; each
/// note says what moved, in counts, and what it means for the date.
fn notes(
    c: &Catalog,
    events: &[Event],
    settings: &Settings,
    now: Timestamp,
    tz: &TimeZone,
    plan: &Plan,
) -> Vec<Note> {
    let today = local_day(now, tz);
    let mut out = Vec::new();
    let interview = settings
        .interview_date
        .as_deref()
        .and_then(|d| d.parse::<Date>().ok());
    let who = company_title(c, settings).map_or("Your interview".to_string(), |t| {
        format!("Your {t} interview")
    });
    if let Some(d) = interview.filter(|d| *d <= today) {
        let title = if d == today {
            format!("{who} is today.")
        } else {
            format!("{who} was {}. How did it go?", d.strftime("%b %-d"))
        };
        // On the day itself the interview hasn't happened yet, so the note wishes luck.
        let (body, set_label) = if d == today {
            (
                "Good luck! When it's done, add your next interview to plan toward it, or keep practicing on a rolling four weeks.",
                "Add your next interview",
            )
        } else {
            (
                "Set a new date to plan toward it, or keep practicing on a rolling four weeks.",
                "Set a new date",
            )
        };
        out.push(Note {
            kind: "date_passed".into(),
            title,
            body: body.into(),
            actions: vec![
                NoteAction {
                    kind: "set_date".into(),
                    label: set_label.into(),
                    value: None,
                },
                NoteAction {
                    kind: "clear_date".into(),
                    label: "Keep practicing without a date".into(),
                    value: None,
                },
            ],
        });
    }
    // Back from an interview with no prep running: the first plan with no practice since.
    let target = |id: &str| c.problem(id).map_or(SignedDuration::ZERO, target_of);
    let attempts = schedule::attempts(events, target);
    let past = settings
        .interviews
        .iter()
        .filter_map(|i| Some((i.date.parse::<Date>().ok()?, i)))
        .filter(|(d, _)| *d < today)
        .max_by_key(|(d, _)| *d);
    if let Some((d, iv)) = past
        && plan.prep.is_none()
        && days_between(d, today) <= RESUME_NOTE_DAYS
        && let Some(tech) = &plan.current
        && !attempts
            .iter()
            .any(|a| a.end.is_some_and(|e| local_day(e, tz) > d))
    {
        let tech = skills::mid_sentence(tech);
        // The "how did it go?" note for the same interview carries the line instead.
        if let Some(n) = out
            .iter_mut()
            .find(|n| n.kind == "date_passed" && interview == Some(d))
        {
            n.body = format!(
                "You're back on {tech}, so new problems go to it until it's solid. {}",
                n.body
            );
        } else {
            let who = iv
                .company
                .as_deref()
                .and_then(|s| company_name(c, s))
                .map_or("Your interview".to_string(), |n| {
                    format!("Your {n} interview")
                });
            out.push(Note {
                kind: "resume".into(),
                title: format!("{who} is done, so you're back on {tech}"),
                body: "New problems go to it again until it's solid, and your reviews carry on as before"
                    .into(),
                actions: Vec::new(),
            });
        }
    }
    if let Some(n) = plan.summary.days_left.filter(|n| *n < CRAM_DAYS) {
        let left = if n == 1 {
            "1 day to go.".to_string()
        } else {
            format!("{n} days to go.")
        };
        out.push(Note {
            kind: "cram".into(),
            title: left,
            // Inside the review-only tail, mocks and "new topics stop" no longer apply.
            body: if n <= REVIEW_ONLY_DAYS {
                "From here it's reviews only, to keep what you already know fresh.".to_string()
            } else {
                format!(
                    "The plan is mostly reviews now, with a mock every {MOCK_EVERY_DAYS_NEAR} days. New topics stop {REVIEW_ONLY_DAYS} days before."
                )
            },
            actions: Vec::new(),
        });
    }

    let finished_on = |d: Date| {
        attempts
            .iter()
            .filter(|a| a.outcome != Outcome::None && a.end.is_some_and(|e| local_day(e, tz) == d))
            .collect::<Vec<_>>()
    };
    let last = attempts
        .iter()
        .filter(|a| a.outcome != Outcome::None)
        .filter_map(|a| a.end)
        .max()
        .map(|t| local_day(t, tz));
    let states = schedule::compute(events, target, |id| c.problem(id).map(|p| p.module), tz);
    // Due today counts too, so the away note's number matches Today's review count.
    let overdue: HashSet<&str> = states
        .iter()
        .filter(|(_, st)| {
            st.status != Status::Unseen && st.due.is_some_and(|t| local_day(t, tz) <= today)
        })
        .map(|(id, _)| id.as_str())
        .collect();
    let yesterday = add_days(today, -1);
    // Yesterday's plan as it stood that morning, from the history before it.
    let yesterday_plan = || {
        let start = yesterday.to_zoned(tz.clone()).ok()?.timestamp();
        let before: Vec<Event> = events.iter().filter(|e| e.time < start).cloned().collect();
        build(c, &before, settings, start, tz, "").ok()
    };
    let gap = last.map(|l| days_between(l, today));
    match gap {
        Some(g) if g >= AWAY_DAYS => {
            let since = add_days(last.expect("gap"), 1);
            let when = if days_between(since, today) <= 6 {
                weekday_long(since).to_string()
            } else {
                since.strftime("%b %-d").to_string()
            };
            let body = match (overdue.len(), review_days(plan, &overdue).last()) {
                (0, _) | (_, None) => {
                    "Welcome back! Nothing is overdue, so the plan picks up right where you left off.".to_string()
                }
                (n, Some(end)) => format!(
                    "Welcome back! Your {n} {} spread over the next {} days, so no day goes past your daily time.",
                    if n == 1 { "review is" } else { "reviews are" },
                    days_between(today, *end) + 1
                ),
            };
            out.push(Note {
                kind: "away".into(),
                title: format!("You've been away since {when}."),
                body,
                actions: Vec::new(),
            });
        }
        Some(2) => {
            if let Some(yp) = yesterday_plan()
                && yp
                    .days
                    .first()
                    .is_some_and(|d| d.date == yesterday.to_string() && !d.sessions.is_empty())
            {
                let missed: HashSet<&str> = yp.days[0]
                    .sessions
                    .iter()
                    .flat_map(|s| &s.items)
                    .filter(|i| i.kind == ItemKind::Review)
                    .filter_map(|i| i.problem.as_deref())
                    .filter(|p| overdue.contains(p))
                    .collect();
                let landed = review_days(plan, &missed);
                let mut body = if missed.is_empty() {
                    "We moved its work into your next free windows, so nothing is lost".to_string()
                } else {
                    let names: Vec<String> = landed.iter().map(|d| day_name(*d, today)).collect();
                    let n = missed.len();
                    format!(
                        "We moved its {n} {} into {}",
                        if n == 1 { "review" } else { "reviews" },
                        and_list(&names)
                    )
                };
                if !missed.is_empty()
                    && landed
                        .last()
                        .is_some_and(|d| days_between(yesterday, *d) <= 1)
                {
                    body += ". Nothing is more than a day late";
                }
                out.push(Note {
                    kind: "missed".into(),
                    title: format!("{}'s session didn't happen.", weekday_long(yesterday)),
                    body,
                    actions: Vec::new(),
                });
            }
        }
        Some(1) => {
            if let Some(yp) = yesterday_plan()
                && let Some(d0) = yp.days.first().filter(|d| d.date == yesterday.to_string())
            {
                let planned = d0
                    .sessions
                    .iter()
                    .flat_map(|s| &s.items)
                    .filter(|i| i.problem.is_some())
                    .count();
                let done: HashSet<&str> = finished_on(yesterday)
                    .iter()
                    .filter(|a| a.outcome == Outcome::Pass)
                    .map(|a| a.problem.as_str())
                    .collect();
                if planned > 0 && done.len() >= planned + GREAT_DAY_EXTRA {
                    out.push(Note {
                        kind: "great_day".into(),
                        title: format!(
                            "You cleared {} problems yesterday, {} more than planned!",
                            done.len(),
                            done.len() - planned
                        ),
                        body: "All of it counts, and the plan now picks up from where you got to"
                            .into(),
                        actions: Vec::new(),
                    });
                }
            }
        }
        _ => {}
    }

    let due_now: HashSet<&str> = states
        .iter()
        .filter(|(_, st)| {
            st.status != Status::Unseen && st.due.is_some_and(|t| local_day(t, tz) <= today)
        })
        .map(|(id, _)| id.as_str())
        .collect();
    if due_now.len() >= BACKLOG_REVIEWS
        && let Some(end) = review_days(plan, &due_now).last()
    {
        out.push(Note {
            kind: "backlog".into(),
            title: format!("You have {} reviews waiting.", due_now.len()),
            body: format!(
                "No need to catch up all at once. The plan works through them over the next {} days at your daily time, starting with the ones that have waited longest.",
                days_between(today, *end) + 1
            ),
            actions: Vec::new(),
        });
    }
    if let Some(pc) = &plan.prep {
        let depth: Vec<String> = pc
            .topics
            .iter()
            .filter(|t| t.status == TriageClass::Depth.status())
            .map(|t| skills::mid_sentence(&t.title))
            .collect();
        let warm = pc
            .topics
            .iter()
            .filter(|t| t.status == TriageClass::Warmup.status())
            .count();
        let mastered = pc
            .topics
            .iter()
            .filter(|t| t.status == TriageClass::Mastered.status())
            .count();
        if !depth.is_empty() {
            let (them, they) = if depth.len() == 1 {
                ("it", "it's")
            } else {
                ("them", "they're")
            };
            let warm = match warm {
                0 => None,
                1 => Some("The other topic on its list gets one warm-up problem".to_string()),
                n => Some(format!(
                    "The other {n} topics on its list get one warm-up problem each"
                )),
            };
            let kept = match mastered {
                0 => None,
                1 => Some("the one you've mastered stays on reviews"),
                _ => Some("the ones you've mastered stay on reviews"),
            };
            let body = match (warm, kept) {
                (Some(w), Some(k)) => format!("{w}, and {k}"),
                (Some(w), None) => w,
                (None, Some(_)) => "Topics you've mastered stay on reviews".to_string(),
                (None, None) => {
                    "That's every topic on its list, so each one gets several new problems"
                        .to_string()
                }
            };
            out.push(Note {
                kind: "triage".into(),
                title: format!(
                    "The plan focuses on {}, since {} leans on {them} and {they} your weakest",
                    top_three(&depth),
                    pc.company
                ),
                body,
                actions: Vec::new(),
            });
        }
    }
    if plan.held_back > 0 {
        let n = plan.held_back;
        out.push(Note {
            kind: "job".into(),
            title: "Hard problems wait until you're strong in their topic.".into(),
            body: format!(
                "You're looking for an internship or co-op, so the plan holds back {n} hard {} for now. Each one comes back once its topic reaches Strong",
                if n == 1 { "problem" } else { "problems" }
            ),
            actions: vec![NoteAction {
                kind: "change_plan".into(),
                label: "Edit goals".into(),
                value: None,
            }],
        });
    }
    out
}

/// The smallest weekday budget that closes a technique's gap, from the stepper's values.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct TechFix {
    pub module: String,
    pub technique: String,
    /// `None`: not reachable at up to `FIX_STEPS`' last value.
    pub weekday_minutes: Option<u32>,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct Fixes {
    /// Always empty, and `all` always None; kept until the web app stops reading them.
    pub techniques: Vec<TechFix>,
    pub all: Option<u32>,
    /// The over-budget note, when interview prep won't get every topic ready.
    pub note: Option<Note>,
}

/// Weekday budgets the daily-time stepper offers.
pub const FIX_STEPS: [u32; 7] = [30, 45, 60, 75, 90, 105, 120];

/// The over-budget note for the interview whose prep is running. `techniques` and `all`
/// stay empty since goals per technique gave way to mastery.
pub fn fixes(
    c: &Catalog,
    events: &[Event],
    settings: &Settings,
    now: Timestamp,
    tz: &TimeZone,
) -> Result<Fixes, String> {
    let settings = &settings.resolved(local_day(now, tz));
    let base = build(c, events, settings, now, tz, "")?;
    Ok(Fixes {
        note: match &base.prep {
            Some(pc) => prep_short_note(c, events, settings, now, tz, pc)?,
            None => None,
        },
        ..Fixes::default()
    })
}

/// "a, b, and c", or the first three and "and N more".
fn top_three(xs: &[String]) -> String {
    match xs {
        [a, b, c, rest @ ..] if !rest.is_empty() => {
            format!("{a}, {b}, {c}, and {} more", rest.len())
        }
        _ => and_list(xs),
    }
}

/// When the plan can't fit the interview company's list before the date: the weekday
/// budget that would, or a window when no budget on the stepper does.
fn prep_short_note(
    c: &Catalog,
    events: &[Event],
    settings: &Settings,
    now: Timestamp,
    tz: &TimeZone,
    pc: &PrepCover,
) -> Result<Option<Note>, String> {
    let total = pc.topics.len();
    if pc.covered() >= total {
        return Ok(None);
    }
    let weekend = settings.weekend_minutes.unwrap_or(settings.daily_minutes);
    let mut fix = None;
    for m in FIX_STEPS
        .into_iter()
        .filter(|m| *m > settings.daily_minutes)
    {
        let s = Settings {
            daily_minutes: m,
            weekend_minutes: Some(weekend),
            ..settings.clone()
        };
        if build(c, events, &s, now, tz, "")?
            .prep
            .is_some_and(|p| p.covered() >= p.topics.len())
        {
            fix = Some(m);
            break;
        }
    }
    let date = pc
        .date
        .parse::<Date>()
        .map_or(pc.date.clone(), |d| d.strftime("%b %-d").to_string());
    let tail = match fix {
        Some(m) if total == 1 => {
            format!("About {} on weekdays gets it ready in time", fmt_minutes(m))
        }
        Some(m) => format!(
            "About {} on weekdays gets all {total} ready in time",
            fmt_minutes(m)
        ),
        None => format!(
            "Even {} on weekdays isn't enough to get {} ready in time, so add another practice window or more weekend time",
            fmt_minutes(FIX_STEPS[FIX_STEPS.len() - 1]),
            if total == 1 { "it" } else { "them all" }
        ),
    };
    let mut actions = Vec::new();
    if let Some(m) = fix {
        actions.push(NoteAction {
            kind: "weekday_minutes".into(),
            label: format!("Use {}", fmt_minutes(m)),
            value: Some(m),
        });
    }
    actions.push(NoteAction {
        kind: "availability".into(),
        label: "Add a window".into(),
        value: None,
    });
    let covered = pc.covered();
    let practiced = pc
        .topics
        .iter()
        .all(|t| t.status == "mastered" || t.practiced_by.is_some());
    Ok(Some(Note {
        kind: "over_budget".into(),
        title: if total == 1 {
            format!(
                "At {} on weekdays, the one topic {} leans on won't be ready by {date}.",
                fmt_minutes(settings.daily_minutes),
                pc.company
            )
        } else if covered == 0 {
            format!(
                "At {} on weekdays, none of {}'s {total} topics will be ready by {date}.",
                fmt_minutes(settings.daily_minutes),
                pc.company
            )
        } else {
            format!(
                "At {} on weekdays, {covered} of {}'s {total} topics will be ready by {date}.",
                fmt_minutes(settings.daily_minutes),
                pc.company
            )
        },
        body: match (total, practiced) {
            (1, true) => {
                format!("It still gets practice before then, and reviews still come first. {tail}")
            }
            (1, false) => format!(
                "It won't get any practice before then, and reviews still come first. {tail}"
            ),
            (_, true) => format!(
                "Every topic still gets practice before then, and reviews still come first. {tail}"
            ),
            (_, false) => format!(
                "Some topics won't get any practice before then, and reviews still come first. {tail}"
            ),
        },
        actions,
    }))
}

/// A session opens with one warm-up review, then the new problem, then the rest, so new
/// work isn't always saved for last after a run of reviews.
/// Moves the day's check inside its session so neither neighbor in the day's order, across
/// session edges too, comes from its own technique, which would give the topic away.
fn space_checks(c: &Catalog, sessions: &mut [Session]) {
    let Some((s, k)) = sessions
        .iter()
        .enumerate()
        .find_map(|(s, ses)| ses.items.iter().position(|i| i.check).map(|k| (s, k)))
    else {
        return;
    };
    let Some(p) = sessions[s].items[k]
        .problem
        .as_deref()
        .and_then(|id| c.problem(id))
    else {
        return;
    };
    let clash = |it: &PlanItem| match it.problem.as_deref().and_then(|id| c.problem(id)) {
        Some(q) => (q.module, q.technique) == (p.module, p.technique),
        // A note names its technique by title only.
        None => it.technique.as_deref() == Some(c.technique_of(p).title.as_str()),
    };
    let before = s > 0 && sessions[s - 1].items.last().is_some_and(clash);
    let after = sessions
        .get(s + 1)
        .and_then(|n| n.items.first())
        .is_some_and(clash);
    let items = &mut sessions[s].items;
    let it = items.remove(k);
    let ok = |at: usize| {
        let left = if at == 0 {
            before
        } else {
            clash(&items[at - 1])
        };
        let right = if at == items.len() {
            after
        } else {
            clash(&items[at])
        };
        !left && !right
    };
    let mut spots: Vec<usize> = (0..=items.len()).collect();
    spots.sort_by_key(|&at| (at.abs_diff(k), at));
    let at = spots.into_iter().find(|&at| ok(at)).unwrap_or(k);
    items.insert(at, it);
}

fn interleave(items: &mut Vec<PlanItem>) {
    let first_new = items.iter().position(|i| i.kind == ItemKind::New);
    if let Some(at) = first_new
        && at > 1
        && items[0].kind == ItemKind::Review
    {
        let it = items.remove(at);
        items.insert(1, it);
    }
}

fn summarize(all: &[Day], today: Date, interview: Option<Date>) -> Summary {
    // Counts run to the interview; the plan's days after it are practice that carries on.
    let cut = interview.map(|d| d.to_string());
    let days: Vec<&Day> = all
        .iter()
        .filter(|d| cut.as_ref().is_none_or(|c| d.date < *c))
        .collect();
    let items = || days.iter().flat_map(|d| &d.sessions).flat_map(|s| &s.items);
    let count = |k: ItemKind| items().filter(|i| i.kind == k).count();
    let (reviews, new, mocks) = (
        count(ItemKind::Review),
        count(ItemKind::New),
        count(ItemKind::Mock),
    );
    let days_left = interview.map(|d| days_between(today, d));
    let count_of =
        |n: usize, one: &str, many: &str| format!("{n} {}", if n == 1 { one } else { many });
    let work: Vec<String> = [
        (new, "new problem", "new problems"),
        (reviews, "review", "reviews"),
        (mocks, "mock interview", "mock interviews"),
    ]
    .into_iter()
    .filter(|(n, ..)| *n > 0)
    .map(|(n, one, many)| count_of(n, one, many))
    .collect();
    let work = if work.is_empty() {
        "nothing planned yet".to_string()
    } else {
        format!("{} planned", and_list(&work))
    };
    let lead = match (days_left, interview) {
        (Some(n), Some(d)) => format!(
            "You have {} until {}, with {work}",
            count_of(n.max(0) as usize, "day", "days"),
            d.strftime("%b %-d")
        ),
        _ => format!(
            "Over the next {}, you have {work}",
            count_of(days.len(), "day", "days")
        ),
    };
    Summary {
        days_left,
        sessions: days.iter().map(|d| d.sessions.len()).sum(),
        minutes: days.iter().map(|d| d.minutes).sum(),
        reviews,
        new,
        drills: count(ItemKind::Drill),
        mocks,
        checkpoints: count(ItemKind::Checkpoint),
        on_track: true,
        behind: Vec::new(),
        headline: format!("{lead}."),
    }
}

#[cfg(test)]
mod tests {
    use std::collections::BTreeMap;

    use super::*;
    use crate::testutil::{chicago, good_catalog};

    fn at(m: i8, d: i8, h: i8) -> Timestamp {
        jiff::civil::date(2026, m, d)
            .at(h, 0, 0, 0)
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

    fn pass(p: &str, id: &str, t: Timestamp, mins: i64) -> Vec<Event> {
        let ms = (mins * 60_000).to_string();
        vec![
            ev(t, kind::OPENED, p, id, &[]),
            ev(
                t + SignedDuration::from_mins(mins),
                kind::PASSED,
                p,
                id,
                &[("elapsed_ms", &ms)],
            ),
        ]
    }

    fn gave_up(p: &str, id: &str, t: Timestamp) -> Vec<Event> {
        vec![
            ev(t, kind::OPENED, p, id, &[]),
            ev(t + SignedDuration::from_mins(5), kind::GAVE_UP, p, id, &[]),
        ]
    }

    fn settings(json: &str) -> Settings {
        serde_json::from_str(json).unwrap()
    }

    fn run(events: &[Event], s: &Settings, now: Timestamp) -> Plan {
        plan(
            &good_catalog(),
            events,
            s,
            now,
            &chicago(),
            "America/Chicago",
        )
        .unwrap()
    }

    fn all_items(p: &Plan) -> Vec<(&str, &PlanItem)> {
        p.days
            .iter()
            .flat_map(|d| {
                d.sessions
                    .iter()
                    .flat_map(move |s| s.items.iter().map(move |i| (d.date.as_str(), i)))
            })
            .collect()
    }

    #[test]
    fn hhmm_and_windows() {
        assert_eq!(parse_hhmm("19:30", false), Some(1170));
        assert_eq!(parse_hhmm("24:00", true), Some(1440));
        for bad in ["24:00", "7:00", "19:60", "ab:cd", "1900"] {
            assert_eq!(parse_hhmm(bad, false), None, "{bad}");
        }
        let w = |d: &[&str], s: &str, e: &str| Window {
            days: d.iter().map(|x| x.to_string()).collect(),
            start: s.into(),
            end: e.into(),
        };
        assert!(validate_windows(&[w(&["mon", "sat"], "10:00", "12:00")]).is_ok());
        assert!(validate_windows(&[w(&["monday"], "10:00", "12:00")]).is_err());
        assert!(validate_windows(&[w(&["mon"], "12:00", "10:00")]).is_err());
        assert!(validate_windows(&[w(&[], "10:00", "12:00")]).is_err());
    }

    #[test]
    fn fresh_plan_runs_past_the_interview_inside_windows() {
        let s = settings(
            r#"{"interview_date":"2026-11-21","new_per_day":2,"daily_minutes":60,"session_minutes":45,
                "availability":[{"days":["mon","tue","wed","thu","fri"],"start":"19:00","end":"20:30"},
                                {"days":["sat"],"start":"10:00","end":"12:00"}],
                "days_off":["2026-11-17"]}"#,
        );
        // Saturday 2026-11-14, 08:00: today's Saturday window is still ahead.
        let p = run_on(&many_catalog(), &[], &s, at(11, 14, 8));
        // Four weeks, past the interview: practice carries on after it.
        assert_eq!(
            (p.start.as_str(), p.end.as_str()),
            ("2026-11-14", "2026-12-11")
        );
        let by_date: HashMap<&str, &Day> = p.days.iter().map(|d| (d.date.as_str(), d)).collect();
        assert!(by_date["2026-11-15"].rest, "Sunday has no window");
        assert!(by_date["2026-11-17"].rest, "a day off");
        let sat = by_date["2026-11-14"];
        assert!(!sat.rest);
        let start = sat.sessions[0].start_ms;
        assert_eq!(
            start,
            at(11, 14, 10).as_millisecond(),
            "Saturday starts at 10:00"
        );
        for d in &p.days {
            assert!(d.minutes <= 60, "{} over budget: {}", d.date, d.minutes);
            for sess in &d.sessions {
                assert!(sess.end_ms > sess.start_ms);
                assert_eq!(
                    sess.minutes,
                    sess.items.iter().map(|i| i.minutes).sum::<u32>()
                );
                assert!(!sess.title.is_empty());
            }
        }
        // Saturday's first new problem is due Sunday, a rest day, so it is reviewed Monday.
        let items = all_items(&p);
        assert!(items.iter().all(|(_, i)| !i.reason.is_empty()));
        let first_new = items.iter().find(|(_, i)| i.kind == ItemKind::New).unwrap();
        assert_eq!(first_new.0, "2026-11-14");
        let review = items
            .iter()
            .find(|(_, i)| i.kind == ItemKind::Review && i.problem == first_new.1.problem)
            .expect("the first new problem is reviewed later");
        assert_eq!(review.0, "2026-11-16", "1-day review the next practice day");
        assert!(
            review.1.reason.contains("to check that it stuck"),
            "{}",
            review.1.reason
        );
        // Read today, a later day's review says when it comes due, never "Due today".
        assert!(
            review
                .1
                .reason
                .starts_with("This comes back after you practice it today"),
            "{}",
            review.1.reason
        );
        // Nothing new in the last 2 days before the interview, nothing on the day, and new
        // problems again after it.
        assert!(
            items
                .iter()
                .all(|(d, i)| i.kind != ItemKind::New || *d < "2026-11-19" || *d > "2026-11-21"),
            "review-only tail"
        );
        assert!(by_date["2026-11-21"].sessions.is_empty(), "interview day");
        assert!(
            items
                .iter()
                .any(|(d, i)| i.kind == ItemKind::New && *d > "2026-11-21"),
            "new problems after the interview"
        );
        assert_eq!(p.summary.days_left, Some(7));
        assert!(
            p.summary
                .headline
                .starts_with("You have 7 days until Nov 21"),
            "{}",
            p.summary.headline
        );
    }

    #[test]
    fn deterministic() {
        let events = [
            pass("p-one", "a", at(11, 1, 19), 10),
            gave_up("p-two", "b", at(11, 2, 19)),
        ]
        .concat();
        let s = settings(r#"{"target_companies":["meta"]}"#);
        let a = serde_json::to_string(&run(&events, &s, at(11, 14, 8))).unwrap();
        let b = serde_json::to_string(&run(&events, &s, at(11, 14, 8))).unwrap();
        assert_eq!(a, b);
    }

    #[test]
    fn no_date_is_four_weeks_at_your_best_hour() {
        // Three passes ending around 21:xx: the default window moves to 21:00.
        let events = [
            pass("p-one", "a", at(11, 1, 21), 10),
            pass("p-two", "b", at(11, 2, 21), 10),
            pass("two-sum", "c", at(11, 3, 21), 10),
        ]
        .concat();
        let p = run(&events, &Settings::default(), at(11, 14, 8));
        assert_eq!(p.days.len() as i64, DEFAULT_DAYS);
        assert_eq!(p.pace.best_hour, Some(21));
        let first = p.days.iter().flat_map(|d| &d.sessions).next().unwrap();
        assert_eq!(first.start_ms, at(11, 14, 21).as_millisecond());
        assert!(p.interview_date.is_none() && p.summary.days_left.is_none());
    }

    #[test]
    fn a_review_says_its_follow_up_was_missed() {
        let mut miss = crate::testutil::event(
            at(10, 2, 19),
            crate::progress::kind::FOLLOW_UP,
            crate::progress::mode::PRACTICE,
            [("id", "sorted"), ("result", "missed")]
                .map(|(k, v)| (k.to_string(), v.to_string()))
                .into(),
        );
        miss.problem = "p-one".into();
        let mut events = pass("p-one", "a", at(10, 1, 19), 5);
        events.push(miss);
        let s = settings(r#"{"new_per_day":0}"#);
        let p = run(&events, &s, at(11, 14, 8));
        let (_, review) = all_items(&p)
            .into_iter()
            .find(|(_, i)| i.kind == ItemKind::Review)
            .unwrap();
        assert!(
            review.reason.ends_with(
                "You missed its follow-up question last time, so it comes up again after a clean pass"
            ),
            "{}",
            review.reason
        );
    }

    #[test]
    fn a_missed_pattern_check_brings_the_note_back_before_the_next_problem() {
        // Technique one reads Solid, so its next problem is a reinforcement one.
        let mut events = pass("p-one", "a", at(10, 1, 19), 5);
        events.push(ev(
            at(10, 2, 19),
            kind::PATTERN_CHECK,
            "p-two",
            "",
            &[("result", "missed"), ("picked", "Sliding Window")],
        ));
        let p = run(&events, &settings("{}"), at(10, 3, 8));
        let items = all_items(&p);
        let at_note = items
            .iter()
            .position(|(_, i)| i.kind == ItemKind::Note)
            .expect("a re-read note");
        let note = items[at_note].1;
        assert!(note.title.starts_with("Re-read: "), "{}", note.title);
        assert!(
            note.reason.starts_with("In a pattern check you picked"),
            "{}",
            note.reason
        );
        let next = items[at_note + 1].1;
        assert_eq!(next.technique, note.technique);
    }

    #[test]
    fn missed_days_roll_forward_capped_at_budget() {
        // Four problems all due long ago and a 15-minute budget: no day is overloaded.
        let events = [
            pass("p-one", "a", at(10, 1, 19), 5),
            pass("p-two", "b", at(10, 1, 19), 5),
            pass("p-three", "c", at(10, 1, 19), 5),
            pass("two-sum", "d", at(10, 1, 19), 5),
        ]
        .concat();
        let s = settings(r#"{"daily_minutes":15,"new_per_day":0}"#);
        let p = run(&events, &s, at(11, 14, 8));
        for d in &p.days {
            let n: usize = d.sessions.iter().map(|s| s.items.len()).sum();
            assert!(
                d.minutes <= 15 || n == 1,
                "{}: {} min in {n} items",
                d.date,
                d.minutes
            );
        }
        let first_day: Vec<&PlanItem> = p.days[0].sessions.iter().flat_map(|s| &s.items).collect();
        assert!(!first_day.is_empty() && first_day.iter().all(|i| i.kind == ItemKind::Review));
        assert!(
            first_day[0].reason.contains("days ago"),
            "{}",
            first_day[0].reason
        );
        let reviewed: HashSet<&str> = all_items(&p)
            .iter()
            .filter(|(_, i)| i.kind == ItemKind::Review)
            .filter_map(|(_, i)| i.problem.as_deref())
            .collect();
        assert_eq!(reviewed.len(), 4, "every overdue review eventually lands");
    }

    #[test]
    fn interview_prep_also_brings_back_a_missed_pattern_note() {
        let mut events = pass("p-one", "a", at(11, 1, 19), 5);
        events.push(ev(
            at(11, 2, 19),
            kind::PATTERN_CHECK,
            "p-two",
            "",
            &[("result", "missed"), ("picked", "Sliding Window")],
        ));
        let s = settings(r#"{"interviews":[{"date":"2026-11-25","company":"meta"}]}"#);
        let p = run(&events, &s, at(11, 14, 8));
        assert!(p.prep.is_some(), "an interview prep plan");
        let items = all_items(&p);
        let reread = items
            .iter()
            .find(|(_, i)| i.title.starts_with("Re-read: "))
            .unwrap_or_else(|| {
                panic!(
                    "{:#?}",
                    items.iter().map(|(d, i)| (d, &i.title)).collect::<Vec<_>>()
                )
            });
        assert!(
            reread.1.reason.starts_with("In a pattern check"),
            "{}",
            reread.1.reason
        );
        assert_eq!(
            items
                .iter()
                .filter(|(_, i)| i.title.starts_with("Re-read: "))
                .count(),
            1
        );
    }

    #[test]
    fn weak_technique_gets_note_warmup_and_reason() {
        // Gave up twice on technique "one" with no test runs: can't start.
        let events = [
            gave_up("p-two", "a", at(11, 10, 19)),
            gave_up("p-two", "b", at(11, 11, 19)),
        ]
        .concat();
        let p = run(&events, &settings(r#"{"daily_minutes":90}"#), at(11, 14, 8));
        let items = all_items(&p);
        let note = items.iter().find(|(_, i)| i.kind == ItemKind::Note);
        let first_new = items.iter().find(|(_, i)| i.kind == ItemKind::New).unwrap();
        assert_eq!(
            first_new.1.problem.as_deref(),
            Some("p-one"),
            "easier warm-up first"
        );
        // Two attempts are a first read: a warm-up, never a "weak spot" tag yet.
        assert!(
            first_new.1.reason.contains("easiest"),
            "{}",
            first_new.1.reason
        );
        assert_eq!(first_new.1.tag, Tag::New);
        if let Some((_, n)) = note {
            assert!(
                n.reason.contains("stuck before a test passed"),
                "{}",
                n.reason
            );
        }
    }

    #[test]
    fn an_intern_gets_hard_problems_once_their_topic_is_strong() {
        let new_ids = |p: &Plan| -> Vec<String> {
            all_items(p)
                .into_iter()
                .filter(|(_, i)| i.kind == ItemKind::New)
                .filter_map(|(_, i)| i.problem.clone())
                .collect()
        };
        let anyone = run(&[], &settings(r#"{"new_per_day":3}"#), at(11, 14, 8));
        assert!(
            new_ids(&anyone).iter().any(|id| id == "p-three"),
            "{:?}",
            new_ids(&anyone)
        );
        assert!(!anyone.notes.iter().any(|n| n.kind == "job"));
        for job in ["internship", "coop"] {
            let s = settings(&format!(r#"{{"new_per_day":3,"job":"{job}"}}"#));
            let p = run(&[], &s, at(11, 14, 8));
            let ids = new_ids(&p);
            assert!(!ids.iter().any(|id| id == "p-three"), "{job}: {ids:?}");
            assert!(
                ids.iter().any(|id| id == "p-one"),
                "{job}: the rest still comes"
            );
            let note = p.notes.iter().find(|n| n.kind == "job").expect("says why");
            assert!(!note.body.ends_with('.'), "{job}: {}", note.body);
        }
        let grad = run(
            &[],
            &settings(r#"{"new_per_day":3,"job":"newgrad"}"#),
            at(11, 14, 8),
        );
        assert_eq!(new_ids(&grad), new_ids(&anyone));
    }

    #[test]
    fn company_relevance_orders_new_work() {
        // Meta's playlist tracks two-sum (beta/three) and a bank problem.
        let s = settings(r#"{"target_companies":["meta"],"new_per_day":1}"#);
        let p = run(&[], &s, at(11, 14, 8));
        let first_new = all_items(&p)
            .into_iter()
            .find(|(_, i)| i.kind == ItemKind::New)
            .unwrap();
        assert_eq!(first_new.1.problem.as_deref(), Some("two-sum"));
        assert!(
            first_new
                .1
                .reason
                .contains("shows up in one of Meta's problems"),
            "{}",
            first_new.1.reason
        );
    }

    #[test]
    fn focus_topics_lead_new_work_alongside_companies() {
        // Beta comes last in reading order; a focus on it brings it first.
        let p = run(
            &[],
            &settings(r#"{"focus_topics":["beta"],"new_per_day":1}"#),
            at(11, 14, 8),
        );
        let first_new = all_items(&p)
            .into_iter()
            .find(|(_, i)| i.kind == ItemKind::New)
            .unwrap();
        assert_eq!(first_new.1.problem.as_deref(), Some("two-sum"));
        assert!(
            first_new.1.reason.contains("You asked to focus on beta"),
            "{}",
            first_new.1.reason
        );
        // An unknown topic changes nothing.
        let a = run(
            &[],
            &settings(r#"{"focus_topics":["nope"]}"#),
            at(11, 14, 8),
        );
        let b = run(&[], &Settings::default(), at(11, 14, 8));
        assert_eq!(
            serde_json::to_string(&a.days).unwrap(),
            serde_json::to_string(&b.days).unwrap()
        );
    }

    /// The fixture plus w-1 to w-3 in alpha/two, b-1 and b-2 in beta/three, and a mixed
    /// practice module (mx-1, mx-2) after the bank.
    fn queue_json() -> serde_json::Value {
        let mut v: serde_json::Value = serde_json::from_str(crate::testutil::GOOD_JSON).unwrap();
        let mut mixed = v["modules"][1].clone();
        mixed["id"] = serde_json::json!("mixed_interview_practice");
        mixed["title"] = serde_json::json!("Mixed");
        mixed["number"] = serde_json::json!(18);
        mixed["techniques"][0]["id"] = serde_json::json!("mix");
        mixed["techniques"][0]["problems"] = serde_json::json!([]);
        v["modules"].as_array_mut().unwrap().push(mixed);
        for (id, m, t) in [
            ("w-1", 0, 1),
            ("w-2", 0, 1),
            ("w-3", 0, 1),
            ("b-1", 1, 0),
            ("b-2", 1, 0),
            ("mx-1", 3, 0),
            ("mx-2", 3, 0),
        ] {
            add_problem(&mut v, id, m, t);
        }
        v
    }

    fn add_problem(v: &mut serde_json::Value, id: &str, m: usize, t: usize) {
        let i = v["problems"].as_array().unwrap().len();
        let mut p = v["problems"][0].clone();
        p["id"] = serde_json::json!(id);
        p["title"] = serde_json::json!(id);
        p["module"] = serde_json::json!(m);
        p["technique"] = serde_json::json!(t);
        v["problems"].as_array_mut().unwrap().push(p);
        v["modules"][m]["techniques"][t]["problems"]
            .as_array_mut()
            .unwrap()
            .push(serde_json::json!(i));
    }

    fn queue_catalog() -> Catalog {
        Catalog::from_json(&queue_json().to_string(), std::path::PathBuf::new()).unwrap()
    }

    /// `queue_catalog` plus a last module, gamma, of 12 two-problem techniques: enough
    /// techniques that one at a time still fills four weeks of new work.
    fn many_catalog() -> Catalog {
        let mut v = queue_json();
        let mut gamma = v["modules"][1].clone();
        gamma["id"] = serde_json::json!("gamma");
        gamma["title"] = serde_json::json!("Gamma");
        gamma["number"] = serde_json::json!(19);
        let tech = gamma["techniques"][0].clone();
        gamma["techniques"] = serde_json::json!([]);
        for n in 1..=12 {
            let mut t = tech.clone();
            t["id"] = serde_json::json!(format!("g{n}"));
            t["title"] = serde_json::json!(format!("G {n}"));
            t["number"] = serde_json::json!(n);
            t["problems"] = serde_json::json!([]);
            gamma["techniques"].as_array_mut().unwrap().push(t);
        }
        v["modules"].as_array_mut().unwrap().push(gamma);
        for n in 1..=12 {
            for k in 1..=2 {
                add_problem(&mut v, &format!("g{n}-{k}"), 4, n - 1);
            }
        }
        Catalog::from_json(&v.to_string(), std::path::PathBuf::new()).unwrap()
    }

    fn run_on(c: &Catalog, events: &[Event], s: &Settings, now: Timestamp) -> Plan {
        plan(c, events, s, now, &chicago(), "America/Chicago").unwrap()
    }

    /// Today's new problems, in order.
    fn new_today(p: &Plan) -> Vec<String> {
        p.days[0]
            .sessions
            .iter()
            .flat_map(|s| &s.items)
            .filter(|i| i.kind == ItemKind::New)
            .filter_map(|i| i.problem.clone())
            .collect()
    }

    /// The first new problem in the plan, whatever day it lands on.
    fn first_new(p: &Plan) -> String {
        all_items(p)
            .into_iter()
            .find(|(_, i)| i.kind == ItemKind::New)
            .and_then(|(_, i)| i.problem.clone())
            .unwrap()
    }

    #[test]
    fn queue_order_focus_then_company_then_rest() {
        let c = queue_catalog();
        let now = at(11, 14, 8);
        // Neither: reading order. Meta alone: its technique (beta) first.
        assert_eq!(
            first_new(&run_on(&c, &[], &Settings::default(), now)),
            "p-one"
        );
        let meta = settings(r#"{"target_companies":["meta"]}"#);
        assert_eq!(first_new(&run_on(&c, &[], &meta, now)), "two-sum");
        // A focus on alpha comes before Meta's technique, until alpha reads Solid.
        let both = settings(r#"{"target_companies":["meta"],"focus_topics":["alpha"]}"#);
        assert_eq!(first_new(&run_on(&c, &[], &both, now)), "p-one");
        let solid = [
            pass("p-one", "a", at(11, 12, 19), 10),
            pass("p-three", "b", at(11, 12, 20), 10),
        ]
        .concat();
        assert_eq!(first_new(&run_on(&c, &solid, &both, now)), "two-sum");
    }

    #[test]
    fn queue_order_two_focus_weakest_first() {
        let c = queue_catalog();
        let s = settings(r#"{"focus_topics":["alpha","beta"],"new_per_day":1}"#);
        let now = at(11, 14, 8);
        // Unmeasured, alpha comes first in reading order.
        assert_eq!(first_new(&run_on(&c, &[], &s, now)), "p-one");
        // Two give-ups on beta make it the weaker focus, so its technique goes first.
        let e = [
            gave_up("two-sum", "a", at(11, 11, 19)),
            gave_up("two-sum", "b", at(11, 12, 19)),
        ]
        .concat();
        assert!(first_new(&run_on(&c, &e, &s, now)).starts_with("b-"));
    }

    #[test]
    fn queue_never_empty() {
        // Meta touches only beta; once it reads Solid, new work moves on to alpha.
        let s = settings(r#"{"target_companies":["meta"],"new_per_day":1}"#);
        let e = pass("two-sum", "a", at(11, 13, 19), 10);
        let p = run(&e, &s, at(11, 14, 8));
        assert_eq!(first_new(&p), "p-one");
    }

    #[test]
    fn current_moves_on_at_solid() {
        let c = queue_catalog();
        let s = settings(r#"{"new_per_day":1,"daily_minutes":120,"session_minutes":120}"#);
        let now = at(11, 14, 8);
        assert_eq!(new_today(&run_on(&c, &[], &s, now)), ["p-one"]);
        let e = pass("p-one", "a", at(11, 13, 19), 10);
        let p = run_on(&c, &e, &s, now);
        assert_eq!(new_today(&p), ["p-three"], "alpha/two is current now");
        assert!(
            p.days[0]
                .sessions
                .iter()
                .flat_map(|s| &s.items)
                .any(|i| i.kind == ItemKind::Review && i.problem.as_deref() == Some("p-one")),
            "the solid technique keeps its review"
        );
        // With room for more, each new problem opens the next technique.
        let s = settings(r#"{"new_per_day":3,"daily_minutes":240}"#);
        assert_eq!(
            new_today(&run_on(&c, &[], &s, now)),
            ["p-one", "p-three", "two-sum"]
        );
    }

    #[test]
    fn regressed_technique_does_not_preempt() {
        let c = queue_catalog();
        let s = settings(r#"{"new_per_day":1,"daily_minutes":180}"#);
        // alpha/one read Solid, alpha/two became current and is still Learning, then
        // alpha/one fell back to Learning.
        let mut e = pass("p-one", "a", at(11, 1, 19), 10);
        e.extend(gave_up("p-three", "b", at(11, 2, 19)));
        for (i, d) in [3, 4, 5, 6].into_iter().enumerate() {
            e.extend(gave_up("p-one", &format!("r{i}"), at(11, d, 19)));
        }
        let now = at(11, 14, 8);
        let tz = chicago();
        let target = |id: &str| c.problem(id).map_or(SignedDuration::ZERO, target_of);
        let states = schedule::compute(&e, target, |id| c.problem(id).map(|p| p.module), &tz);
        let report = skills::assess(&c, &e, &states, now, &tz);
        let m = crate::mastery::derive(&c, &e, &report, now, &tz);
        assert!(m[0].stage == crate::mastery::Stage::Learning && m[0].was_solid);
        let p = run_on(&c, &e, &s, now);
        let news = new_today(&p);
        assert!(news.iter().all(|id| id.starts_with("w-")), "{news:?}");
        assert!(
            all_items(&p).iter().any(|(_, i)| {
                matches!(i.kind, ItemKind::Review | ItemKind::Drill)
                    && i.problem.as_deref() == Some("p-one")
            }),
            "it keeps its reviews and drills"
        );
    }

    #[test]
    fn mixed_and_bank_never_current() {
        let c = queue_catalog();
        let s = settings(
            r#"{"new_per_day":3,"daily_minutes":240,"target_companies":["meta","stripe"]}"#,
        );
        let p = run_on(&c, &[], &s, at(11, 14, 8));
        let news: Vec<String> = all_items(&p)
            .into_iter()
            .filter(|(_, i)| i.kind == ItemKind::New)
            .filter_map(|(_, i)| i.problem.clone())
            .collect();
        assert!(!news.is_empty());
        assert!(
            news.iter()
                .all(|id| !id.starts_with("mx-") && id != "logger-rate-limiter"),
            "{news:?}"
        );
        let mut techs: Vec<TechQ> = (0..2)
            .map(|i| tq(i, Stage::Learning, QueueRank::Rest))
            .collect();
        techs[0].queued = false;
        assert_eq!(current_technique(&techs), Some(1));
    }

    fn tq(order: usize, stage: Stage, rank: QueueRank) -> TechQ {
        TechQ {
            skill: order,
            queue: VecDeque::from([order]),
            priority: 0.0,
            order,
            note: None,
            stage,
            rank,
            queued: true,
            regressed: false,
            sim_attempts: 0,
            new_today: false,
            attempted: false,
            last_new: None,
            check_after: None,
            unseen: HashSet::new(),
            mastered_on: None,
        }
    }

    #[test]
    fn current_technique_rules() {
        use std::cmp::Reverse;
        let mut techs = vec![
            tq(0, Stage::Learning, QueueRank::Rest),
            tq(1, Stage::Learning, QueueRank::Company(Reverse(500))),
            tq(2, Stage::Learning, QueueRank::Company(Reverse(1000))),
            tq(3, Stage::Learning, QueueRank::Focus(1)),
            tq(4, Stage::Learning, QueueRank::Focus(0)),
        ];
        assert_eq!(current_technique(&techs), Some(4));
        techs[4].stage = Stage::Solid;
        assert_eq!(current_technique(&techs), Some(3));
        techs[3].regressed = true;
        assert_eq!(current_technique(&techs), Some(2));
        techs[2].queue.clear();
        assert_eq!(current_technique(&techs), Some(1));
        for t in &mut techs {
            t.stage = Stage::Gate;
        }
        assert_eq!(current_technique(&techs), None);
    }

    /// `ids` passed cleanly on each October day in `days`, from `h` o'clock an hour apart.
    fn reps(ids: &[&str], days: &[i8], h: i8) -> Vec<Event> {
        let mut out = Vec::new();
        for &d in days {
            for (i, p) in ids.iter().enumerate() {
                out.extend(pass(p, &format!("{p}-{d}"), at(10, d, h + i as i8), 10));
            }
        }
        out
    }

    fn mastery_of(c: &Catalog, e: &[Event], now: Timestamp) -> Vec<crate::mastery::TechMastery> {
        let tz = chicago();
        let target = |id: &str| c.problem(id).map_or(SignedDuration::ZERO, target_of);
        let states = schedule::compute(e, target, |id| c.problem(id).map(|p| p.module), &tz);
        let report = skills::assess(c, e, &states, now, &tz);
        crate::mastery::derive(c, e, &report, now, &tz)
    }

    fn checks(p: &Plan) -> Vec<(&str, &PlanItem)> {
        all_items(p).into_iter().filter(|(_, i)| i.check).collect()
    }

    /// Checks on alpha/two's problems; beta can reach the gate later in the simulation.
    fn two_checks(p: &Plan) -> Vec<(&str, &PlanItem)> {
        checks(p)
            .into_iter()
            .filter(|(_, i)| matches!(i.problem.as_deref(), Some("w-3" | "p-three")))
            .collect()
    }

    /// alpha/two (w-1 to w-3, p-three) at the gate, with w-3 and p-three unseen.
    fn two_at_gate() -> Vec<Event> {
        reps(&["w-1", "w-2"], &[1, 2, 5, 12], 9)
    }

    #[test]
    fn check_placed_for_gate_technique() {
        let c = queue_catalog();
        let e = two_at_gate();
        let now = at(10, 14, 8);
        assert_eq!(mastery_of(&c, &e, now)[1].stage, Stage::Gate);
        let p = run_on(&c, &e, &settings(r#"{"new_per_day":1}"#), now);
        let cs = two_checks(&p);
        assert_eq!(cs.len(), 1, "{cs:?}");
        let (date, item) = cs[0];
        assert_eq!(
            (item.kind, item.tag, item.technique.as_deref()),
            (ItemKind::New, Tag::Unseen, None)
        );
        assert!(matches!(item.problem.as_deref(), Some("w-3" | "p-three")));
        for name in ["Two", "two", "Alpha", "alpha"] {
            assert!(!item.reason.contains(name), "{}", item.reason);
            assert!(
                item.chips.iter().all(|ch| !ch.text.contains(name)),
                "{:?}",
                item.chips
            );
        }
        assert!(
            !all_items(&p).iter().any(|(d, i)| {
                *d == date
                    && !i.check
                    && i.kind == ItemKind::New
                    && i.technique.as_deref() == Some("Two")
            }),
            "no new problem from the checked technique that day"
        );
    }

    #[test]
    fn one_check_per_day() {
        let c = queue_catalog();
        let e = [two_at_gate(), reps(&["two-sum", "b-1"], &[1, 2, 5, 12], 14)].concat();
        let now = at(10, 14, 8);
        let m = mastery_of(&c, &e, now);
        assert_eq!((m[1].stage, m[2].stage), (Stage::Gate, Stage::Gate));
        let p = run_on(&c, &e, &settings(r#"{"new_per_day":1}"#), now);
        let cs = checks(&p);
        assert_eq!(cs.len(), 2, "{cs:?}");
        assert_ne!(cs[0].0, cs[1].0);
    }

    #[test]
    fn check_prefers_dream_company_problem() {
        let mut v = queue_json();
        let entries = v["playlists"][0]["entries"].as_array_mut().unwrap();
        for (id, i) in [("w-3", 7), ("p-three", 2)] {
            entries.push(serde_json::json!({
                "title": id,
                "url": format!("https://leetcode.com/problems/{id}"),
                "problem": i,
            }));
        }
        let c = Catalog::from_json(&v.to_string(), std::path::PathBuf::new()).unwrap();
        assert_eq!(c.problems()[7].id, "w-3");
        let e = two_at_gate();
        let now = at(10, 14, 8);
        let check = |s: &str| {
            checks(&run_on(&c, &e, &settings(s), now))[0]
                .1
                .problem
                .clone()
                .unwrap()
        };
        assert_eq!(check(r#"{"new_per_day":1}"#), "p-three");
        assert_eq!(
            check(r#"{"new_per_day":1,"target_companies":["meta"]}"#),
            "w-3"
        );
    }

    #[test]
    fn check_skips_leetcode_solved() {
        let c = queue_catalog();
        let mut e = two_at_gate();
        let t = at(10, 13, 9);
        e.push(ev(
            t,
            kind::LEETCODE_SOLVED,
            "p-three",
            "lc-p-three",
            &[("solved_at", &t.as_second().to_string())],
        ));
        let now = at(10, 14, 8);
        let m = mastery_of(&c, &e, now);
        assert_eq!(m[1].stage, Stage::Gate);
        let p = run_on(&c, &e, &settings(r#"{"new_per_day":1}"#), now);
        let cs = two_checks(&p);
        assert_eq!(cs.len(), 1, "{cs:?}");
        assert_eq!(cs[0].1.problem.as_deref(), Some("w-3"));
    }

    #[test]
    fn check_retry_waits() {
        let c = queue_catalog();
        let mut e = two_at_gate();
        // A first try on w-3 with the topic hidden, solved but well past its time target.
        let mut slow = pass("w-3", "cold", at(10, 13, 9), 40);
        slow[0].data.insert("topic_shown".into(), "0".into());
        e.extend(slow);
        let now = at(10, 14, 8);
        let m = mastery_of(&c, &e, now);
        assert_eq!((m[1].stage, m[1].failed_checks), (Stage::Gate, 1));
        let p = run_on(&c, &e, &settings(r#"{"new_per_day":1}"#), now);
        let cs = two_checks(&p);
        assert_eq!(cs.len(), 1, "{cs:?}");
        assert_eq!(cs[0].1.problem.as_deref(), Some("p-three"));
        let retry = add_days(local_day(at(10, 13, 9), &chicago()), CHECK_RETRY_DAYS).to_string();
        assert!(cs[0].0 >= retry.as_str(), "{} is before {retry}", cs[0].0);
    }

    #[test]
    fn reinforce_solid_technique() {
        let c = many_catalog();
        // alpha/two reads Solid on two recent attempts; alpha/one is current.
        let e = reps(&["w-1", "w-2"], &[13], 9);
        let now = at(10, 14, 8);
        assert_eq!(mastery_of(&c, &e, now)[1].stage, Stage::Solid);
        let p = run_on(
            &c,
            &e,
            &settings(r#"{"new_per_day":2,"daily_minutes":180}"#),
            now,
        );
        assert_eq!(
            new_today(&p),
            ["p-one", "two-sum"],
            "no reinforcement is due today, so both slots go to current techniques"
        );
        let items = all_items(&p);
        let reinforce: Vec<&str> = items
            .iter()
            .filter(|(_, i)| {
                !i.check && i.kind == ItemKind::New && i.technique.as_deref() == Some("Two")
            })
            .map(|(d, _)| *d)
            .collect();
        assert!(!reinforce.is_empty());
        let days: Vec<Date> = reinforce.iter().map(|d| d.parse().unwrap()).collect();
        assert!(days_between(local_day(at(10, 13, 9), &chicago()), days[0]) >= REINFORCE_GAP_DAYS);
        assert!(
            days.windows(2)
                .all(|w| days_between(w[0], w[1]) >= REINFORCE_GAP_DAYS),
            "{days:?}"
        );
        for d in &p.days {
            let news: Vec<&PlanItem> = d
                .sessions
                .iter()
                .flat_map(|s| &s.items)
                .filter(|i| i.kind == ItemKind::New)
                .collect();
            assert!(news.len() <= 2, "{}: new_per_day holds", d.date);
        }
        let first = p.days.iter().find(|d| d.date == reinforce[0]).unwrap();
        let news: Vec<&PlanItem> = first
            .sessions
            .iter()
            .flat_map(|s| &s.items)
            .filter(|i| i.kind == ItemKind::New)
            .collect();
        assert_eq!(
            news.len(),
            2,
            "the reinforcement comes on top of the current technique's"
        );
    }

    #[test]
    fn check_respects_job_hold() {
        // alpha/two holds p-three (Hard) and w-1 to w-5.
        let c = crate::testutil::wide_catalog();
        // Solid, not Strong: p-three waits for an intern, so its checks use the others.
        let e = reps(&["w-1", "w-2"], &[13], 9);
        let now = at(10, 14, 8);
        assert_eq!(mastery_of(&c, &e, now)[1].stage, Stage::Solid);
        let s = settings(r#"{"new_per_day":1,"daily_minutes":180,"job":"internship"}"#);
        let p = run_on(&c, &e, &s, now);
        assert!(
            all_items(&p)
                .iter()
                .all(|(_, i)| i.problem.as_deref() != Some("p-three") || i.kind != ItemKind::New),
            "no new p-three"
        );
        let cs = checks(&p);
        assert!(
            cs.iter()
                .any(|(_, i)| i.problem.as_deref().is_some_and(|id| id.starts_with("w-"))),
            "{cs:?}"
        );
    }

    /// `queue_json` with the modules at `rename` given the curriculum ids the bank's design
    /// topic maps to, and bank-2 and bank-3 added to the bank and to Meta's list.
    fn bank_catalog(rename: &[(usize, &str)]) -> Catalog {
        let mut v = queue_json();
        for &(m, id) in rename {
            v["modules"][m]["id"] = serde_json::json!(id);
        }
        for id in ["bank-2", "bank-3"] {
            add_problem(&mut v, id, 2, 0);
            let i = v["problems"].as_array().unwrap().len() - 1;
            v["playlists"][0]["entries"]
                .as_array_mut()
                .unwrap()
                .push(serde_json::json!({
                    "title": id,
                    "url": format!("https://leetcode.com/problems/{id}"),
                    "problem": i,
                }));
        }
        Catalog::from_json(&v.to_string(), std::path::PathBuf::new()).unwrap()
    }

    /// Each new bank item's day, checking it is the last item of that day.
    fn bank_days(c: &Catalog, p: &Plan) -> Vec<Date> {
        let mut out = Vec::new();
        for d in &p.days {
            let items: Vec<&PlanItem> = d.sessions.iter().flat_map(|s| &s.items).collect();
            let banks: Vec<usize> = (0..items.len())
                .filter(|&k| {
                    items[k].kind == ItemKind::New
                        && items[k]
                            .problem
                            .as_deref()
                            .and_then(|id| c.problem(id))
                            .is_some_and(|q| c.modules[q.module].bank)
                })
                .collect();
            assert!(banks.len() <= 1, "{}: {banks:?}", d.date);
            if let Some(&k) = banks.first() {
                assert_eq!(k, items.len() - 1, "{}: bank item last", d.date);
                out.push(d.date.parse().unwrap());
            }
        }
        out
    }

    const BANK_SETTINGS: &str =
        r#"{"new_per_day":1,"daily_minutes":240,"target_companies":["meta"]}"#;

    #[test]
    fn bank_problem_weekly() {
        let c = bank_catalog(&[(0, "arrays_and_hashing"), (1, "stacks_and_queues")]);
        let now = at(10, 14, 8);
        let s = settings(BANK_SETTINGS);
        // Never practiced a bank problem: one today.
        let fresh = bank_days(&c, &run_on(&c, &[], &s, now));
        assert_eq!(
            fresh.first().map(Date::to_string).as_deref(),
            Some("2026-10-14")
        );
        // Logger Rate Limiter passed on Oct 12: the next one waits a week from then.
        let e = pass("logger-rate-limiter", "lg", at(10, 12, 9), 10);
        let p = run_on(&c, &e, &s, now);
        let ds = bank_days(&c, &p);
        assert_eq!(ds.len(), 2, "{ds:?}");
        assert!(days_between("2026-10-12".parse().unwrap(), ds[0]) >= BANK_GAP_DAYS);
        assert!(days_between(ds[0], ds[1]) >= BANK_GAP_DAYS);
        let item = all_items(&p)
            .into_iter()
            .find(|(_, i)| i.problem.as_deref() == Some("bank-2"))
            .unwrap()
            .1;
        assert_eq!((item.kind, item.check), (ItemKind::New, false));
        assert!(item.reason.contains("Meta"), "{}", item.reason);
    }

    #[test]
    fn bank_problem_skipped_when_none_qualifies() {
        let s = settings(BANK_SETTINGS);
        let now = at(10, 14, 8);
        // No catalog module carries the design topic's curriculum ids.
        let c = bank_catalog(&[]);
        let p = run_on(&c, &[], &s, now);
        assert!(bank_days(&c, &p).is_empty());
        assert!(
            p.notes
                .iter()
                .all(|n| !n.body.contains("practice set") && !n.title.contains("practice set")),
            "{:?}",
            p.notes
        );
        // Alpha carries one, but today beta is current (Meta leans on it) and nothing is mastered.
        let c = bank_catalog(&[(0, "arrays_and_hashing")]);
        let p = run_on(&c, &[], &s, now);
        assert_eq!(first_new(&p), "two-sum");
        assert!(
            bank_days(&c, &p)
                .iter()
                .all(|d| d.to_string() != "2026-10-14")
        );
    }

    #[test]
    fn bank_does_not_count_toward_new_per_day() {
        let c = bank_catalog(&[(0, "arrays_and_hashing"), (1, "stacks_and_queues")]);
        let p = run_on(&c, &[], &settings(BANK_SETTINGS), at(10, 14, 8));
        let news = new_today(&p);
        assert_eq!(news.len(), 2, "{news:?}");
        assert_eq!(news.last().map(String::as_str), Some("logger-rate-limiter"));
    }

    #[test]
    fn bank_never_moves_mastery() {
        let c = queue_catalog();
        let now = at(10, 14, 8);
        let e = two_at_gate();
        let stages = |e: &[Event]| -> Vec<Stage> {
            mastery_of(&c, e, now).iter().map(|m| m.stage).collect()
        };
        let with_bank = [
            e.clone(),
            pass("logger-rate-limiter", "lg", at(10, 13, 9), 10),
        ]
        .concat();
        assert_eq!(stages(&e), stages(&with_bank));
    }

    #[test]
    fn current_stays_while_a_focus_turns_weaker() {
        let c = queue_catalog();
        let s = settings(r#"{"focus_topics":["alpha","beta"],"new_per_day":1}"#);
        let now = at(10, 14, 8);
        // alpha/one is mid-way: p-one passed slowly with a hint, still Learning.
        let mut e = pass("p-one", "a", at(10, 12, 19), 40);
        e.insert(
            1,
            ev(
                at(10, 12, 19) + SignedDuration::from_mins(10),
                kind::HINT_REVEALED,
                "p-one",
                "a",
                &[],
            ),
        );
        let m = mastery_of(&c, &e, now);
        assert_eq!(m[0].stage, Stage::Learning);
        let tz = chicago();
        let target = |id: &str| c.problem(id).map_or(SignedDuration::ZERO, target_of);
        let states = schedule::compute(&e, target, |id| c.problem(id).map(|p| p.module), &tz);
        let r = skills::assess(&c, &e, &states, now, &tz);
        let mean = |m: usize| {
            let ts: Vec<f64> = r
                .techniques
                .iter()
                .filter(|s| s.module == m)
                .map(Skill::need)
                .collect();
            ts.iter().sum::<f64>() / ts.len() as f64
        };
        assert!(mean(1) > mean(0), "beta reads weaker, so it ranks first");
        assert_eq!(first_new(&run_on(&c, &e, &s, now)), "p-two");
    }

    /// `two_at_gate` plus w-3 passed with the topic shown the day before: w-3's review is
    /// due on Oct 14, and p-three is the only problem left for a check.
    fn gate_with_review_due() -> Vec<Event> {
        let mut e = two_at_gate();
        e.extend(pass("w-3", "w3", at(10, 13, 9), 10));
        e
    }

    #[test]
    fn check_never_sits_next_to_its_own_technique() {
        let c = queue_catalog();
        let e = gate_with_review_due();
        let now = at(10, 14, 8);
        assert_eq!(mastery_of(&c, &e, now)[1].stage, Stage::Gate);
        // One long session: interleaving alone would put the check right after w-3's review.
        let s = settings(r#"{"new_per_day":1,"daily_minutes":120,"session_minutes":120}"#);
        let p = run_on(&c, &e, &s, now);
        let day: Vec<&PlanItem> = p.days[0].sessions.iter().flat_map(|s| &s.items).collect();
        let at_check = day.iter().position(|i| i.check).expect("a check today");
        assert_eq!(day[at_check].problem.as_deref(), Some("p-three"));
        assert!(
            day.iter()
                .any(|i| i.kind == ItemKind::Review && i.problem.as_deref() == Some("w-3")),
            "w-3's review is due today"
        );
        let own = |i: &PlanItem| i.technique.as_deref() == Some("Two");
        let neighbors = [at_check.checked_sub(1), Some(at_check + 1)];
        for n in neighbors.into_iter().flatten().filter_map(|n| day.get(n)) {
            assert!(!own(n), "{day:?}");
        }
    }

    #[test]
    fn checks_and_reinforcements_count_toward_new_per_day() {
        let c = many_catalog();
        let e = two_at_gate();
        let now = at(10, 14, 8);
        let news = |n: u32| {
            let s = settings(&format!(r#"{{"new_per_day":{n},"daily_minutes":240}}"#));
            let p = run_on(&c, &e, &s, now);
            for d in &p.days {
                let count = d
                    .sessions
                    .iter()
                    .flat_map(|s| &s.items)
                    .filter(|i| i.kind == ItemKind::New)
                    .count();
                assert!(count <= n as usize, "{}: {count} new", d.date);
            }
            p.days[0]
                .sessions
                .iter()
                .flat_map(|s| &s.items)
                .filter(|i| i.kind == ItemKind::New)
                .map(|i| (i.problem.clone().unwrap(), i.check))
                .collect::<Vec<_>>()
        };
        // One slot on a check day goes to the check.
        let one = news(1);
        assert_eq!(one.len(), 1);
        assert!(one[0].1, "{one:?}");
        // Two: the current technique's problem, then the check.
        let two = news(2);
        assert_eq!(two.len(), 2, "{two:?}");
        assert_eq!(two.iter().filter(|x| x.1).count(), 1, "{two:?}");
        assert_eq!(two.iter().find(|x| !x.1).unwrap().0, "p-one");
    }

    #[test]
    fn a_short_day_with_only_a_check_keeps_its_reviews_off() {
        // A 30-minute short day on its new turn: the check (w-3, since p-three was solved
        // on LeetCode) is its new work, so p-one's due review doesn't fill the rest.
        let c = queue_catalog();
        let mut e = two_at_gate();
        let t = at(10, 13, 9);
        e.push(ev(
            t,
            kind::LEETCODE_SOLVED,
            "p-three",
            "lc-p-three",
            &[("solved_at", &t.as_second().to_string())],
        ));
        e.extend(pass("p-one", "one", at(10, 13, 10), 10));
        let p = run_on(
            &c,
            &e,
            &settings(r#"{"daily_minutes":30,"new_per_day":1}"#),
            at(10, 14, 8),
        );
        // Today goes to the first check-in, so the check comes tomorrow.
        let next: Vec<(ItemKind, bool)> = p.days[1]
            .sessions
            .iter()
            .flat_map(|s| &s.items)
            .map(|i| (i.kind, i.check))
            .collect();
        assert_eq!(next, vec![(ItemKind::New, true)], "{:?}", p.days[1]);
    }

    #[test]
    fn the_last_days_note_says_reviews_only() {
        let s = settings(r#"{"interviews":[{"date":"2026-11-15","company":"meta"}]}"#);
        let p = run(&[], &s, at(11, 14, 8));
        let n = p
            .notes
            .iter()
            .find(|n| n.kind == "cram")
            .expect("a cram note");
        assert!(
            n.body.starts_with("From here it's reviews only"),
            "{}",
            n.body
        );
    }

    #[test]
    fn a_session_puts_the_new_problem_after_one_warm_up_review() {
        let it = |kind: ItemKind, title: &str| PlanItem {
            kind,
            tag: Tag::default(),
            problem: None,
            title: title.into(),
            technique: None,
            minutes: 10,
            reason: String::new(),
            note: None,
            chips: Vec::new(),
            check: false,
        };
        let mut items = vec![
            it(ItemKind::Review, "r1"),
            it(ItemKind::Review, "r2"),
            it(ItemKind::Review, "r3"),
            it(ItemKind::New, "n1"),
        ];
        interleave(&mut items);
        let order: Vec<&str> = items.iter().map(|i| i.title.as_str()).collect();
        assert_eq!(order, ["r1", "n1", "r2", "r3"]);
    }

    #[test]
    fn an_interview_with_a_time_gets_a_short_warm_up_before_it() {
        let s = settings(
            r#"{"interviews":[{"date":"2026-11-16","company":"meta","time":"14:00"}],
                "availability":[{"days":["mon","tue","wed","thu","fri","sat","sun"],"start":"09:00","end":"17:00"}]}"#,
        );
        let p = run(&[], &s, at(11, 14, 8));
        let day = p.days.iter().find(|d| d.date == "2026-11-16").unwrap();
        assert!(day.minutes <= WARMUP_MINUTES, "{} minutes", day.minutes);
        let cutoff = jiff::civil::date(2026, 11, 16)
            .at(13, 0, 0, 0)
            .to_zoned(chicago())
            .unwrap()
            .timestamp()
            .as_millisecond();
        assert!(
            day.sessions.iter().all(|x| x.end_ms <= cutoff),
            "ends an hour before"
        );
        assert!(
            day.sessions
                .iter()
                .flat_map(|x| &x.items)
                .all(|i| i.kind == ItemKind::Review),
            "reviews only"
        );
    }

    #[test]
    fn an_interview_within_three_weeks_puts_its_company_list_first() {
        // Meta's list: two-sum, then the playlist-only logger, which no plan offers otherwise.
        let s = settings(
            r#"{"interviews":[{"date":"2026-11-21","company":"meta"}],"target_companies":["stripe"],"new_per_day":1}"#,
        );
        let p = run(&[], &s, at(11, 14, 8));
        let new: Vec<_> = all_items(&p)
            .into_iter()
            .filter(|(_, i)| i.kind == ItemKind::New)
            .collect();
        let ids: Vec<_> = new.iter().map(|(_, i)| i.problem.as_deref()).collect();
        assert_eq!(&ids[..2], &[Some("two-sum"), Some("logger-rate-limiter")]);
        assert!(
            new[0]
                .1
                .reason
                .ends_with("Your interview is 7 days away. It's on the Meta list"),
            "{}",
            new[0].1.reason
        );
        assert!(!new[0].1.reason.contains("Stripe"), "{}", new[0].1.reason);
        assert_eq!(new[0].1.chips[0].text, "On the Meta list");
        // After the interview, the mastery queue's new work comes back.
        assert!(ids.len() > 2, "new work carries on after the interview");

        // A later interview's list takes over on the plan's own days once it's 3 weeks out.
        let later = settings(
            r#"{"interviews":[{"date":"2026-12-20","company":"stripe"}],"new_per_day":1}"#,
        );
        let p = run(&[], &later, at(11, 14, 8));
        let logger = all_items(&p)
            .into_iter()
            .find(|(_, i)| i.problem.as_deref() == Some("logger-rate-limiter"))
            .expect("Stripe's list is planned before its interview");
        assert!(
            logger.0 >= "2026-11-29" && logger.0 < "2026-12-20",
            "{}",
            logger.0
        );
    }

    #[test]
    fn an_interview_today_gets_a_good_luck_note() {
        let s = settings(r#"{"interviews":[{"date":"2026-11-14","company":"meta"}]}"#);
        let p = run(&[], &s, at(11, 14, 8));
        let n = p
            .notes
            .iter()
            .find(|n| n.kind == "date_passed")
            .expect("a note on the interview day");
        assert!(n.title.ends_with("is today."), "{}", n.title);
        assert!(n.body.starts_with("Good luck!"), "{}", n.body);
        assert_eq!(n.actions[0].label, "Add your next interview");
    }

    #[test]
    fn an_interview_today_stays_a_target_while_the_plan_paces_to_the_next() {
        let s = settings(
            r#"{"interviews":[{"date":"2026-11-14","company":"meta"},{"date":"2026-12-20","company":"stripe"}],
                "target_companies":["google"]}"#,
        );
        let r = s.resolved(jiff::civil::date(2026, 11, 14));
        assert_eq!(r.interview_date.as_deref(), Some("2026-12-20"));
        assert!(r.target_companies.iter().any(|c| c == "meta"));
        let only = settings(r#"{"interviews":[{"date":"2026-11-14","company":"meta"}]}"#);
        let r = only.resolved(jiff::civil::date(2026, 11, 14));
        assert_eq!(r.interview_date.as_deref(), Some("2026-11-14"));
    }

    #[test]
    fn two_interviews_pace_to_the_nearest_and_add_both_companies() {
        let s = settings(
            r#"{"interviews":[{"date":"2026-12-20","company":"stripe"},{"date":"2026-11-21","company":"meta"}],
                "target_companies":["stripe"],"new_per_day":2}"#,
        );
        let p = run(&[], &s, at(11, 14, 8));
        assert_eq!(p.interview_date.as_deref(), Some("2026-11-21"));
        assert_eq!(p.summary.days_left, Some(7));
        let flags: Vec<_> = p
            .interviews
            .iter()
            .map(|i| (i.date.as_str(), i.company.as_deref()))
            .collect();
        assert_eq!(
            flags,
            [("2026-11-21", Some("meta")), ("2026-12-20", Some("stripe"))]
        );
        // Meta was not a target: its set now shapes the plan.
        let first_new = all_items(&p)
            .into_iter()
            .find(|(_, i)| i.kind == ItemKind::New)
            .unwrap();
        assert!(
            first_new.1.reason.contains("Meta"),
            "{}",
            first_new.1.reason
        );
        assert!(p.notes.iter().all(|n| n.kind != "date_passed"));

        let c = good_catalog();
        let s2 = s.resolved(Date::constant(2026, 11, 14));
        let mock = |m, d| company_mock_on(&c, &s2, Date::constant(2026, m, d));
        assert_eq!(mock(11, 18).as_deref(), Some("Meta"));
        assert_eq!(mock(12, 17).as_deref(), Some("Stripe"));
        assert_eq!(mock(11, 19), None);

        // After Meta passes, pace moves on to Stripe and the Meta flag drops.
        let later = run(&[], &s, at(11, 22, 8));
        assert_eq!(later.interview_date.as_deref(), Some("2026-12-20"));
        assert_eq!(later.interviews.len(), 1);
    }

    #[test]
    fn a_single_date_still_works_as_one_interview() {
        let r =
            settings(r#"{"interview_date":"2026-11-21"}"#).resolved(Date::constant(2026, 11, 14));
        assert_eq!(r.interviews.len(), 1);
        assert_eq!(r.interviews[0].company, None);
        assert_eq!(r, r.resolved(Date::constant(2026, 11, 14)), "idempotent");
    }

    #[test]
    fn short_days_take_turns_between_new_work_and_reviews() {
        // Yesterday's pass is due today; 30 minutes holds a new problem or a review, not both.
        let events = pass("p-one", "a", at(11, 13, 19), 10);
        let p = run(
            &events,
            &settings(r#"{"daily_minutes":30,"new_per_day":1}"#),
            at(11, 14, 8),
        );
        let kinds = |d: &Day| -> Vec<ItemKind> {
            d.sessions
                .iter()
                .flat_map(|s| &s.items)
                .map(|i| i.kind)
                .collect()
        };
        assert_eq!(kinds(&p.days[0]), vec![ItemKind::New], "{:?}", p.days[0]);
        assert!(
            kinds(&p.days[1]).contains(&ItemKind::Review),
            "the review waits one day: {:?}",
            p.days[1]
        );
        for d in &p.days {
            assert!(d.minutes <= 30, "{} plans {} minutes", d.date, d.minutes);
        }
    }

    #[test]
    fn short_days_give_reviews_back_once_they_wait_too_long() {
        // Due Nov 7, a week overdue: the review comes first, not another new problem.
        let events = pass("p-one", "a", at(11, 6, 19), 10);
        let p = run(
            &events,
            &settings(r#"{"daily_minutes":30,"new_per_day":1}"#),
            at(11, 14, 8),
        );
        let first: Vec<ItemKind> = p.days[0]
            .sessions
            .iter()
            .flat_map(|s| &s.items)
            .map(|i| i.kind)
            .collect();
        assert_eq!(first, vec![ItemKind::Review]);
    }

    #[test]
    fn a_short_day_with_no_new_work_to_place_keeps_its_reviews() {
        // A 15-minute window holds a review but no new problem, so the review due today stays on today.
        let events = pass("p-one", "a", at(11, 13, 19), 10);
        let s = settings(
            r#"{"daily_minutes":15,"new_per_day":1,
                "availability":[{"days":["mon","tue","wed","thu","fri","sat","sun"],"start":"19:00","end":"19:15"}]}"#,
        );
        let p = run(&events, &s, at(11, 14, 8));
        assert!(
            p.days[0]
                .sessions
                .iter()
                .flat_map(|s| &s.items)
                .any(|i| i.kind == ItemKind::Review),
            "{:?}",
            p.days[0]
        );
    }

    #[test]
    fn the_interview_day_warm_up_still_holds_a_due_review() {
        let events = pass("p-one", "a", at(11, 15, 10), 10);
        let s = settings(
            r#"{"interviews":[{"date":"2026-11-16","company":"meta","time":"14:00"}],"new_per_day":1,
                "availability":[{"days":["mon","tue","wed","thu","fri","sat","sun"],"start":"09:00","end":"17:00"}]}"#,
        );
        let p = run(&events, &s, at(11, 14, 8));
        let day = p.days.iter().find(|d| d.date == "2026-11-16").unwrap();
        assert!(
            day.sessions
                .iter()
                .flat_map(|x| &x.items)
                .any(|i| i.kind == ItemKind::Review),
            "{day:?}"
        );
    }

    #[test]
    fn a_thin_plan_is_never_behind() {
        // Ten minutes on Sundays: goals per technique are gone, so nothing reads behind.
        let s = settings(
            r#"{"daily_minutes":10,"availability":[{"days":["sun"],"start":"10:00","end":"10:10"}]}"#,
        );
        let p = run(&[], &s, at(11, 14, 8));
        assert!(p.summary.on_track);
        assert!(p.summary.behind.is_empty());
        assert!(
            !p.summary.headline.contains("behind"),
            "{}",
            p.summary.headline
        );
        assert!(p.forecast.is_empty());
        let f = fixes(&good_catalog(), &[], &s, at(11, 14, 8), &chicago()).unwrap();
        assert_eq!(f, Fixes::default(), "no prep, nothing to fix");
        let dated =
            settings(r#"{"interview_date":"2026-11-16","new_per_day":1,"daily_minutes":20}"#);
        let p = run(&[], &dated, at(11, 14, 8));
        assert!(p.summary.on_track && p.forecast.is_empty());
        assert!(
            !p.summary.headline.contains("short"),
            "{}",
            p.summary.headline
        );
        let f = fixes(&good_catalog(), &[], &dated, at(11, 14, 8), &chicago()).unwrap();
        assert_eq!(
            f,
            Fixes::default(),
            "a date with no company list has no prep note"
        );
    }

    #[test]
    fn targeted_drills_follow_the_skill_model() {
        // p-one passed in 30 min (target 15) twice: too slow -> a timed rep.
        let events = [
            pass("p-one", "a", at(11, 1, 19), 30),
            pass("p-one", "b", at(11, 3, 19), 30),
        ]
        .concat();
        let p = run(
            &events,
            &settings(r#"{"daily_minutes":120}"#),
            at(11, 14, 8),
        );
        let drill = all_items(&p)
            .into_iter()
            .find(|(_, i)| {
                i.kind == ItemKind::Drill && i.chips.iter().any(|c| c.text == "Timed rep")
            })
            .expect("a timed rep is planned");
        assert_eq!(drill.1.problem.as_deref(), Some("p-one"));
    }

    #[test]
    fn mocks_need_history_and_come_weekly() {
        let c = good_catalog();
        let events: Vec<Event> = c
            .curriculum()
            .enumerate()
            .flat_map(|(i, p)| pass(&p.id, &format!("x{i}"), at(11, 1 + i as i8, 19), 5))
            .collect();
        // The test catalog has 4 curriculum problems: below MOCK_MIN_SEEN, so no mocks.
        let p = run(
            &events,
            &settings(r#"{"daily_minutes":120}"#),
            at(11, 14, 8),
        );
        assert_eq!(p.summary.mocks, 0);
        assert!(MOCK_MIN_SEEN > c.curriculum().count());
    }

    #[test]
    fn pack_respects_windows_and_session_length() {
        let (s, fitted) = pack(&[(600, 690), (1140, 1200)], &[20, 20, 20, 40, 30], 45);
        assert_eq!(fitted, 4);
        assert_eq!(s[0], (600, 640, vec![0, 1]));
        assert_eq!(s[1], (650, 670, vec![2]));
        assert_eq!(s[2], (1140, 1180, vec![3]));
        // One item longer than a session still gets its own session.
        let (s, fitted) = pack(&[(0, 120)], &[60], 45);
        assert_eq!((fitted, s[0].1), (1, 60));
    }

    #[test]
    fn plan_json_round_trips() {
        let p = run(&[], &Settings::default(), at(11, 14, 8));
        let back: Plan = serde_json::from_str(&serde_json::to_string(&p).unwrap()).unwrap();
        // `current` is for the notes only and never sent.
        assert_eq!(
            Plan {
                current: p.current.clone(),
                ..back
            },
            p
        );
    }

    #[test]
    fn bad_settings_are_errors() {
        let c = good_catalog();
        let tz = chicago();
        let now = at(11, 14, 8);
        assert!(
            plan(
                &c,
                &[],
                &settings(r#"{"interview_date":"soon"}"#),
                now,
                &tz,
                ""
            )
            .is_err()
        );
        assert!(plan(&c, &[], &settings(r#"{"days_off":["x"]}"#), now, &tz, "").is_err());
        assert!(
            serde_json::from_str::<Settings>(r#"{"theme":"dark","new_per_day":2}"#).is_ok(),
            "unknown fields ignored"
        );
    }

    const WINDOWS: &str = r#""availability":[{"days":["mon","tue","wed","thu","fri"],"start":"19:00","end":"21:00"},
                {"days":["sat","sun"],"start":"10:00","end":"13:00"}]"#;

    #[test]
    fn weekend_budget_and_day_overrides() {
        let s = settings(&format!(
            r#"{{"daily_minutes":30,"weekend_minutes":120,"day_minutes":{{"2026-11-16":15}},{WINDOWS}}}"#
        ));
        let p = run(&[], &s, at(11, 14, 8));
        let day = |d: &str| p.days.iter().find(|x| x.date == d).unwrap();
        assert_eq!((day("2026-11-14").cap, day("2026-11-15").cap), (120, 120));
        assert_eq!(day("2026-11-16").cap, 15, "a shorter day");
        assert_eq!(day("2026-11-17").cap, 30);
        assert_eq!(
            day("2026-11-17").windows,
            vec![Span {
                start: "19:00".into(),
                end: "21:00".into()
            }]
        );
        let off = settings(&format!(r#"{{"days_off":["2026-11-17"],{WINDOWS}}}"#));
        let p = run(&[], &off, at(11, 14, 8));
        let d = p.days.iter().find(|x| x.date == "2026-11-17").unwrap();
        assert!(d.off && d.rest && d.cap == 0 && d.windows.is_empty());
    }

    fn busy(blocks: &[(Timestamp, Timestamp)]) -> String {
        let b: Vec<Busy> = blocks
            .iter()
            .map(|(s, e)| Busy {
                start_ms: s.as_millisecond(),
                end_ms: e.as_millisecond(),
            })
            .collect();
        format!(r#""busy":{}"#, serde_json::to_string(&b).unwrap())
    }

    fn overlaps(s: &Session, (a, b): (Timestamp, Timestamp)) -> bool {
        s.start_ms < b.as_millisecond() && a.as_millisecond() < s.end_ms
    }

    #[test]
    fn sessions_never_overlap_a_busy_block() {
        // Tuesday 19:00 to 21:00 has a 19:30 to 20:15 meeting.
        let meeting = (
            at(11, 17, 19) + SignedDuration::from_mins(30),
            at(11, 17, 20) + SignedDuration::from_mins(15),
        );
        let s = settings(&format!(
            r#"{{"daily_minutes":90,{},{WINDOWS}}}"#,
            busy(&[meeting])
        ));
        let p = run_on(&many_catalog(), &[], &s, at(11, 14, 8));
        let tue = p.days.iter().find(|d| d.date == "2026-11-17").unwrap();
        assert!(
            !tue.sessions.is_empty(),
            "the free time around it is still used"
        );
        assert!(tue.sessions.iter().all(|x| !overlaps(x, meeting)));
        assert_eq!(
            tue.windows,
            vec![
                Span {
                    start: "19:00".into(),
                    end: "19:30".into()
                },
                Span {
                    start: "20:15".into(),
                    end: "21:00".into()
                }
            ]
        );
        assert!(
            p.days
                .iter()
                .flat_map(|d| &d.sessions)
                .all(|x| !overlaps(x, meeting))
        );
    }

    #[test]
    fn a_fully_busy_day_gets_no_sessions() {
        // An all-day block on Wednesday, local midnight to midnight.
        let day = (at(11, 18, 0), at(11, 19, 0));
        let s = settings(&format!(
            r#"{{"daily_minutes":60,{},{WINDOWS}}}"#,
            busy(&[day])
        ));
        let p = run(&[], &s, at(11, 14, 8));
        let wed = p.days.iter().find(|d| d.date == "2026-11-18").unwrap();
        assert!(wed.sessions.is_empty() && wed.rest && wed.windows.is_empty());
        let thu = p.days.iter().find(|d| d.date == "2026-11-19").unwrap();
        assert!(!thu.sessions.is_empty(), "the next day is untouched");
    }

    #[test]
    fn busy_blocks_at_the_window_edges() {
        // Ends as the window opens, starts as it closes: both leave 19:00 to 21:00 free.
        let before = (at(11, 17, 18), at(11, 17, 19));
        let after = (at(11, 17, 21), at(11, 17, 22));
        let s = settings(&format!(
            r#"{{"daily_minutes":60,{},{WINDOWS}}}"#,
            busy(&[before, after])
        ));
        let p = run_on(&many_catalog(), &[], &s, at(11, 14, 8));
        let tue = p.days.iter().find(|d| d.date == "2026-11-17").unwrap();
        assert_eq!(
            tue.windows,
            vec![Span {
                start: "19:00".into(),
                end: "21:00".into()
            }]
        );
        assert_eq!(tue.sessions[0].start_ms, at(11, 17, 19).as_millisecond());
        // Overlapping the start and the end trims the window from both sides.
        let head = (
            at(11, 17, 18),
            at(11, 17, 19) + SignedDuration::from_mins(20),
        );
        let tail = (
            at(11, 17, 20) + SignedDuration::from_mins(40),
            at(11, 17, 23),
        );
        let s = settings(&format!(
            r#"{{"daily_minutes":60,{},{WINDOWS}}}"#,
            busy(&[head, tail])
        ));
        let p = run_on(&many_catalog(), &[], &s, at(11, 14, 8));
        let tue = p.days.iter().find(|d| d.date == "2026-11-17").unwrap();
        assert_eq!(
            tue.windows,
            vec![Span {
                start: "19:20".into(),
                end: "20:40".into()
            }]
        );
        assert!(
            tue.sessions
                .iter()
                .all(|x| !overlaps(x, head) && !overlaps(x, tail))
        );
        // A block across midnight covers the end of one day and the start of the next.
        let tz = chicago();
        let late = (at(11, 16, 23), at(11, 17, 1));
        assert_eq!(
            busy_on(
                jiff::civil::date(2026, 11, 16),
                &settings(&format!("{{{}}}", busy(&[late]))).busy,
                &tz
            ),
            vec![(23 * 60, DAY_MINUTES)]
        );
        assert_eq!(
            busy_on(
                jiff::civil::date(2026, 11, 17),
                &settings(&format!("{{{}}}", busy(&[late]))).busy,
                &tz
            ),
            vec![(0, 60)]
        );
        // Unreadable time fails closed: the whole day is busy.
        let bad = [Busy {
            start_ms: i64::MIN,
            end_ms: i64::MAX,
        }];
        assert_eq!(
            busy_on(jiff::civil::date(2026, 11, 17), &bad, &tz),
            vec![(0, DAY_MINUTES)]
        );
    }

    #[test]
    fn a_move_takes_the_time_to_its_new_slot() {
        let base = settings(&format!(r#"{{"daily_minutes":60,{WINDOWS}}}"#));
        let p = run_on(&many_catalog(), &[], &base, at(11, 14, 8));
        let tue = p.days.iter().find(|d| d.date == "2026-11-17").unwrap();
        assert_eq!(tue.sessions[0].start_ms, at(11, 17, 19).as_millisecond());
        // Tuesday's 19:00 hour moves to Thursday at 07:00, outside any window.
        let moved = settings(&format!(
            r#"{{"daily_minutes":60,"moves":[{{"from":"2026-11-17","from_start":"19:00","to":"2026-11-19","to_start":"07:00","minutes":60}}],{WINDOWS}}}"#
        ));
        let p = run_on(&many_catalog(), &[], &moved, at(11, 14, 8));
        let tue = p.days.iter().find(|d| d.date == "2026-11-17").unwrap();
        let thu = p.days.iter().find(|d| d.date == "2026-11-19").unwrap();
        assert_eq!(tue.cap, 0);
        assert!(tue.sessions.is_empty(), "nothing left on Tuesday");
        assert_eq!(thu.cap, 120, "Thursday carries both hours");
        let first = &thu.sessions[0];
        assert_eq!(first.start_ms, at(11, 19, 7).as_millisecond());
        assert_eq!(first.moved_from.as_deref(), Some("2026-11-17"));
        assert_eq!(
            thu.windows[0],
            Span {
                start: "07:00".into(),
                end: "08:00".into()
            }
        );
        let eight = at(11, 19, 8).as_millisecond();
        assert!(
            thu.sessions
                .iter()
                .all(|s| s.moved_from.is_some() == (s.start_ms < eight)),
            "only the moved hour's sessions say where they came from"
        );
    }

    #[test]
    fn a_dropped_block_keeps_its_time_and_the_rest_stay_put() {
        let wins = r#""availability":[{"days":["mon","tue","wed","thu","fri"],"start":"18:00","end":"22:00"}]"#;
        let with = |mv: &str| settings(&format!(r#"{{"daily_minutes":120,{mv}{wins}}}"#));
        let tue = |p: &Plan| {
            p.days
                .iter()
                .find(|x| x.date == "2026-11-17")
                .unwrap()
                .clone()
        };
        let before = tue(&run_on(&many_catalog(), &[], &with(""), at(11, 14, 8)));
        assert_eq!(before.sessions[0].start_ms, at(11, 17, 18).as_millisecond());
        assert!(before.sessions.len() > 1);
        // Monday's 18:00 block goes to Tuesday 21:00, after Tuesday's own sessions end.
        let drop_at = |hhmm: &str| {
            let mv = format!(
                r#""moves":[{{"from":"2026-11-16","from_start":"18:00","to":"2026-11-17","to_start":"{hhmm}","minutes":25}}],"#
            );
            tue(&run_on(&many_catalog(), &[], &with(&mv), at(11, 14, 8)))
        };
        let late = drop_at("21:00");
        let landed = late
            .sessions
            .iter()
            .find(|s| s.moved_from.is_some())
            .unwrap();
        assert_eq!(
            landed.start_ms,
            at(11, 17, 21).as_millisecond(),
            "lands on the dropped time"
        );
        let own: Vec<_> = late
            .sessions
            .iter()
            .filter(|s| s.moved_from.is_none())
            .collect();
        assert!(!own.is_empty());
        assert!(
            own.iter()
                .all(|s| before.sessions.iter().any(|b| b.start_ms == s.start_ms)),
            "Tuesday's other sessions keep their times"
        );
        // Dropped at 19:30, inside the window: lands at 19:30 and the 18:00 session stays.
        let mid = drop_at("19:30");
        let landed = mid
            .sessions
            .iter()
            .find(|s| s.moved_from.is_some())
            .unwrap();
        assert_eq!(
            landed.start_ms,
            at(11, 17, 19).as_millisecond() + 30 * 60_000
        );
        assert_eq!(mid.sessions[0].start_ms, at(11, 17, 18).as_millisecond());
        assert_eq!(
            mid.windows, before.windows,
            "the window still shows unbroken"
        );
    }

    #[test]
    fn items_carry_tags_chips_and_short_reasons() {
        let events = [
            pass("p-one", "a", at(11, 10, 19), 5),
            gave_up("p-two", "b", at(11, 11, 19)),
        ]
        .concat();
        let s = settings(&format!(
            r#"{{"interview_date":"2026-11-30","target_companies":["meta"],"daily_minutes":120,{WINDOWS}}}"#
        ));
        let p = run(&events, &s, at(11, 14, 8));
        for (_, it) in all_items(&p) {
            assert!(it.chips.len() <= 3, "{:?}", it.chips);
            assert!(
                it.reason.chars().next().unwrap().is_uppercase()
                    || it.reason.starts_with(char::is_numeric),
                "{}",
                it.reason
            );
            assert!(
                !it.reason.to_lowercase().starts_with("weak spot"),
                "never repeat the tag: {}",
                it.reason
            );
            match it.kind {
                ItemKind::Review => assert_eq!(it.tag, Tag::Review),
                ItemKind::Mock => assert_eq!(it.tag, Tag::Mock),
                ItemKind::Checkpoint => assert_eq!(it.tag, Tag::Check),
                _ => assert_ne!(it.tag, Tag::Weak, "two attempts never earn a weak tag"),
            }
        }
        let meta = all_items(&p)
            .into_iter()
            .find(|(_, i)| i.problem.as_deref() == Some("two-sum"))
            .unwrap();
        assert!(
            meta.1.chips.iter().any(|c| c.text == "Meta leans on three"),
            "{:?}",
            meta.1.chips
        );
    }

    #[test]
    fn a_missed_day_says_where_its_reviews_went() {
        // Passed two problems on Thursday; both 1-day reviews were due Friday, which was skipped.
        let events = [
            pass("p-one", "a", at(11, 12, 19), 5),
            pass("p-two", "b", at(11, 12, 19), 5),
        ]
        .concat();
        let s = settings(&format!(
            r#"{{"interview_date":"2026-12-07","daily_minutes":60,{WINDOWS}}}"#
        ));
        let p = run(&events, &s, at(11, 14, 8));
        let n = p
            .notes
            .iter()
            .find(|n| n.kind == "missed")
            .expect("missed note");
        assert_eq!(n.title, "Friday's session didn't happen.");
        assert!(
            n.body.starts_with("We moved its 2 reviews into today"),
            "{}",
            n.body
        );
        assert!(
            n.body.contains("Nothing is more than a day late"),
            "{}",
            n.body
        );
        assert!(
            !n.body.ends_with('.'),
            "UI text ends without a period: {}",
            n.body
        );
    }

    #[test]
    fn away_great_day_cram_and_passed_dates() {
        let s = settings(&format!(r#"{{"daily_minutes":60,{WINDOWS}}}"#));
        let away = run(&pass("p-one", "a", at(11, 3, 19), 5), &s, at(11, 14, 8));
        let n = away.notes.iter().find(|n| n.kind == "away").expect("away");
        assert_eq!(n.title, "You've been away since Nov 4.");
        assert!(n.body.contains("1 review is spread over"), "{}", n.body);

        // Friday's plan (from Thursday's history) held one review; Friday cleared four.
        let mut events = pass("p-one", "a", at(11, 12, 19), 5);
        for (i, id) in ["p-one", "p-two", "p-three", "two-sum"].iter().enumerate() {
            events.extend(pass(id, &format!("f{i}"), at(11, 13, 19), 5));
        }
        let great = run(
            &events,
            &settings(&format!(
                r#"{{"daily_minutes":15,"new_per_day":0,{WINDOWS}}}"#
            )),
            at(11, 14, 8),
        );
        let n = great
            .notes
            .iter()
            .find(|n| n.kind == "great_day")
            .expect("great day");
        assert!(
            n.title
                .starts_with("You cleared 4 problems yesterday, 3 more"),
            "{}",
            n.title
        );
        assert_eq!(
            n.body,
            "All of it counts, and the plan now picks up from where you got to"
        );
        // With an interview date and a company, the note says the same: goals per
        // technique are gone, so nothing is "short of its goal" or "back on track".
        let mut friday = Vec::new();
        for (i, id) in ["p-one", "p-two", "p-three"].iter().enumerate() {
            friday.extend(pass(id, &format!("g{i}"), at(11, 13, 19), 5));
        }
        let great_body = |date: &str, company: &str| {
            let s = settings(&format!(
                r#"{{"interview_date":"{date}","target_companies":["{company}"],"daily_minutes":30,"new_per_day":1,{WINDOWS}}}"#
            ));
            run(&friday, &s, at(11, 14, 8))
                .notes
                .into_iter()
                .find(|n| n.kind == "great_day")
                .expect("great day")
                .body
        };
        let body = great_body("2026-11-16", "meta");
        assert_eq!(body, n.body);
        assert!(
            !body.contains("short") && !body.contains("on track"),
            "{body}"
        );

        let cram = run(
            &[],
            &settings(r#"{"interview_date":"2026-11-18"}"#),
            at(11, 14, 8),
        );
        assert!(
            cram.notes
                .iter()
                .any(|n| n.kind == "cram" && n.title == "4 days to go.")
        );

        let passed = run(
            &[],
            &settings(r#"{"interview_date":"2026-11-07","target_companies":["meta"]}"#),
            at(11, 14, 8),
        );
        let n = &passed.notes[0];
        assert_eq!(
            (n.kind.as_str(), n.title.as_str()),
            (
                "date_passed",
                "Your Meta interview was Nov 7. How did it go?"
            )
        );
        assert_eq!(n.actions.len(), 2);
        assert!(
            passed.interview_date.is_none(),
            "the plan rolls on without it"
        );
    }

    #[test]
    fn topics_that_wont_be_ready_before_the_interview_say_so() {
        // Monday's interview is two days out, so both days are reviews only.
        let s = settings(&format!(
            r#"{{"interviews":[{{"date":"2026-11-18","company":"meta"}}],{WINDOWS}}}"#
        ));
        let c = good_catalog();
        let p = run(&[], &s, at(11, 16, 8));
        let pc = p.prep.expect("prep for Meta");
        assert_eq!(
            pc.topics.len(),
            1,
            "two-sum's module; the logger is list-only"
        );
        assert_eq!(pc.topics[0].status, "depth");
        assert_eq!(pc.covered(), 0, "{pc:?}");
        let note = fixes(&c, &[], &s, at(11, 16, 8), &chicago())
            .unwrap()
            .note
            .expect("a note when a topic won't be ready");
        assert!(
            note.title
                .contains("the one topic Meta leans on won't be ready by Nov 18"),
            "{}",
            note.title
        );
        assert_eq!(
            note.body,
            "It won't get any practice before then, and reviews still come first. Even 2 h on weekdays isn't enough to get it ready in time, so add another practice window or more weekend time"
        );
        // No weekday budget adds a practice day, so the note offers a window instead.
        assert_eq!(note.actions[0].kind, "availability");

        // With room, the topic is reached and the note goes away.
        let roomy = settings(&format!(
            r#"{{"interviews":[{{"date":"2026-11-21","company":"meta"}}],{WINDOWS}}}"#
        ));
        let pc = run(&[], &roomy, at(11, 16, 8)).prep.unwrap();
        assert_eq!(pc.covered(), pc.topics.len(), "{pc:?}");
        assert!(
            fixes(&c, &[], &roomy, at(11, 16, 8), &chicago())
                .unwrap()
                .note
                .is_none()
        );
    }

    #[test]
    fn a_topic_you_have_never_practiced_starts_with_a_warm_up() {
        // The fixture's techniques have no notes, so the ramp is just the warm-up here.
        let s = settings(r#"{"interviews":[{"date":"2026-11-21","company":"meta"}]}"#);
        let p = run(&[], &s, at(11, 16, 8));
        let (_, first) = all_items(&p)
            .into_iter()
            .find(|(_, i)| i.kind != ItemKind::Review)
            .expect("new work before the interview");
        assert_eq!(first.problem.as_deref(), Some("two-sum"));
        assert_eq!(
            first.reason.matches("interview is").count(),
            1,
            "the reason says how far away the interview is once: {}",
            first.reason
        );
        assert!(
            first.reason.ends_with("It's on the Meta list"),
            "{}",
            first.reason
        );
    }

    #[test]
    fn dream_companies_get_a_checklist_when_no_interview_is_near() {
        let s = settings(r#"{"target_companies":["meta"]}"#);
        let p = run(&[], &s, at(11, 16, 8));
        assert!(p.prep.is_none());
        let d = p.dream.expect("a checklist for Meta");
        assert_eq!(d.company, "Meta");
        assert_eq!(
            d.topics.len(),
            1,
            "beta; the bank logger and mixed practice don't count"
        );
        assert_eq!(d.topics[0].status, "depth");
        assert!(d.topics[0].practiced_by.is_some(), "{d:?}");

        // Interview prep takes over the checklist inside three weeks.
        let near = settings(
            r#"{"target_companies":["meta"],"interviews":[{"date":"2026-11-21","company":"meta"}]}"#,
        );
        let p = run(&[], &near, at(11, 16, 8));
        assert!(p.prep.is_some() && p.dream.is_none());
    }

    #[test]
    fn a_topic_you_already_know_is_ready_from_the_start() {
        // Clean solves of two-sum, beta/three's only problem, master it: reviews only.
        let events: Vec<Event> = (0..4)
            .flat_map(|d| pass("two-sum", &format!("a{d}"), at(11, 2 + d * 3, 9), 10))
            .collect();
        let s = settings(r#"{"interviews":[{"date":"2026-11-21","company":"meta"}]}"#);
        let pc = run(&events, &s, at(11, 16, 8)).prep.unwrap();
        assert_eq!(pc.topics[0].status, "mastered", "{pc:?}");
        assert_eq!(pc.covered(), 1);
    }

    #[test]
    fn every_interview_gets_its_own_checklist_and_date() {
        let s = settings(
            r#"{"interviews":[{"date":"2027-01-20","company":"stripe"},{"date":"2026-11-25","company":"meta"}]}"#,
        );
        let p = run(&[], &s, at(11, 16, 8));
        let r: Vec<_> = p
            .readiness
            .iter()
            .map(|r| (r.slug.as_str(), r.date.as_str(), r.starts.as_str(), r.early))
            .collect();
        assert_eq!(
            r,
            [
                ("meta", "2026-11-25", "2026-11-16", false),
                ("stripe", "2027-01-20", "2026-12-30", false)
            ]
        );
        // The plan runs through the later interview, so its prep is planned too.
        assert!(p.end.as_str() >= "2027-01-19", "{}", p.end);
        assert_eq!(p.prep.as_ref().map(|c| c.slug.as_str()), Some("meta"));
        assert!(p.readiness[0].today.is_some() && p.readiness[1].today.is_none());
    }

    /// The fixture with six more Beta problems, all on Meta's list, and a few more Alpha
    /// ones, so a topic takes several problems to get solid.
    fn deep_catalog() -> Catalog {
        let mut v: serde_json::Value = serde_json::from_str(crate::testutil::GOOD_JSON).unwrap();
        let problems = v["problems"].as_array_mut().unwrap();
        let base = problems.len();
        let sum = problems[3].clone();
        let one = problems[0].clone();
        for i in 0..6 {
            let mut p = sum.clone();
            p["id"] = serde_json::json!(format!("beta-{i}"));
            p["title"] = serde_json::json!(format!("Beta {i}"));
            p["leetcode"] = serde_json::json!(9000 + i + base);
            p["url"] = serde_json::json!(format!("https://leetcode.com/problems/beta-{i}"));
            problems.push(p);
        }
        for i in 0..6 {
            let mut p = one.clone();
            p["id"] = serde_json::json!(format!("alpha-{i}"));
            p["title"] = serde_json::json!(format!("Alpha {i}"));
            p["leetcode"] = serde_json::json!(9000 + i + base);
            p["url"] = serde_json::json!(format!("https://leetcode.com/problems/alpha-{i}"));
            problems.push(p);
        }
        // Beta 3 to 5 make up a second Beta technique, so Beta needs two days to leave
        // Learning at one new problem a day.
        let mut four = v["modules"][1]["techniques"][0].clone();
        four["id"] = serde_json::json!("four");
        four["title"] = serde_json::json!("Four");
        four["number"] = serde_json::json!(2);
        four["problems"] = serde_json::json!([]);
        v["modules"][1]["techniques"]
            .as_array_mut()
            .unwrap()
            .push(four);
        for i in 3..6 {
            v["problems"][base + i]["technique"] = serde_json::json!(1);
        }
        let entries = v["playlists"][0]["entries"].as_array_mut().unwrap();
        for i in 0..6 {
            entries.push(serde_json::json!({
                "title": format!("Beta {i}"),
                "url": format!("https://leetcode.com/problems/beta-{i}"),
                "problem": base + i,
            }));
        }
        Catalog::from_json(&v.to_string(), std::path::PathBuf::new()).unwrap()
    }

    #[test]
    fn prep_starts_early_when_three_weeks_are_not_enough() {
        let c = deep_catalog();
        let go = |json: &str| {
            plan(
                &c,
                &[],
                &settings(json),
                at(11, 16, 8),
                &chicago(),
                "America/Chicago",
            )
            .unwrap()
        };
        // Days off fill most of the usual three weeks, and the days before them.
        let off: Vec<String> = (0..12)
            .map(|i| add_days(Date::constant(2026, 11, 17), i).to_string())
            .chain((0..19).map(|i| add_days(Date::constant(2026, 11, 30), i).to_string()))
            .collect();
        let p = go(&format!(
            r#"{{"interviews":[{{"date":"2026-12-20","company":"meta"}}],"new_per_day":1,"daily_minutes":45,"focus_topics":["alpha"],"days_off":{off:?}}}"#
        ));
        // One free day in the window can't get both Beta techniques past Learning, so its
        // prep starts now.
        let r = &p.readiness[0];
        assert!(r.early, "{r:?}");
        assert_eq!(r.starts, "2026-11-16");
        assert_eq!(r.covered(), r.topics.len(), "{r:?}");
        assert_eq!(p.prep.as_ref(), Some(r), "today's new work is Meta's");

        // With the days free, three weeks are enough and prep starts on time.
        let p = go(
            r#"{"interviews":[{"date":"2026-12-20","company":"meta"}],"new_per_day":1,"daily_minutes":45,"focus_topics":["alpha"]}"#,
        );
        let r = &p.readiness[0];
        assert!(!r.early, "{r:?}");
        assert_eq!(r.starts, "2026-11-29");
        assert!(p.prep.is_none());
    }

    #[test]
    fn a_topic_that_isnt_ready_says_what_your_results_show() {
        // A pass a month ago with a review due since, then a give-up.
        let mut events = pass("two-sum", "a1", at(10, 10, 9), 30);
        events.extend(gave_up("two-sum", "a2", at(11, 12, 9)));
        let s = settings(r#"{"interviews":[{"date":"2026-11-25","company":"meta"}]}"#);
        let p = run(&events, &s, at(11, 16, 8));
        let t = &p.readiness[0].topics[0];
        assert_ne!(t.status, "mastered", "{t:?}");
        let why = t.why.as_deref().expect("a reason");
        assert!(why.contains("review"), "{why}");
    }

    const TRIAGE_TITLES: [&str; 8] = [
        "Arrays",
        "Strings",
        "Graphs",
        "Trees",
        "Heaps",
        "Stacks",
        "Intervals",
        "Tries",
    ];

    /// Eight one-technique modules, `m0` to `m7`, with four problems each (`m0-1` to
    /// `m0-4`). Meta's list leans on them 4, 4, 3, 3, 2, 2, 1 and 1 times.
    fn triage_catalog() -> Catalog {
        let mut v: serde_json::Value = serde_json::from_str(crate::testutil::GOOD_JSON).unwrap();
        let module = v["modules"][1].clone();
        let mut entries = Vec::new();
        for (n, title) in TRIAGE_TITLES.iter().enumerate() {
            let mut m = module.clone();
            m["id"] = serde_json::json!(format!("m{n}"));
            m["title"] = serde_json::json!(title);
            m["number"] = serde_json::json!(3 + n);
            m["techniques"][0]["id"] = serde_json::json!(format!("t{n}"));
            m["techniques"][0]["title"] = serde_json::json!(format!("{title} basics"));
            m["techniques"][0]["problems"] = serde_json::json!([]);
            v["modules"].as_array_mut().unwrap().push(m);
            let weight = [4, 4, 3, 3, 2, 2, 1, 1][n];
            for k in 1..=4 {
                let id = format!("m{n}-{k}");
                add_problem(&mut v, &id, 3 + n, 0);
                let i = v["problems"].as_array().unwrap().len() - 1;
                let url = format!("https://leetcode.com/problems/{id}/");
                v["problems"][i]["url"] = serde_json::json!(url);
                v["problems"][i]["leetcode"] = serde_json::json!(5000 + i);
                if k <= weight {
                    entries.push(serde_json::json!({"title": id, "url": url, "problem": i}));
                }
            }
        }
        v["playlists"][0]["entries"] = serde_json::json!(entries);
        Catalog::from_json(&v.to_string(), std::path::PathBuf::new()).unwrap()
    }

    /// Arrays and Strings (the heaviest topics) practiced to Strong, plus alpha's two
    /// problems, so eight problems are seen and a mock can run.
    fn triage_events() -> Vec<Event> {
        [
            reps(&["m0-1", "m0-2", "m0-3", "p-one"], &[1, 2, 5, 12], 8),
            reps(&["m1-1", "m1-2", "m1-3", "p-two"], &[1, 2, 5, 12], 13),
        ]
        .concat()
    }

    /// Meta on Dec 6, planned on Monday Nov 16: 18 days with new work before the last
    /// two review-only days.
    fn triage_plan() -> Plan {
        let s =
            settings(r#"{"interviews":[{"date":"2026-12-06","company":"meta"}],"new_per_day":2}"#);
        run_on(&triage_catalog(), &triage_events(), &s, at(11, 16, 8))
    }

    fn status_of<'a>(p: &'a Plan, module: &str) -> &'a str {
        p.prep
            .as_ref()
            .unwrap()
            .topics
            .iter()
            .find(|t| t.module == module)
            .map(|t| t.status.as_str())
            .unwrap_or_else(|| panic!("{module} on the checklist"))
    }

    /// New items in a module before a date.
    fn new_in(c: &Catalog, p: &Plan, module: usize, before: &str) -> usize {
        all_items(p)
            .into_iter()
            .filter(|(d, i)| {
                *d < before
                    && i.kind == ItemKind::New
                    && i.problem
                        .as_deref()
                        .and_then(|id| c.problem(id))
                        .is_some_and(|q| q.module == module)
            })
            .count()
    }

    #[test]
    fn triage_depth_by_weight_times_weakness() {
        let c = triage_catalog();
        let e = triage_events();
        let now = at(11, 16, 8);
        let tz = chicago();
        let target = |id: &str| c.problem(id).map_or(SignedDuration::ZERO, target_of);
        let states = schedule::compute(&e, target, |id| c.problem(id).map(|p| p.module), &tz);
        let report = skills::assess(&c, &e, &states, now, &tz);
        let weights = [4.0, 4.0, 3.0, 3.0, 2.0, 2.0, 1.0, 1.0];
        let mut rank: Vec<(f64, usize)> = (0..8)
            .map(|n| {
                (
                    weights[n] * (1.0 - report.get(3 + n, 0).unwrap().mastery),
                    n,
                )
            })
            .collect();
        rank.sort_by(|a, b| b.0.total_cmp(&a.0).then(a.1.cmp(&b.1)));
        // 18 days at 2 a day is 36 slots; with 8 topics, k depth topics leave 8 - k
        // warm-ups, and the largest k with 3k + (8 - k) <= 36 is past the cap of 6.
        let k = 6;
        let depth: HashSet<usize> = rank[..k].iter().map(|x| x.1).collect();
        let p = triage_plan();
        for n in 0..8 {
            let want = if depth.contains(&n) {
                "depth"
            } else {
                "warmup"
            };
            assert_eq!(status_of(&p, &format!("m{n}")), want, "m{n}: {rank:?}");
        }
        // The two heaviest topics are strong already, so the lighter, weaker ones go deep.
        assert_eq!(status_of(&p, "m0"), "warmup");
        assert_eq!(status_of(&p, "m1"), "warmup");
        assert_eq!(triage_depth_count(18 * 2, 8), 6);
        assert_eq!(triage_depth_count(18, 8), 5, "2k <= 18 - 8");
        assert_eq!(triage_depth_count(3, 8), 1, "at least one");
        assert_eq!(triage_depth_count(36, 2), 2, "never more than the topics");
    }

    /// Warm-up topics' other problems are all seen here, so spare room never reaches them.
    #[test]
    fn triage_warmup_once() {
        let c = triage_catalog();
        let p = triage_plan();
        for n in [0, 1] {
            assert_eq!(status_of(&p, &format!("m{n}")), "warmup");
            assert_eq!(new_in(&c, &p, 3 + n, "2026-12-04"), 1, "m{n}");
        }
        // Every depth topic gets more than one new problem.
        for n in 2..8 {
            assert!(new_in(&c, &p, 3 + n, "2026-12-04") > 1, "m{n}");
        }
    }

    /// At the default 60 minutes a day, with the triage fill's reviews piling up.
    #[test]
    fn triage_keeps_mock_and_review_only() {
        let p = triage_plan();
        let items = all_items(&p);
        assert!(
            items
                .iter()
                .any(|(d, i)| *d == "2026-12-03" && i.kind == ItemKind::Mock),
            "the Meta mock 3 days before"
        );
        assert!(
            !items
                .iter()
                .any(|(d, i)| ("2026-12-04".."2026-12-07").contains(d)
                    && matches!(i.kind, ItemKind::New | ItemKind::Note)),
            "no new work in the last 2 days"
        );
    }

    #[test]
    fn triage_note_names_depth_topics() {
        let p = triage_plan();
        let depth: Vec<String> = p
            .prep
            .as_ref()
            .unwrap()
            .topics
            .iter()
            .filter(|t| t.status == "depth")
            .map(|t| skills::mid_sentence(&t.title))
            .collect();
        assert_eq!(depth.len(), 6);
        let n = p
            .notes
            .iter()
            .find(|n| n.kind == "triage")
            .expect("a triage note");
        assert!(n.title.contains(&top_three(&depth)), "{}", n.title);
        assert!(
            n.title.contains(&format!("{}, and 3 more", depth[2])),
            "the top three, then a count: {}",
            n.title
        );
        assert_eq!(top_three(&depth[..3]), and_list(&depth[..3]));
        assert!(n.title.contains("Meta"), "{}", n.title);
        assert!(!n.title.ends_with('.') && !n.body.ends_with('.'), "{n:?}");
        assert!(!n.title.contains('\u{2014}') && !n.body.contains('\u{2014}'));
    }

    #[test]
    fn triage_mastered_topics_review_only() {
        let mut v = queue_json();
        for id in ["b-3", "b-4"] {
            add_problem(&mut v, id, 1, 0);
        }
        let entries = v["playlists"][0]["entries"].as_array_mut().unwrap();
        for (id, i) in [("b-3", 12), ("b-4", 13)] {
            entries.push(serde_json::json!({
                "title": id,
                "url": format!("https://leetcode.com/problems/{id}"),
                "problem": i,
            }));
        }
        let c = Catalog::from_json(&v.to_string(), std::path::PathBuf::new()).unwrap();
        assert_eq!(c.problems()[13].id, "b-4");
        // Beta reaches the gate, then b-2 opened with the topic hidden passes clean.
        let mut e = reps(&["two-sum", "b-1"], &[1, 2, 5, 12], 9);
        let mut check = pass("b-2", "chk", at(10, 13, 9), 5);
        check[0].data.insert("topic_shown".into(), "0".into());
        e.extend(check);
        let now = at(11, 16, 8);
        assert_eq!(mastery_of(&c, &e, now)[2].stage, Stage::Mastered);
        let s =
            settings(r#"{"interviews":[{"date":"2026-12-01","company":"meta"}],"new_per_day":2}"#);
        let p = run_on(&c, &e, &s, now);
        assert_eq!(status_of(&p, "beta"), "mastered");
        assert_eq!(new_in(&c, &p, 1, "2026-12-01"), 0);
        assert!(
            all_items(&p).iter().any(|(d, i)| *d < "2026-12-01"
                && i.kind == ItemKind::Review
                && matches!(i.problem.as_deref(), Some("two-sum" | "b-1" | "b-2"))),
            "it still gets reviews"
        );
    }

    #[test]
    fn resumes_after_interview() {
        // Meta was yesterday, and two-sum got its prep before it. Stripe is the next
        // interview, too far off for its prep to have started.
        let c = queue_catalog();
        let e = pass("two-sum", "a", at(11, 15, 9), 10);
        let s = settings(
            r#"{"interviews":[{"date":"2026-11-21","company":"meta"},{"date":"2027-01-20","company":"stripe"}],"new_per_day":1}"#,
        );
        let p = run_on(&c, &e, &s, at(11, 22, 8));
        assert!(p.prep.is_none());
        let first = new_today(&p);
        assert!(
            matches!(first.first().map(String::as_str), Some("p-one" | "p-two")),
            "new work is back on alpha/one: {first:?}"
        );
        assert!(p.notes.iter().all(|n| n.kind != "date_passed"));
        let n = p
            .notes
            .iter()
            .find(|n| n.kind == "resume")
            .expect("a resume note");
        assert_eq!(
            n.title,
            "Your Meta interview is done, so you're back on one"
        );
        assert!(!n.body.ends_with('.'), "{}", n.body);
        // Once you practice after it, the note has said its piece.
        let later = [e.clone(), pass("p-one", "b", at(11, 22, 19), 10)].concat();
        let p = run_on(&c, &later, &s, at(11, 23, 8));
        assert!(p.notes.iter().all(|n| n.kind != "resume"), "{:?}", p.notes);
        // A week on, it no longer shows.
        let p = run_on(&c, &e, &s, at(11, 29, 8));
        assert!(p.notes.iter().all(|n| n.kind != "resume"), "{:?}", p.notes);
        // No interview, no note.
        let p = run_on(&c, &e, &Settings::default(), at(11, 22, 8));
        assert!(p.notes.iter().all(|n| n.kind != "resume"));
    }

    #[test]
    fn resume_line_joins_the_how_did_it_go_note() {
        // Meta was the last interview, so its "how did it go?" note shows and carries the line.
        let c = queue_catalog();
        let e = pass("two-sum", "a", at(11, 15, 9), 10);
        let s =
            settings(r#"{"interviews":[{"date":"2026-11-21","company":"meta"}],"new_per_day":1}"#);
        let p = run_on(&c, &e, &s, at(11, 22, 8));
        assert!(p.notes.iter().all(|n| n.kind != "resume"), "{:?}", p.notes);
        let n = p
            .notes
            .iter()
            .find(|n| n.kind == "date_passed")
            .expect("a how did it go note");
        assert!(
            n.body
                .starts_with("You're back on one, so new problems go to it until it's solid. "),
            "{}",
            n.body
        );
        // Past a week, the note is just the question.
        let p = run_on(&c, &e, &s, at(11, 29, 8));
        let n = p.notes.iter().find(|n| n.kind == "date_passed").unwrap();
        assert!(!n.body.contains("back on"), "{}", n.body);
    }

    #[test]
    fn depth_needs_a_learning_technique() {
        let t = |m: &str, weight, mastery, learning| TopicState {
            module: m.into(),
            weight,
            mastery,
            mastered: false,
            learning,
        };
        // Heavy and weakest, but nothing in it reads Learning: it warms up instead.
        let topics = [
            t("a", 4, 0.3, false),
            t("b", 1, 0.0, true),
            t("c", 1, 0.0, true),
        ];
        let classes: Vec<TriageClass> = triage(&topics, 3).into_iter().map(|x| x.1).collect();
        assert_eq!(
            classes,
            [TriageClass::Warmup, TriageClass::Depth, TriageClass::Warmup]
        );
        // Not a single topic Learning: no depth at all.
        let solid = [t("a", 4, 0.3, false), t("b", 1, 0.6, false)];
        assert!(
            triage(&solid, 36)
                .iter()
                .all(|x| x.1 == TriageClass::Warmup)
        );
    }

    #[test]
    fn triage_fills_prep_days_while_work_is_left() {
        let c = triage_catalog();
        let p = triage_plan();
        let items = all_items(&p);
        let topic = |id: &str| c.problem(id).is_some_and(|q| q.module >= 3);
        let placed: HashMap<&str, &str> = items
            .iter()
            .filter(|(_, i)| i.kind == ItemKind::New)
            .filter_map(|(d, i)| Some((i.problem.as_deref()?, *d)))
            .collect();
        let unseen = |id: &str| !triage_events().iter().any(|e| e.problem == id);
        let new_minutes = items
            .iter()
            .find(|(_, i)| i.kind == ItemKind::New)
            .map(|(_, i)| i.minutes)
            .unwrap();
        for d in p.days.iter().filter(|d| d.date.as_str() < "2026-12-04") {
            // Company-topic problems not yet placed by the end of this day.
            let left = c
                .problems()
                .iter()
                .filter(|q| topic(&q.id) && unseen(&q.id))
                .any(|q| {
                    placed
                        .get(q.id.as_str())
                        .is_none_or(|pd| *pd > d.date.as_str())
                });
            let has_new = d
                .sessions
                .iter()
                .flat_map(|s| &s.items)
                .any(|i| i.kind == ItemKind::New);
            let room = d.minutes + new_minutes <= d.cap;
            assert!(
                !(left && room) || has_new,
                "{} has room and work left but no new problem",
                d.date
            );
        }
        // A depth topic is never covered before its first problem leaves Learning.
        for t in &p.prep.as_ref().unwrap().topics {
            if t.status != "depth" {
                continue;
            }
            let first = items
                .iter()
                .filter(|(_, i)| i.kind == ItemKind::New)
                .filter(|(_, i)| {
                    i.problem
                        .as_deref()
                        .and_then(|id| c.problem(id))
                        .is_some_and(|q| c.modules[q.module].id == t.module)
                })
                .map(|(d, _)| *d)
                .next();
            match (&t.ready_by, first) {
                (Some(r), Some(f)) => assert!(r.as_str() >= f, "{t:?}"),
                (Some(_), None) => panic!("covered with no practice: {t:?}"),
                _ => {}
            }
        }
    }

    #[test]
    fn prep_check_never_shares_a_day_with_its_technique() {
        // alpha/two at the gate with its unseen problems on Meta's list, and alpha/one
        // Learning, so alpha goes deep and a check on alpha/two can run in the window.
        let mut v = queue_json();
        let entries = v["playlists"][0]["entries"].as_array_mut().unwrap();
        for (id, i) in [("p-one", 0), ("p-two", 1), ("w-3", 7), ("p-three", 2)] {
            entries.push(serde_json::json!({
                "title": id,
                "url": format!("https://leetcode.com/problems/{id}"),
                "problem": i,
            }));
        }
        let c = Catalog::from_json(&v.to_string(), std::path::PathBuf::new()).unwrap();
        let e = two_at_gate();
        let now = at(10, 14, 8);
        let s = settings(
            r#"{"interviews":[{"date":"2026-10-30","company":"meta"}],"new_per_day":3,"daily_minutes":180}"#,
        );
        let p = run_on(&c, &e, &s, now);
        let items = all_items(&p);
        let cs: Vec<_> = items.iter().filter(|(_, i)| i.check).collect();
        assert!(!cs.is_empty(), "a check inside the window");
        for (date, _) in cs {
            assert!(
                !items.iter().any(|(d, i)| d == date
                    && !i.check
                    && i.kind == ItemKind::New
                    && i.technique.as_deref() == Some("Two")),
                "{date}: new work on the checked technique"
            );
        }
    }

    #[test]
    fn mastering_card_outside_prep() {
        let c = many_catalog();
        let e = gave_up("p-one", "a", at(11, 13, 19));
        let p = run_on(&c, &e, &settings(r#"{"new_per_day":1}"#), at(11, 14, 8));
        let m = p.mastering.expect("mastering outside prep");
        assert_eq!(
            (m.module.as_str(), m.module_title.as_str()),
            ("alpha", "Alpha")
        );
        assert_eq!(
            (m.technique.as_str(), m.technique_title.as_str()),
            ("one", "One")
        );
        assert_eq!((m.stage.as_str(), m.focus), ("learning", false));
        let problems: Vec<(&str, &str)> = m
            .problems
            .iter()
            .map(|x| (x.id.as_str(), x.state.as_str()))
            .collect();
        assert_eq!(problems, [("p-one", "learning"), ("p-two", "unseen")]);
        let next: Vec<(&str, &str)> = m
            .up_next
            .iter()
            .map(|u| (u.technique_title.as_str(), u.module_title.as_str()))
            .collect();
        assert_eq!(
            next,
            [("Two", "Alpha"), ("Three", "Beta"), ("G 1", "Gamma")]
        );
        assert!(m.mastered.is_empty());
        // A focus topic leads the queue and is marked, behind the technique already started.
        let p = run_on(
            &c,
            &e,
            &settings(r#"{"focus_topics":["beta"]}"#),
            at(11, 14, 8),
        );
        let m = p.mastering.unwrap();
        assert_eq!((m.technique.as_str(), m.focus), ("one", false));
        assert_eq!(
            (m.up_next[0].technique_title.as_str(), m.up_next[0].focus),
            ("Three", true)
        );
        let m = run_on(
            &c,
            &[],
            &settings(r#"{"focus_topics":["beta"]}"#),
            at(11, 14, 8),
        )
        .mastering
        .unwrap();
        assert_eq!((m.technique.as_str(), m.focus), ("three", true));
        assert!(p.forecast.is_empty());
    }

    #[test]
    fn mastering_none_in_prep_window() {
        let s = settings(r#"{"interviews":[{"date":"2026-11-21","company":"meta"}]}"#);
        let p = run(&[], &s, at(11, 16, 8));
        assert!(p.prep.is_some());
        assert!(p.mastering.is_none());
        let json = serde_json::to_value(&p).unwrap();
        assert!(json.get("mastering").is_none());
        assert_eq!(json["forecast"], serde_json::json!([]));
    }

    #[test]
    fn milestones_for_focus_modules() {
        let c = many_catalog();
        let s = settings(r#"{"focus_topics":["beta","gamma"],"new_per_day":1}"#);
        let p = run_on(&c, &[], &s, at(11, 14, 8));
        let m = p.mastering.clone().unwrap();
        // Beta's one technique is mastered the day its unseen check lands.
        let check_day = checks(&p)
            .into_iter()
            .find(|(_, i)| matches!(i.problem.as_deref(), Some("two-sum" | "b-1" | "b-2")))
            .map(|(d, _)| d.to_string())
            .expect("beta gets its check in the plan");
        let beta = m
            .milestones
            .iter()
            .find(|x| x.module_title == "Beta")
            .expect("beta is mastered inside the plan");
        assert_eq!((beta.date.as_str(), beta.focus), (check_day.as_str(), true));
        // Twelve techniques don't all reach Mastered in four weeks.
        assert!(
            m.milestones.iter().all(|x| x.module_title != "Gamma"),
            "{:?}",
            m.milestones
        );
    }

    /// `queue_json` with Stripe's list swapped for Google's, holding w-3.
    fn google_catalog() -> Catalog {
        let mut v = queue_json();
        v["playlists"][1]["id"] = serde_json::json!("03_google");
        v["playlists"][1]["title"] = serde_json::json!("Google");
        v["playlists"][1]["entries"] = serde_json::json!([{
            "title": "w-3",
            "url": "https://leetcode.com/problems/w-3",
            "problem": 7,
        }]);
        Catalog::from_json(&v.to_string(), std::path::PathBuf::new()).unwrap()
    }

    #[test]
    fn mastered_moment_lists_company() {
        let c = google_catalog();
        assert_eq!(c.problems()[7].id, "w-3");
        let mut e = two_at_gate();
        let mut check = pass("w-3", "chk", at(10, 13, 9), 5);
        check[0].data.insert("topic_shown".into(), "0".into());
        e.extend(check);
        let now = at(10, 14, 8);
        assert_eq!(mastery_of(&c, &e, now)[1].stage, Stage::Mastered);
        let s = settings(r#"{"target_companies":["meta","google"],"new_per_day":1}"#);
        let m = run_on(&c, &e, &s, now).mastering.unwrap();
        assert_eq!(m.mastered.len(), 1, "{:?}", m.mastered);
        let t = &m.mastered[0];
        assert_eq!(t.technique_title, "Two");
        assert_eq!(t.checked_with.as_deref(), Some("w-3"));
        assert_eq!(t.company.as_deref(), Some("google"));
        assert!(t.at.starts_with("2026-10-13"), "{}", t.at);
        // Without Google as a dream company, the moment names none.
        let m = run_on(&c, &e, &settings(r#"{"new_per_day":1}"#), now)
            .mastering
            .unwrap();
        assert_eq!(m.mastered[0].company, None);
    }

    #[test]
    fn mastered_moment_inside_prep() {
        let c = google_catalog();
        let mut e = two_at_gate();
        let mut check = pass("w-3", "chk", at(10, 13, 9), 5);
        check[0].data.insert("topic_shown".into(), "0".into());
        e.extend(check);
        let s = settings(
            r#"{"target_companies":["google"],"new_per_day":1,"interviews":[{"date":"2026-10-20","company":"meta"}]}"#,
        );
        let p = run_on(&c, &e, &s, at(10, 14, 8));
        assert!(p.prep.is_some() && p.mastering.is_none(), "{:?}", p.prep);
        assert_eq!(p.mastered.len(), 1, "{:?}", p.mastered);
        assert_eq!(p.mastered[0].checked_with.as_deref(), Some("w-3"));
        assert_eq!(p.mastered[0].company.as_deref(), Some("google"));
        let json = serde_json::to_value(&p).unwrap();
        assert_eq!(json["mastered"][0]["checked_with"], "w-3");
    }

    #[test]
    fn mastered_moment_out_of_unseen() {
        let c = queue_catalog();
        // Alpha/one has only p-one and p-two: at the gate with both seen, it is mastered.
        let e = reps(&["p-one", "p-two"], &[1, 2], 9);
        let now = at(10, 2, 20);
        assert_eq!(mastery_of(&c, &e, now)[0].stage, Stage::Mastered);
        let m = run_on(&c, &e, &settings(r#"{"new_per_day":1}"#), now)
            .mastering
            .unwrap();
        let t = m
            .mastered
            .iter()
            .find(|t| t.technique_title == "One")
            .expect("the moment shows");
        assert_eq!((t.checked_with.as_ref(), t.company.as_ref()), (None, None));
        assert!(t.at.starts_with("2026-10-02"), "{}", t.at);
        // A later day with practice elsewhere ends the moment.
        let mut later = e.clone();
        later.extend(pass("two-sum", "x", at(10, 3, 9), 10));
        let m = run_on(&c, &later, &settings(r#"{"new_per_day":1}"#), at(10, 4, 8))
            .mastering
            .unwrap();
        assert!(m.mastered.is_empty(), "{:?}", m.mastered);
    }

    #[test]
    fn company_slugs() {
        assert_eq!(company_slug("001_google"), "google");
        assert_eq!(company_slug("009_salesforce_slack"), "salesforce_slack");
        assert_eq!(company_slug("google"), "google");
    }
}
