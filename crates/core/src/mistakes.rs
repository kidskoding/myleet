//! How the learner's code tends to fail, from the tests that failed on Run and Submit:
//! edge cases by kind (empty input, one element, duplicates, ...), answers too slow for the
//! large input, loops that never finish, and crashes. Passes that the speed check found
//! growing faster than the problem expects count too. Everything comes from test names and
//! the error each test raised, so it needs no model, and history is re-tagged whenever
//! these rules change.
//!
//! A habit is counted once per problem: ten reruns that keep failing on empty input are
//! one slip, two different problems that miss it are a pattern.

use std::collections::{BTreeMap, HashMap, HashSet};

use jiff::{SignedDuration, Timestamp};
use serde::{Deserialize, Serialize};

use crate::progress::{Event, kind};

/// Data on a `tests_failed` event: `via` is `run` or `submit`, `tests` is space-separated
/// `name:how` pairs, where `how` is `wrong`, `slow` (a large input ran out of time),
/// `hang` (any other test ran out of time) or the exception class, with `:none` added when
/// the message blames a missing value (`TypeError:none`).
pub const TESTS: &str = "tests";
/// Data on a `passed` event when the speed check found the answer's time growing faster
/// than the problem expects: the growth it measured ("O(n²)"), or `1` when it fell between
/// the names. `EXPECTED` holds the problem's own ("O(n)") on every pass the check ran on.
pub const SLOW: &str = "slow";
pub const EXPECTED: &str = "expected";

/// A habit needs this many problems in the last four weeks to show.
pub const MIN_PROBLEMS: usize = 2;
const WEEK: SignedDuration = SignedDuration::from_hours(7 * 24);
const MONTH: SignedDuration = SignedDuration::from_hours(28 * 24);
/// Problems kept per habit for "where it happened".
const MAX_PROBLEMS: usize = 5;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, PartialOrd, Ord, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Habit {
    Empty,
    Single,
    Duplicates,
    Negatives,
    Zeros,
    NoAnswer,
    Slow,
    SlowPass,
    Hang,
    Index,
    Recursion,
    Missing,
}

impl Habit {
    pub const ALL: [Habit; 12] = [
        Habit::Empty,
        Habit::Single,
        Habit::Duplicates,
        Habit::Negatives,
        Habit::Zeros,
        Habit::NoAnswer,
        Habit::Slow,
        Habit::SlowPass,
        Habit::Hang,
        Habit::Index,
        Habit::Recursion,
        Habit::Missing,
    ];

    pub fn as_str(self) -> &'static str {
        match self {
            Habit::Empty => "empty",
            Habit::Single => "single",
            Habit::Duplicates => "duplicates",
            Habit::Negatives => "negatives",
            Habit::Zeros => "zeros",
            Habit::NoAnswer => "no_answer",
            Habit::Slow => "slow",
            Habit::SlowPass => "slow_pass",
            Habit::Hang => "hang",
            Habit::Index => "index",
            Habit::Recursion => "recursion",
            Habit::Missing => "missing",
        }
    }

    pub fn parse(s: &str) -> Option<Habit> {
        Habit::ALL.into_iter().find(|h| h.as_str() == s)
    }

    /// A short name for a chip or a heading: "Empty input".
    pub fn label(self) -> &'static str {
        match self {
            Habit::Empty => "Empty input",
            Habit::Single => "One-element input",
            Habit::Duplicates => "Duplicates",
            Habit::Negatives => "Negative numbers",
            Habit::Zeros => "Zeros",
            Habit::NoAnswer => "No valid answer",
            Habit::Slow => "Too slow for large input",
            Habit::SlowPass => "Slower than expected",
            Habit::Hang => "Loops that never end",
            Habit::Index => "Index out of range",
            Habit::Recursion => "Recursion too deep",
            Habit::Missing => "Missing values",
        }
    }

    /// A habit a test's name can show, so a problem can be picked to practise it.
    pub fn checkable(self) -> bool {
        matches!(
            self,
            Habit::Empty
                | Habit::Single
                | Habit::Duplicates
                | Habit::Negatives
                | Habit::Zeros
                | Habit::NoAnswer
                | Habit::Slow
        )
    }

    /// Chip text for a problem picked to practise this habit.
    pub fn chip(self) -> &'static str {
        match self {
            Habit::Empty => "Has an empty input test",
            Habit::Single => "Has a one-element test",
            Habit::Duplicates => "Has a duplicates test",
            Habit::Negatives => "Has a negative numbers test",
            Habit::Zeros => "Has a zeros test",
            Habit::NoAnswer => "Has a no-answer test",
            Habit::Slow => "Has a large input test",
            Habit::SlowPass | Habit::Hang | Habit::Index | Habit::Recursion | Habit::Missing => "",
        }
    }

    /// The case a test checks, mid-sentence: "an empty input".
    pub fn case(self) -> &'static str {
        match self {
            Habit::Empty => "an empty input",
            Habit::Single => "a one-element input",
            Habit::Duplicates => "duplicate values",
            Habit::Negatives => "negative numbers",
            Habit::Zeros => "zeros",
            Habit::NoAnswer => "an input with no valid answer",
            Habit::Slow => "a large input",
            Habit::SlowPass => "growing inputs",
            Habit::Hang => "a loop that has to stop",
            Habit::Index => "the ends of a list",
            Habit::Recursion => "deep recursion",
            Habit::Missing => "a missing value",
        }
    }

    /// What went wrong in `n` problems, with `**bold**` around the count: "You missed the
    /// empty input case in **3 problems**".
    pub fn sentence(self, n: usize) -> String {
        let p = if n == 1 {
            "**1 problem**".to_string()
        } else {
            format!("**{n} problems**")
        };
        match self {
            Habit::Empty => format!("You missed the empty input case in {p}"),
            Habit::Single => format!("You missed the one-element case in {p}"),
            Habit::Duplicates => format!("Duplicate values broke your answer in {p}"),
            Habit::Negatives => format!("Negative numbers broke your answer in {p}"),
            Habit::Zeros => format!("Zeros broke your answer in {p}"),
            Habit::NoAnswer => format!("You missed the case with no valid answer in {p}"),
            Habit::Slow => format!("Your answer was too slow for the large input in {p}"),
            Habit::SlowPass => {
                format!("Your answer passed but was slower than expected on big inputs in {p}")
            }
            Habit::Hang => format!("A loop never finished in {p}"),
            Habit::Index => format!("You read past the end of a list in {p}"),
            Habit::Recursion => format!("Your recursion went too deep in {p}"),
            Habit::Missing => format!("A missing value (None) crashed your code in {p}"),
        }
    }

    /// What to check next time, as one plain instruction.
    pub fn tip(self) -> &'static str {
        match self {
            Habit::Empty => "Before you code, ask what your function returns for an empty input",
            Habit::Single => "Trace your loop by hand with one element before you run it",
            Habit::Duplicates => {
                "Try an input where the same value appears twice and check your comparisons"
            }
            Habit::Negatives => {
                "Check whether a running sum or product can drop below zero and what that does"
            }
            Habit::Zeros => "Check what a zero does to your product, division or count",
            Habit::NoAnswer => {
                "Decide what you return when nothing works before you write the loop"
            }
            Habit::Slow => {
                "Say the time complexity out loud and compare it with the input size limits"
            }
            Habit::SlowPass => {
                "Before you code, say the time you're aiming for and check each nested loop against it"
            }
            Habit::Hang => "Name what makes each while loop's condition false before you run it",
            Habit::Index => "Check the first and last index your loop touches",
            Habit::Recursion => {
                "Check your base case, and switch to a loop or an explicit stack for deep inputs"
            }
            Habit::Missing => "Handle a None node or an empty result before you read from it",
        }
    }
}

/// Name words for each edge case, matched against whole `_`-separated words (a two-word
/// entry matches two words in a row).
const NAME_WORDS: [(Habit, &[&str]); 6] = [
    (
        Habit::Empty,
        &["empty", "blank", "nothing", "no_input", "no_elements"],
    ),
    (
        Habit::Single,
        &[
            "single",
            "lone",
            "one_element",
            "one_node",
            "one_char",
            "one_item",
            "one_letter",
            "one_number",
            "one_digit",
            "length_one",
            "size_one",
        ],
    ),
    (
        Habit::Duplicates,
        &[
            "duplicate",
            "duplicates",
            "duplicated",
            "dupes",
            "repeat",
            "repeats",
            "repeated",
            "all_same",
            "all_equal",
        ],
    ),
    (Habit::Negatives, &["negative", "negatives"]),
    (Habit::Zeros, &["zero", "zeros", "zeroes"]),
    (
        Habit::NoAnswer,
        &[
            "impossible",
            "unreachable",
            "unsolvable",
            "no_solution",
            "no_path",
            "no_answer",
            "no_match",
            "not_found",
            "not_possible",
            "none_fit",
            "cannot",
        ],
    ),
];

/// Leading words of a test name that only name the function under test, which often
/// share words with the problem id ("test_contains_duplicate_empty" in contains-duplicate),
/// so "duplicate" there names the problem, not the case. Each id word is dropped once.
fn case_words<'a>(test: &'a str, problem: &str) -> Vec<&'a str> {
    let name = test.strip_prefix("test_").unwrap_or(test);
    let mut parts: Vec<&str> = name.split('_').filter(|w| !w.is_empty()).collect();
    let stem = |w: &str| w.trim_end_matches('s').to_string();
    let mut ids: Vec<String> = problem.split('-').map(stem).collect();
    let mut skip = 0;
    while let Some(w) = parts.get(skip) {
        let Some(i) = ids.iter().position(|id| *id == stem(w)) else {
            break;
        };
        ids.swap_remove(i);
        skip += 1;
    }
    parts.drain(..skip);
    parts
}

/// The edge case a test's name says it checks, if any, for a test of `problem`.
pub fn named_case(test: &str, problem: &str) -> Option<Habit> {
    let parts = case_words(test, problem);
    let has = |w: &str| match w.split_once('_') {
        Some((a, b)) => parts.windows(2).any(|p| p[0] == a && p[1] == b),
        None => parts.contains(&w),
    };
    NAME_WORDS
        .iter()
        .find(|(_, ws)| ws.iter().any(|w| has(w)))
        .map(|(h, _)| *h)
}

/// True for a test that only an efficient answer finishes in time.
pub fn is_large(test: &str) -> bool {
    test.starts_with("test_large_")
}

/// The habit one failing test shows, from its name and how it failed. Timeouts say the
/// most; then the case the name checks; then the error. A plain wrong answer on a test
/// that names no case says nothing about a habit.
pub fn habit_of(test: &str, how: &str, problem: &str) -> Option<Habit> {
    let (class, note) = how.split_once(':').unwrap_or((how, ""));
    match class {
        "slow" => return Some(Habit::Slow),
        "hang" if is_large(test) => return Some(Habit::Slow),
        "hang" => return Some(Habit::Hang),
        _ => {}
    }
    if let Some(h) = named_case(test, problem) {
        return Some(h);
    }
    match class {
        "IndexError" => Some(Habit::Index),
        "RecursionError" => Some(Habit::Recursion),
        _ if note == "none" => Some(Habit::Missing),
        _ => None,
    }
}

/// The habits `problem`'s tests check, from their names, in `Habit` order.
pub fn checks<'a>(problem: &str, tests: impl IntoIterator<Item = &'a str>) -> Vec<Habit> {
    let mut out: Vec<Habit> = tests
        .into_iter()
        .filter_map(|t| {
            if is_large(t) {
                Some(Habit::Slow)
            } else {
                named_case(t, problem)
            }
        })
        .collect();
    out.sort();
    out.dedup();
    out
}

/// `(test, how)` pairs from a `tests_failed` event.
pub fn failed_tests(e: &Event) -> Vec<(&str, &str)> {
    e.data.get(TESTS).map_or_else(Vec::new, |s| {
        s.split_whitespace()
            .filter_map(|pair| pair.split_once(':'))
            .collect()
    })
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct HabitStat {
    pub habit: Habit,
    pub label: String,
    /// Problems that showed it in the last 7 days.
    pub week: usize,
    /// Problems that showed it in the last 28 days.
    pub month: usize,
    /// Of `month`, the problems later passed in that same attempt.
    pub fixed: usize,
    /// Problem ids, most recent first.
    pub problems: Vec<String>,
    /// "You missed the empty input case in **3 problems** this week".
    pub text: String,
    pub tip: String,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct Profile {
    /// Habits seen in at least `MIN_PROBLEMS` problems in four weeks, the most pressing first.
    pub habits: Vec<HabitStat>,
    /// Problems with a recorded test failure or slow pass in four weeks: zero means nothing to
    /// say yet.
    pub problems: usize,
}

impl HabitStat {
    /// Why a problem that tests this case is worth doing now, mid-sentence: "it tests an
    /// empty input, a case you missed in 3 problems this week".
    pub fn because(&self) -> String {
        let (n, when) = if self.week > 0 {
            (self.week, "this week")
        } else {
            (self.month, "in the last four weeks")
        };
        let problems = if n == 1 {
            "1 problem".to_string()
        } else {
            format!("{n} problems")
        };
        match self.habit {
            Habit::Slow => format!(
                "it has a large input test, and your answer was too slow for one in {problems} {when}"
            ),
            h => format!(
                "it tests {}, a case you missed in {problems} {when}",
                h.case()
            ),
        }
    }
}

impl Profile {
    /// The habit new problems lean toward: the most pressing one a test name can show.
    pub fn steer(&self) -> Option<&HabitStat> {
        self.habits.iter().find(|h| h.habit.checkable())
    }

    pub fn get(&self, h: Habit) -> Option<&HabitStat> {
        self.habits.iter().find(|s| s.habit == h)
    }

    pub fn top(&self) -> Option<&HabitStat> {
        self.habits.first()
    }
}

struct Seen {
    last: Timestamp,
    week: bool,
    fixed: bool,
}

/// The learner's mistake profile at `now`, from `tests_failed` events in the last 28 days.
pub fn profile(events: &[Event], now: Timestamp) -> Profile {
    let since = now - MONTH;
    let week_start = now - WEEK;
    let passed: HashSet<&str> = events
        .iter()
        .filter(|e| e.kind == kind::PASSED)
        .map(|e| e.attempt.as_str())
        .collect();
    let mut by: BTreeMap<Habit, HashMap<&str, Seen>> = BTreeMap::new();
    let mut problems: HashSet<&str> = HashSet::new();
    for e in events
        .iter()
        .filter(|e| e.kind == kind::TESTS_FAILED && e.time >= since && e.time <= now)
    {
        problems.insert(e.problem.as_str());
        let fixed = passed.contains(e.attempt.as_str());
        for (test, how) in failed_tests(e) {
            let Some(h) = habit_of(test, how, &e.problem) else {
                continue;
            };
            let s = by
                .entry(h)
                .or_default()
                .entry(e.problem.as_str())
                .or_insert(Seen {
                    last: e.time,
                    week: false,
                    fixed: true,
                });
            s.last = s.last.max(e.time);
            s.week |= e.time >= week_start;
            s.fixed &= fixed;
        }
    }
    // A slow pass is fixed once a later pass of the same problem clears the speed check. Only a
    // checked pass carries `EXPECTED`: exams, imports and other languages skip the check.
    let mut clean_after: HashMap<&str, Timestamp> = HashMap::new();
    for e in events.iter().filter(|e| {
        e.kind == kind::PASSED
            && e.data.contains_key(EXPECTED)
            && !e.data.contains_key(SLOW)
            && e.time <= now
    }) {
        let t = clean_after.entry(e.problem.as_str()).or_insert(e.time);
        *t = (*t).max(e.time);
    }
    for e in events.iter().filter(|e| {
        e.kind == kind::PASSED && e.data.contains_key(SLOW) && e.time >= since && e.time <= now
    }) {
        problems.insert(e.problem.as_str());
        let fixed = clean_after
            .get(e.problem.as_str())
            .is_some_and(|t| *t > e.time);
        let s = by
            .entry(Habit::SlowPass)
            .or_default()
            .entry(e.problem.as_str())
            .or_insert(Seen {
                last: e.time,
                week: false,
                fixed: true,
            });
        s.last = s.last.max(e.time);
        s.week |= e.time >= week_start;
        s.fixed &= fixed;
    }
    let mut habits: Vec<HabitStat> = by
        .into_iter()
        .filter(|(_, ps)| ps.len() >= MIN_PROBLEMS)
        .map(|(h, ps)| {
            let mut list: Vec<(&str, &Seen)> = ps.iter().map(|(p, s)| (*p, s)).collect();
            list.sort_by(|a, b| b.1.last.cmp(&a.1.last).then(a.0.cmp(b.0)));
            let week = list.iter().filter(|(_, s)| s.week).count();
            let month = list.len();
            let text = if week > 0 {
                format!("{} this week", h.sentence(week))
            } else {
                format!("{} in the last four weeks", h.sentence(month))
            };
            HabitStat {
                habit: h,
                label: h.label().into(),
                week,
                month,
                fixed: list.iter().filter(|(_, s)| s.fixed).count(),
                problems: list
                    .iter()
                    .take(MAX_PROBLEMS)
                    .map(|(p, _)| p.to_string())
                    .collect(),
                text,
                tip: h.tip().into(),
            }
        })
        .collect();
    habits.sort_by(|a, b| {
        b.week
            .cmp(&a.week)
            .then(b.month.cmp(&a.month))
            .then(a.habit.cmp(&b.habit))
    });
    Profile {
        habits,
        problems: problems.len(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::progress::mode;

    fn t(day: i64) -> Timestamp {
        "2026-12-16T12:00:00Z".parse::<Timestamp>().unwrap() - SignedDuration::from_hours(24 * day)
    }

    fn failed(problem: &str, attempt: &str, day: i64, tests: &str) -> Event {
        Event {
            time: t(day),
            kind: kind::TESTS_FAILED.into(),
            problem: problem.into(),
            attempt: attempt.into(),
            mode: mode::PRACTICE.into(),
            data: [
                ("via".to_string(), "run".to_string()),
                (TESTS.to_string(), tests.to_string()),
            ]
            .into_iter()
            .collect(),
        }
    }

    fn pass(problem: &str, attempt: &str, day: i64) -> Event {
        Event {
            time: t(day),
            kind: kind::PASSED.into(),
            problem: problem.into(),
            attempt: attempt.into(),
            mode: mode::PRACTICE.into(),
            data: BTreeMap::new(),
        }
    }

    #[test]
    fn names_say_the_case() {
        assert_eq!(named_case("test_max_profit_empty", "p"), Some(Habit::Empty));
        assert_eq!(
            named_case("test_subsets_single_element", "p"),
            Some(Habit::Single)
        );
        assert_eq!(
            named_case("test_sort_one_element_list", "p"),
            Some(Habit::Single)
        );
        assert_eq!(
            named_case("test_max_subarray_all_negative", "p"),
            Some(Habit::Negatives)
        );
        assert_eq!(
            named_case("test_network_delay_time_unreachable", "p"),
            Some(Habit::NoAnswer)
        );
        assert_eq!(
            named_case("test_schedule_course_none_fit", "p"),
            Some(Habit::NoAnswer)
        );
        assert_eq!(
            named_case("test_count_all_equal", "p"),
            Some(Habit::Duplicates)
        );
        assert_eq!(named_case("test_my_sqrt_zero", "p"), Some(Habit::Zeros));
        // Whole words only: "one" alone and "examples" say nothing.
        assert_eq!(named_case("test_min_cost_example_one", "p"), None);
        assert_eq!(named_case("test_singleton_pattern", "p"), None);
        assert_eq!(named_case("test_two_sum_normal", "p"), None);
    }

    #[test]
    fn how_it_failed_decides_first() {
        assert_eq!(
            habit_of("test_large_all_ones", "slow", "p"),
            Some(Habit::Slow)
        );
        assert_eq!(
            habit_of("test_large_all_ones", "hang", "p"),
            Some(Habit::Slow)
        );
        assert_eq!(habit_of("test_normal", "hang", "p"), Some(Habit::Hang));
        assert_eq!(
            habit_of("test_trap_empty", "IndexError", "p"),
            Some(Habit::Empty)
        );
        assert_eq!(
            habit_of("test_trap_normal", "IndexError", "p"),
            Some(Habit::Index)
        );
        assert_eq!(
            habit_of("test_depth", "RecursionError", "p"),
            Some(Habit::Recursion)
        );
        assert_eq!(
            habit_of("test_tree", "AttributeError:none", "p"),
            Some(Habit::Missing)
        );
        assert_eq!(habit_of("test_two_sum_normal", "wrong", "p"), None);
        assert_eq!(habit_of("test_large_wide", "wrong", "p"), None);
    }

    #[test]
    fn counts_problems_not_reruns() {
        let ev = vec![
            failed("trap", "a1", 1, "test_trap_empty:IndexError"),
            failed("trap", "a1", 1, "test_trap_empty:wrong"),
            failed("trap", "a2", 2, "test_trap_empty:wrong"),
            failed(
                "two-sum",
                "b1",
                3,
                "test_two_sum_empty:wrong test_two_sum_normal:wrong",
            ),
            pass("two-sum", "b1", 3),
            failed("rotate", "c1", 20, "test_rotate_empty:wrong"),
            failed("climb", "d1", 1, "test_climb_zero:wrong"),
        ];
        let p = profile(&ev, t(0));
        assert_eq!(p.problems, 4);
        let empty = p.get(Habit::Empty).expect("empty shows");
        assert_eq!((empty.week, empty.month, empty.fixed), (2, 3, 1));
        assert_eq!(empty.problems, ["trap", "two-sum", "rotate"]);
        assert_eq!(
            empty.text,
            "You missed the empty input case in **2 problems** this week"
        );
        // One problem is a slip, not a habit.
        assert!(p.get(Habit::Zeros).is_none());
    }

    #[test]
    fn old_and_quiet_weeks() {
        let ev = vec![
            failed("a", "1", 10, "test_large_x:slow"),
            failed("b", "2", 12, "test_large_y:hang"),
            failed("c", "3", 40, "test_large_z:slow"),
        ];
        let p = profile(&ev, t(0));
        let slow = p.top().expect("slow shows");
        assert_eq!((slow.habit, slow.week, slow.month), (Habit::Slow, 0, 2));
        assert_eq!(
            slow.text,
            "Your answer was too slow for the large input in **2 problems** in the last four weeks"
        );
    }

    #[test]
    fn this_week_ranks_first() {
        let ev = vec![
            failed("a", "1", 15, "test_a_empty:wrong"),
            failed("b", "2", 16, "test_b_empty:wrong"),
            failed("c", "3", 17, "test_c_empty:wrong"),
            failed("d", "4", 1, "test_d_negative:wrong"),
            failed("e", "5", 2, "test_e_negatives:wrong"),
        ];
        let p = profile(&ev, t(0));
        let order: Vec<Habit> = p.habits.iter().map(|h| h.habit).collect();
        assert_eq!(order, [Habit::Negatives, Habit::Empty]);
    }

    #[test]
    fn checks_come_from_test_names() {
        assert_eq!(
            checks(
                "p",
                [
                    "test_example",
                    "test_large_n",
                    "test_empty_list",
                    "test_all_negative",
                    "test_empty_string"
                ]
            ),
            [Habit::Empty, Habit::Negatives, Habit::Slow]
        );
    }

    #[test]
    fn the_function_name_is_not_a_case() {
        let p = "contains-duplicate";
        assert_eq!(named_case("test_contains_duplicate_true", p), None);
        assert_eq!(
            named_case("test_contains_duplicate_empty", p),
            Some(Habit::Empty)
        );
        assert_eq!(
            named_case("test_contains_duplicates_all_same", p),
            Some(Habit::Duplicates)
        );
        let p = "single-number";
        assert_eq!(named_case("test_single_number_basic", p), None);
        assert_eq!(
            named_case("test_single_number_single_element", p),
            Some(Habit::Single)
        );
        assert_eq!(habit_of("test_single_number_basic", "wrong", p), None);
        assert_eq!(checks("move-zeroes", ["test_move_zeroes_basic"]), []);
    }

    #[test]
    fn because_counts_this_week_first() {
        let stat = |habit, week, month| HabitStat {
            habit,
            label: String::new(),
            week,
            month,
            fixed: 0,
            problems: vec![],
            text: String::new(),
            tip: String::new(),
        };
        assert_eq!(
            stat(Habit::Empty, 1, 3).because(),
            "it tests an empty input, a case you missed in 1 problem this week"
        );
        assert_eq!(
            stat(Habit::Slow, 0, 2).because(),
            "it has a large input test, and your answer was too slow for one in 2 problems in the last four weeks"
        );
    }

    fn checked_pass(problem: &str, attempt: &str, day: i64) -> Event {
        let mut e = pass(problem, attempt, day);
        e.data.insert(EXPECTED.into(), "O(n)".into());
        e
    }

    fn slow_pass(problem: &str, attempt: &str, day: i64) -> Event {
        let mut e = checked_pass(problem, attempt, day);
        e.data.insert(SLOW.into(), "O(n²)".into());
        e
    }

    #[test]
    fn slow_passes_are_a_habit() {
        let now = t(0);
        let events = [
            slow_pass("two-sum", "a1", 3),
            slow_pass("contains-duplicate", "a2", 2),
            checked_pass("contains-duplicate", "a3", 1),
            pass("two-sum", "a4", 1),
            pass("valid-anagram", "a5", 1),
        ];
        let p = profile(&events, now);
        let h = p.get(Habit::SlowPass).expect("slow pass habit");
        assert_eq!((h.week, h.month, h.fixed), (2, 2, 1));
        assert_eq!(h.problems, ["contains-duplicate", "two-sum"]);
        assert_eq!(
            h.text,
            "Your answer passed but was slower than expected on big inputs in **2 problems** this week"
        );
        assert_eq!(p.problems, 2);
        assert!(!Habit::SlowPass.checkable());
        assert_eq!(profile(&events[..1], now).get(Habit::SlowPass), None);
    }
}
