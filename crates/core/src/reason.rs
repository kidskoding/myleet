//! The "Why this one" line, built only from the learner's own data. Every fact is
//! optional and a clause whose data is missing is left out, so a new learner gets one
//! short sentence and someone with history gets two connected ones.

use crate::skills::{Cause, Level, Mark};

#[derive(Debug, Default, Clone)]
pub struct Facts {
    /// The technique, mid-sentence ("sliding window").
    pub tech: String,
    /// What the technique means in plain words, said on its first problem; empty when the name explains itself.
    pub gloss: String,
    /// The last attempt on this problem: how it went and how many days ago.
    pub last: Option<(Mark, Option<Cause>, i64)>,
    /// Days until the next review after a clean pass now; `None` on the top rung.
    pub clean_days: Option<i64>,
    /// Already on the review ladder, so a clean pass moves it rather than starting it.
    pub on_ladder: bool,
    pub level: Option<Level>,
    /// The learner's weakest practised technique.
    pub weakest: bool,
    pub warmup: bool,
    /// Nothing attempted in this technique yet.
    pub first_in_tech: bool,
    /// A pinned company and how many of its problems sit in this technique.
    pub company: Option<(String, usize)>,
    /// Every target company whose set has this technique, most problems first.
    pub sets: Vec<String>,
    /// The focus topic this problem belongs to, mid-sentence ("graphs").
    pub focus: Option<String>,
    /// Days until the next interview.
    pub days_left: Option<i64>,
    /// Difficulty word and the learner's median minutes for it.
    pub pace: Option<(String, u32)>,
    /// The repeated mistake this problem's tests check, as a clause from `HabitStat::because`.
    pub habit: Option<String>,
}

fn ago(n: i64) -> String {
    match n {
        ..=0 => "earlier today".into(),
        1 => "yesterday".into(),
        n => format!("{n} days ago"),
    }
}

fn days(n: i64) -> String {
    if n == 1 {
        "1 day".into()
    } else {
        format!("{n} days")
    }
}

pub(crate) fn cap(s: &str) -> String {
    let mut cs = s.chars();
    cs.next()
        .map_or(String::new(), |c| c.to_uppercase().chain(cs).collect())
}

/// What the next level means to the learner, as a clause about `tech`.
fn outcome(l: Level, tech: &str) -> Option<String> {
    match l {
        Level::Shaky => Some(format!("you'll stop needing hints on {tech}")),
        Level::Building => Some(format!("{tech} will start to feel solid")),
        Level::Solid => Some(format!(
            "you'll handle {tech} under interview time pressure"
        )),
        Level::New | Level::Strong => None,
    }
}

/// What happened last time, as a clause: "you missed an edge case here yesterday".
fn last_clause(mark: Mark, cause: Option<Cause>, n: i64) -> String {
    let when = ago(n);
    match (mark, cause) {
        (Mark::Clean, _) => format!("you solved it cleanly {when}"),
        (Mark::Hint, _) => format!("you needed a hint on this one {when}"),
        (Mark::Over, _) => format!("you solved it {when}, just a little past the time target"),
        (Mark::Missed, Some(Cause::EdgeCases)) => {
            format!("you got close {when} but missed an edge case")
        }
        (Mark::Missed, Some(Cause::WrongApproach)) => {
            format!("you tried an approach that didn't fit this one {when}")
        }
        (Mark::Missed, Some(Cause::TooSlow)) => {
            format!("you ran out of time on this one {when}")
        }
        (Mark::Missed, _) => format!("you got stuck on this one {when}"),
    }
}

/// What a clean pass now does for the problem, in mastery terms rather than review intervals.
fn mastery_after(days_to_next: i64) -> &'static str {
    match days_to_next {
        i64::MIN..=1 => "brings it back tomorrow, which helps it stick",
        2..=3 => "starts to lock it in",
        4..=7 => "puts it one step from mastered",
        8..=14 => "means you've mastered it",
        _ => "keeps it mastered for the long run",
    }
}

/// A first sentence on why this problem, then one on the company, the interview and pace.
pub fn build(f: &Facts) -> String {
    let first = if let Some((mark, cause, n)) = f.last {
        let mut s = last_clause(mark, cause, n);
        if let Some(d) = f.clean_days {
            let again = if mark == Mark::Clean { "another" } else { "a" };
            let what = mastery_after(d);
            s += &format!(", so {again} clean pass now {what}");
        }
        s
    } else if f.warmup && !f.first_in_tech {
        // A first read: two shaky attempts are not yet a weak spot.
        format!(
            "it's the easiest {} problem you haven't tried, so it's a gentle way back in",
            f.tech
        )
    } else if let (true, Some(l)) = (f.weakest, f.level)
        && let Some(next) = outcome(l, &f.tech)
        && l <= Level::Building
    {
        format!(
            "{} needs the most work of anything you've practiced, so it's next. Solve this one cleanly and {next}",
            f.tech
        )
    } else if f.first_in_tech {
        let gentle = if f.warmup {
            ", and it's the easiest one, so it's a gentle start"
        } else {
            ""
        };
        format!("this is your first {} problem{gentle}", f.tech)
    } else if let Some(l) = f.level.filter(|l| *l != Level::New) {
        let how = match l {
            Level::Shaky => "still feels shaky",
            Level::Building => "is coming along",
            Level::Solid => "is in good shape",
            _ => "is strong",
        };
        format!(
            "your {} {how}, and this is the next problem to build on it",
            f.tech
        )
    } else {
        format!("this is the next {} problem on your path", f.tech)
    };

    let mut more: Vec<String> = Vec::new();
    if f.first_in_tech && f.last.is_none() && !f.gloss.is_empty() {
        more.push(format!("{} means {}", f.tech, f.gloss));
    }
    more.extend(f.habit.iter().cloned());
    let shows_up = |co: &str, n: usize| {
        let n = if n == 1 {
            "one".to_string()
        } else {
            n.to_string()
        };
        format!("{} shows up in {n} of {co}'s problems", f.tech)
    };
    let in_sets = |co: &str, n: usize| {
        if f.sets.len() > 1 {
            format!("{} shows up in your {} sets", f.tech, names(&f.sets))
        } else {
            shows_up(co, n)
        }
    };
    match (&f.company, f.days_left.filter(|d| *d > 0)) {
        (Some((co, n)), Some(d)) => more.push(format!(
            "your interview is {} away and {}",
            days(d),
            in_sets(co, *n)
        )),
        (Some((co, n)), None) => more.push(in_sets(co, *n)),
        (None, Some(d)) if d <= NEAR_DAYS => {
            more.push(format!("your interview is {} away", days(d)))
        }
        _ => {}
    }
    if let Some(t) = &f.focus {
        more.push(format!("you asked to focus on {t}, so it gets extra time"));
    }
    if let Some((diff, m)) = &f.pace {
        let time = match m {
            ..=1 => "a minute".to_string(),
            m => format!("{m} minutes"),
        };
        more.push(format!("{diff} problems usually take you about {time}"));
    }

    // UI text never ends on a period; the ones between sentences stay.
    let mut out = cap(&first);
    for m in &more {
        out += ". ";
        out += &cap(m);
    }
    out
}

/// "Stripe", "Stripe and Ramp", "Stripe, Ramp, and Meta", "Stripe, Ramp, and 2 more".
fn names(list: &[String]) -> String {
    match list {
        [a, b, rest @ ..] if rest.len() > 1 => format!("{a}, {b}, and {} more", rest.len()),
        _ => and_list(list),
    }
}

/// "a", "a and b", "a, b, and c": the serial comma only from three items on.
pub fn and_list(xs: &[String]) -> String {
    match xs {
        [] => String::new(),
        [a] => a.clone(),
        [a, b] => format!("{a} and {b}"),
        [rest @ .., last] => format!("{}, and {last}", rest.join(", ")),
    }
}

/// The clause for a problem the learner solved on LeetCode before ever opening it here.
pub fn leetcode_clause(days_ago: i64) -> String {
    let when = match days_ago {
        ..=0 => "today".to_string(),
        1 => "yesterday".to_string(),
        2..=13 => format!("{days_ago} days ago"),
        14..=59 => format!("{} weeks ago", days_ago / 7),
        _ => format!("{} months ago", days_ago / 30),
    };
    format!("you solved this on LeetCode {when}, so let's see if it stuck")
}

/// Why a check problem is here, without naming its technique or module.
pub fn check(retry: bool) -> String {
    let lead = if retry {
        "Here's another cold try at a technique you've practiced a lot"
    } else {
        "You've practiced this technique enough to try a problem cold"
    };
    format!(
        "{lead}. It won't say which technique it uses, so spotting that is part of the practice"
    )
}

/// Why a dream company's bank problem is here: practice that never moves a technique's stage.
pub fn bank(company: &str) -> String {
    format!(
        "This one comes from your {company} practice set. It's extra practice and doesn't count toward mastering a topic"
    )
}

/// An interview this close is worth naming even without a company.
const NEAR_DAYS: i64 = 14;

#[cfg(test)]
mod tests {
    use super::*;

    fn base() -> Facts {
        Facts {
            tech: "hashing".into(),
            ..Facts::default()
        }
    }

    #[test]
    fn check_reason_hides_topic() {
        let (first, retry) = (check(false), check(true));
        assert!(!first.is_empty() && !retry.is_empty() && first != retry);
        for s in [first, retry] {
            assert!(!s.ends_with('.'), "{s}");
            let lower = s.to_lowercase();
            for word in [
                "hash", "window", "pointer", "stack", "tree", "graph", "search", "heap",
            ] {
                assert!(!lower.contains(word), "{s}");
            }
        }
    }

    #[test]
    fn lists_take_the_serial_comma_from_three_items() {
        let s = |xs: &[&str]| xs.iter().map(|x| x.to_string()).collect::<Vec<_>>();
        assert_eq!(and_list(&s(&["a", "b"])), "a and b");
        assert_eq!(and_list(&s(&["a", "b", "c"])), "a, b, and c");
        assert_eq!(names(&s(&["a", "b", "c", "d"])), "a, b, and 2 more");
    }

    #[test]
    fn leetcode_clause_reads_in_weeks() {
        assert_eq!(
            leetcode_clause(21),
            "you solved this on LeetCode 3 weeks ago, so let's see if it stuck"
        );
        assert!(leetcode_clause(1).contains("yesterday"));
    }

    #[test]
    fn no_history_is_short_and_about_you() {
        let f = Facts {
            first_in_tech: true,
            ..base()
        };
        assert_eq!(build(&f), "This is your first hashing problem");
        let f = Facts {
            company: Some(("Meta".into(), 1)),
            ..f
        };
        assert_eq!(
            build(&f),
            "This is your first hashing problem. Hashing shows up in one of Meta's problems"
        );
    }

    #[test]
    fn a_first_problem_says_what_an_unfamiliar_name_means() {
        let f = Facts {
            tech: "search on answer".into(),
            gloss: "binary searching over the possible answers".into(),
            first_in_tech: true,
            ..base()
        };
        assert_eq!(
            build(&f),
            "This is your first search on answer problem. Search on answer means binary searching over the possible answers"
        );
    }

    #[test]
    fn a_hint_names_what_a_clean_pass_does() {
        let f = Facts {
            last: Some((Mark::Hint, None, 6)),
            clean_days: Some(14),
            on_ladder: true,
            ..base()
        };
        assert_eq!(
            build(&f),
            "You needed a hint on this one 6 days ago, so a clean pass now means you've mastered it"
        );
    }

    #[test]
    fn a_near_miss_names_the_cause() {
        let f = Facts {
            last: Some((Mark::Missed, Some(Cause::EdgeCases), 1)),
            clean_days: Some(1),
            ..base()
        };
        assert_eq!(
            build(&f),
            "You got close yesterday but missed an edge case, so a clean pass now brings it back tomorrow, which helps it stick"
        );
    }

    #[test]
    fn a_weak_technique_names_the_next_level() {
        let f = Facts {
            tech: "sliding window".into(),
            level: Some(Level::Shaky),
            weakest: true,
            ..base()
        };
        assert_eq!(
            build(&f),
            "Sliding window needs the most work of anything you've practiced, so it's next. Solve this one cleanly and you'll stop needing hints on sliding window"
        );
    }

    #[test]
    fn a_company_with_a_date_and_pace() {
        let f = Facts {
            level: Some(Level::Building),
            company: Some(("Meta".into(), 3)),
            days_left: Some(12),
            pace: Some(("medium".into(), 22)),
            ..base()
        };
        assert_eq!(
            build(&f),
            "Your hashing is coming along, and this is the next problem to build on it. Your interview is 12 days away and hashing shows up in 3 of Meta's problems. Medium problems usually take you about 22 minutes"
        );
    }

    #[test]
    fn several_sets_and_a_focus_topic() {
        let f = Facts {
            tech: "graph traversal".into(),
            first_in_tech: true,
            company: Some(("Stripe".into(), 4)),
            sets: vec!["Stripe".into(), "Ramp".into()],
            focus: Some("graphs".into()),
            ..base()
        };
        assert_eq!(
            build(&f),
            "This is your first graph traversal problem. Graph traversal shows up in your Stripe and Ramp sets. You asked to focus on graphs, so it gets extra time"
        );
        let f = Facts {
            sets: vec!["A".into(), "B".into(), "C".into(), "D".into()],
            focus: None,
            ..f
        };
        assert!(
            build(&f).contains("your A, B, and 2 more sets"),
            "{}",
            build(&f)
        );
    }

    #[test]
    fn missing_data_leaves_clauses_out() {
        assert_eq!(
            build(&base()),
            "This is the next hashing problem on your path"
        );
        let f = Facts {
            pace: Some(("medium".into(), 22)),
            ..base()
        };
        assert_eq!(
            build(&f),
            "This is the next hashing problem on your path. Medium problems usually take you about 22 minutes"
        );
        let f = Facts {
            pace: Some(("easy".into(), 1)),
            ..base()
        };
        assert_eq!(
            build(&f),
            "This is the next hashing problem on your path. Easy problems usually take you about a minute"
        );
        // A far interview with no company says nothing.
        let f = Facts {
            days_left: Some(60),
            ..base()
        };
        assert_eq!(build(&f), "This is the next hashing problem on your path");
    }

    #[test]
    fn a_repeated_mistake_comes_before_the_company() {
        let f = Facts {
            company: Some(("Stripe".into(), 3)),
            habit: Some(
                "it tests an empty input, a case you missed in 2 problems this week".into(),
            ),
            ..base()
        };
        assert_eq!(
            build(&f),
            "This is the next hashing problem on your path. It tests an empty input, a case you missed in 2 problems this week. Hashing shows up in 3 of Stripe's problems"
        );
    }
}
