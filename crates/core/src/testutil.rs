use std::collections::BTreeMap;
use std::path::PathBuf;

use jiff::tz::TimeZone;
use jiff::{SignedDuration, Timestamp};

use crate::catalog::Catalog;
use crate::progress::Event;
use crate::schedule::{Attempt, Outcome};

/// `myleet export` of `src/testdata/catalog/good`; the CLI's export test keeps it current.
pub const GOOD_JSON: &str = include_str!("../../../src/testdata/catalog/good.json");

pub fn chicago() -> TimeZone {
    TimeZone::get("America/Chicago").unwrap()
}

pub fn good_catalog() -> Catalog {
    Catalog::from_json(GOOD_JSON, PathBuf::new()).unwrap_or_else(|e| panic!("{e}"))
}

/// The fixture with one more easy problem in technique one, `p-two`, that has an
/// empty input test.
pub fn steered_catalog() -> Catalog {
    let mut v: serde_json::Value = serde_json::from_str(GOOD_JSON).unwrap();
    for p in v["problems"].as_array_mut().unwrap() {
        let two = p["id"] == "p-two";
        p["checks"] = if two {
            serde_json::json!(["empty"])
        } else {
            serde_json::json!([])
        };
        if two {
            p["difficulty"] = serde_json::json!("easy");
        }
    }
    Catalog::from_json(&v.to_string(), std::path::PathBuf::new()).unwrap()
}

fn chicago_at(day: i8, hour: i8) -> Timestamp {
    jiff::civil::date(2026, 10, day)
        .at(hour, 0, 0, 0)
        .to_zoned(chicago())
        .unwrap()
        .timestamp()
}

pub fn day(day: i8) -> Timestamp {
    chicago_at(day, 12)
}

pub fn midnight(day: i8) -> Timestamp {
    chicago_at(day, 0)
}

pub fn attempt(problem: &str, outcome: Outcome) -> Attempt {
    Attempt {
        id: String::new(),
        problem: problem.into(),
        start: Timestamp::UNIX_EPOCH,
        end: None,
        outcome,
        clean: false,
        elapsed: SignedDuration::ZERO,
        hints: 0,
        peeks: 0,
        restarts: 0,
        slow: false,
        mode: String::new(),
    }
}

pub fn event(time: Timestamp, kind: &str, mode: &str, data: BTreeMap<String, String>) -> Event {
    Event {
        time,
        kind: kind.into(),
        problem: String::new(),
        attempt: String::new(),
        mode: mode.into(),
        data,
    }
}

/// The fixture with five more easy problems, `w-1` to `w-5`, in technique two of alpha,
/// so it has enough problems to reach the mastery gate with some left unseen.
pub fn wide_catalog() -> Catalog {
    let mut v: serde_json::Value = serde_json::from_str(GOOD_JSON).unwrap();
    let base = v["problems"][0].clone();
    for n in 1..=5 {
        let i = v["problems"].as_array().unwrap().len();
        let mut p = base.clone();
        p["id"] = serde_json::json!(format!("w-{n}"));
        p["title"] = serde_json::json!(format!("W {n}"));
        p["technique"] = serde_json::json!(1);
        v["problems"].as_array_mut().unwrap().push(p);
        v["modules"][0]["techniques"][1]["problems"]
            .as_array_mut()
            .unwrap()
            .push(serde_json::json!(i));
    }
    Catalog::from_json(&v.to_string(), PathBuf::new()).unwrap()
}
