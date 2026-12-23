use std::collections::HashMap;
use std::fmt;
use std::fs;
use std::path::{Path, PathBuf};

use myleet_core::followup::FollowUp;
use myleet_core::mistakes::Habit;
use myleet_core::planner::company_slug;
use serde::Deserialize;
use serde::de::DeserializeOwned;

use super::{
    Catalog, DEFAULT_SAY_ALOUD, Difficulty, GROUPS, Module, Note, Playlist, PlaylistEntry, Problem,
    Technique, slug_of,
};
use crate::godur;

#[derive(Deserialize, Default)]
#[serde(default)]
struct ModuleFile {
    title: String,
    description: String,
}

#[derive(Deserialize, Default)]
#[serde(default)]
struct TechniqueFile {
    title: String,
    note: String,
    gloss: String,
}

#[derive(Deserialize, Default)]
#[serde(default)]
struct ProblemFile {
    id: String,
    title: String,
    difficulty: String,
    leetcode: i64,
    url: String,
    key_idea: String,
    hints: Vec<String>,
    prompt: String,
    time_target: String,
    say_aloud: Vec<String>,
    follow_ups: Vec<FollowUpFile>,
}

#[derive(Deserialize, Default)]
#[serde(default)]
struct FollowUpFile {
    id: String,
    ask: String,
    choices: Vec<String>,
    why: String,
    module: String,
    habit: String,
}

#[derive(Deserialize, Default)]
#[serde(default)]
struct PlaylistFile {
    title: String,
    group: String,
    focus: String,
    related: Vec<String>,
    related_note: String,
    checked: String,
    reports: Vec<String>,
    entries: Vec<EntryFile>,
}

#[derive(Deserialize, Default)]
#[serde(default)]
struct EntryFile {
    title: String,
    url: String,
}

#[derive(Deserialize, Default)]
#[serde(default)]
struct BankFile {
    title: String,
}

fn is_date(s: &str) -> bool {
    let part = |r: std::ops::Range<usize>| s.get(r).and_then(|p| p.parse::<u8>().ok());
    let shape = s.bytes().enumerate().all(|(i, b)| match i {
        4 | 7 => b == b'-',
        _ => b.is_ascii_digit(),
    });
    s.len() == 10
        && shape
        && part(5..7).is_some_and(|m| (1..=12).contains(&m))
        && part(8..10).is_some_and(|d| (1..=31).contains(&d))
}

/// Every problem found while loading, one `path: message` line each.
#[derive(Debug)]
pub struct LoadError(pub Vec<String>);

impl fmt::Display for LoadError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(&self.0.join("\n"))
    }
}

impl std::error::Error for LoadError {}

struct NumberedDir {
    number: u64,
    id: String,
    path: PathBuf,
}

/// Splits `NN_name` (`^(\d+)_(.+)$`) into its number and name.
fn split_numbered(name: &str) -> Option<(u64, &str)> {
    let (digits, rest) = name.split_once('_')?;
    if digits.is_empty() || rest.is_empty() || !digits.bytes().all(|b| b.is_ascii_digit()) {
        return None;
    }
    Some((digits.parse().unwrap_or(0), rest))
}

fn list_numbered(dir: &Path) -> std::io::Result<Vec<NumberedDir>> {
    let mut out = Vec::new();
    for entry in fs::read_dir(dir)? {
        let entry = entry?;
        let name = entry.file_name().to_string_lossy().into_owned();
        if !entry.file_type()?.is_dir() {
            continue;
        }
        if let Some((number, id)) = split_numbered(&name) {
            out.push(NumberedDir {
                number,
                id: id.to_string(),
                path: entry.path(),
            });
        }
    }
    out.sort_by(|a, b| a.number.cmp(&b.number).then_with(|| a.path.cmp(&b.path)));
    Ok(out)
}

fn decode<T: DeserializeOwned>(path: &Path) -> Result<T, String> {
    let text = fs::read_to_string(path).map_err(|e| format!("open {}: {e}", path.display()))?;
    toml::from_str(&text).map_err(|e| e.message().to_string())
}

fn sorted_files(dir: &Path, ext: &str) -> Vec<PathBuf> {
    let mut files: Vec<PathBuf> = fs::read_dir(dir)
        .into_iter()
        .flatten()
        .flatten()
        .map(|e| e.path())
        .filter(|p| p.extension().is_some_and(|e| e == ext))
        .collect();
    files.sort();
    files
}

struct Loader<'a> {
    root: &'a Path,
    errs: Vec<String>,
    modules: Vec<Module>,
    problems: Vec<Problem>,
    by_id: HashMap<String, usize>,
    playlists: Vec<Playlist>,
}

impl Loader<'_> {
    fn report(&mut self, path: &Path, msg: impl fmt::Display) {
        let rel = path.strip_prefix(self.root).unwrap_or(path);
        self.errs.push(format!("{}: {msg}", rel.display()));
    }

    fn load_techniques(&mut self, mut module: Module, dir: &Path) {
        let index = self.modules.len();
        for td in list_numbered(dir).unwrap_or_default() {
            let tf: TechniqueFile = match decode(&td.path.join("technique.toml")) {
                Ok(tf) => tf,
                Err(e) => {
                    self.report(&td.path, format_args!("technique.toml: {e}"));
                    continue;
                }
            };
            let mut tech = Technique {
                id: td.id,
                title: tf.title,
                gloss: tf.gloss,
                note: None,
                number: td.number,
                problems: Vec::new(),
            };
            if !tf.note.is_empty() {
                let note = module.dir.join(&tf.note);
                if !note.exists() {
                    self.report(&td.path, format_args!("note {} does not exist", tf.note));
                }
                tech.note = Some(note);
            }
            for pd in list_numbered(&td.path).unwrap_or_default() {
                let Some(mut p) = self.load_problem(&pd) else {
                    continue;
                };
                if let Some(&prev) = self.by_id.get(&p.id) {
                    let prev_dir = self.problems[prev].dir.display().to_string();
                    self.report(
                        &pd.path,
                        format_args!("duplicate id {:?} (also {prev_dir})", p.id),
                    );
                    continue;
                }
                p.module = index;
                p.technique = module.techniques.len();
                p.order = self.problems.len();
                self.by_id.insert(p.id.clone(), p.order);
                tech.problems.push(p.order);
                self.problems.push(p);
            }
            module.techniques.push(tech);
        }
        self.modules.push(module);
    }

    fn load_problem(&mut self, pd: &NumberedDir) -> Option<Problem> {
        let pf: ProblemFile = match decode(&pd.path.join("problem.toml")) {
            Ok(pf) => pf,
            Err(e) => {
                self.report(&pd.path, format_args!("problem.toml: {e}"));
                return None;
            }
        };
        let mut ok = true;
        if pf.id.is_empty() {
            self.report(&pd.path, "missing id");
            ok = false;
        }
        let difficulty = Difficulty::parse(&pf.difficulty);
        if difficulty.is_none() {
            self.report(
                &pd.path,
                format_args!("invalid difficulty {:?}", pf.difficulty),
            );
            ok = false;
        }
        for name in ["starter.py", "test_problem.py"] {
            if !pd.path.join(name).exists() {
                self.report(&pd.path, format_args!("missing {name}"));
                ok = false;
            }
        }
        let mut target = difficulty
            .map(Difficulty::default_time_target)
            .unwrap_or_default();
        if !pf.time_target.is_empty() {
            match godur::parse(&pf.time_target) {
                Ok(d) => target = d,
                Err(e) => {
                    self.report(&pd.path, format_args!("time_target: {e}"));
                    ok = false;
                }
            }
        }
        let follow_ups = self.follow_ups(&pd.path, pf.follow_ups);
        let difficulty = difficulty.filter(|_| ok)?;
        let checks = test_checks(&pf.id, &pd.path.join("test_problem.py"));
        let say_aloud = if pf.say_aloud.is_empty() {
            DEFAULT_SAY_ALOUD.iter().map(|s| s.to_string()).collect()
        } else {
            pf.say_aloud
        };
        Some(Problem {
            id: pf.id,
            title: pf.title,
            url: pf.url,
            key_idea: pf.key_idea,
            prompt: pf.prompt,
            has_solution: pd.path.join("solution.py").exists(),
            dir: pd.path.clone(),
            difficulty,
            leetcode: pf.leetcode,
            hints: pf.hints,
            say_aloud,
            time_target: target,
            number: pd.number,
            order: 0,
            module: 0,
            technique: 0,
            checks,
            follow_ups,
        })
    }

    /// Follow-ups need a unique slug id, a question, three or four distinct choices (the
    /// first is the right one) and an explanation. Module names are checked once every
    /// module is loaded (`check_follow_up_modules`).
    fn follow_ups(&mut self, dir: &Path, files: Vec<FollowUpFile>) -> Vec<FollowUp> {
        let mut out: Vec<FollowUp> = Vec::new();
        for (i, f) in files.into_iter().enumerate() {
            let at = format!("follow_ups[{i}]");
            let bad = |l: &mut Self, msg: String| l.report(dir, format_args!("{at}: {msg}"));
            if f.id.is_empty()
                || !f
                    .id
                    .bytes()
                    .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-')
            {
                bad(self, format!("id {:?} must be a lowercase slug", f.id));
            } else if out.iter().any(|o| o.id == f.id) {
                bad(self, format!("duplicate id {:?}", f.id));
            }
            if f.ask.trim().is_empty() || f.why.trim().is_empty() {
                bad(self, "needs ask and why".into());
            }
            if !(3..=4).contains(&f.choices.len()) {
                bad(
                    self,
                    format!("has {} choices, wants 3 or 4", f.choices.len()),
                );
            }
            let mut seen: Vec<&str> = Vec::new();
            for c in &f.choices {
                if c.trim().is_empty() || seen.contains(&c.as_str()) {
                    bad(self, format!("choice {c:?} is empty or repeated"));
                }
                seen.push(c);
            }
            let habit = if f.habit.is_empty() {
                None
            } else {
                let h = Habit::parse(&f.habit);
                if h.is_none() {
                    bad(self, format!("unknown habit {:?}", f.habit));
                }
                h
            };
            out.push(FollowUp {
                id: f.id,
                ask: f.ask,
                choices: f.choices,
                why: f.why,
                module: f.module,
                habit,
            });
        }
        out
    }

    fn check_follow_up_modules(&mut self) {
        let ids: Vec<String> = self.modules.iter().map(|m| m.id.clone()).collect();
        let mut errs = Vec::new();
        for p in &self.problems {
            for f in p.follow_ups.iter().filter(|f| !f.module.is_empty()) {
                if !ids.contains(&f.module) {
                    let rel = p.dir.strip_prefix(self.root).unwrap_or(&p.dir);
                    errs.push(format!(
                        "{}: follow-up {:?} names unknown module {:?}",
                        rel.display(),
                        f.id,
                        f.module
                    ));
                }
            }
        }
        self.errs.extend(errs);
    }

    fn load_bank(&mut self, dir: &Path) {
        let path = dir.join("bank.toml");
        if !path.exists() {
            return;
        }
        let bf: BankFile = match decode(&path) {
            Ok(bf) => bf,
            Err(e) => return self.report(dir, format_args!("bank.toml: {e}")),
        };
        let bank = Module {
            id: "bank".into(),
            title: bf.title,
            description: String::new(),
            dir: dir.to_path_buf(),
            number: 1 << 20,
            bank: true,
            notes: Vec::new(),
            techniques: Vec::new(),
        };
        self.load_techniques(bank, dir);
    }

    /// Each related slug names another set, and the note names every related company by its
    /// title, since the page turns those names into logo links.
    fn check_related(&mut self, sets: &[Playlist], files: &[PathBuf]) {
        let title_of = |slug: &str| {
            sets.iter()
                .find(|pl| company_slug(&pl.id) == slug)
                .map(|pl| pl.title.clone())
        };
        for (pl, f) in sets.iter().zip(files) {
            if pl.related.is_empty() != pl.related_note.is_empty() {
                self.report(f, "related and related_note go together");
            }
            for slug in &pl.related {
                match title_of(slug) {
                    None => self.report(f, format_args!("related {slug:?} is not a company set")),
                    Some(_) if slug == company_slug(&pl.id) => {
                        self.report(f, format_args!("related {slug:?} is this set"))
                    }
                    Some(t) if !pl.related_note.contains(t.as_str()) => self.report(
                        f,
                        format_args!("related_note does not name {t:?}, the title of {slug:?}"),
                    ),
                    Some(_) => {}
                }
            }
        }
    }

    /// The reports a set is based on stay in its file; they are never exported to the site.
    fn check_reports(&mut self, pf: &PlaylistFile, f: &Path) {
        if pf.checked.is_empty() {
            if !pf.reports.is_empty() {
                self.report(f, "reports need the date they were checked");
            }
        } else if !is_date(&pf.checked) {
            self.report(
                f,
                format_args!("checked {:?} is not a YYYY-MM-DD date", pf.checked),
            );
        }
        for (i, url) in pf.reports.iter().enumerate() {
            if !url.starts_with("https://") {
                self.report(f, format_args!("report {url:?} is not an https link"));
            }
            if pf.reports[..i].contains(url) {
                self.report(f, format_args!("report {url:?} is listed twice"));
            }
        }
    }

    fn load_playlists(&mut self) {
        let mut by_slug: HashMap<String, usize> = HashMap::new();
        for p in &self.problems {
            if !p.url.is_empty() {
                by_slug.entry(slug_of(&p.url)).or_insert(p.order);
            }
        }
        let mut out = Vec::new();
        let mut files = Vec::new();
        for f in sorted_files(&self.root.join("playlists"), "toml") {
            let pf: PlaylistFile = match decode(&f) {
                Ok(pf) => pf,
                Err(e) => {
                    self.report(&f, e);
                    continue;
                }
            };
            self.check_reports(&pf, &f);
            if !GROUPS.contains(&pf.group.as_str()) {
                self.report(
                    &f,
                    format_args!("group {:?} is not one of {}", pf.group, GROUPS.join(", ")),
                );
                continue;
            }
            let entries = pf
                .entries
                .into_iter()
                .map(|e| PlaylistEntry {
                    problem: by_slug.get(&slug_of(&e.url)).copied(),
                    title: e.title,
                    url: e.url,
                })
                .collect();
            out.push(Playlist {
                id: f
                    .file_stem()
                    .unwrap_or_default()
                    .to_string_lossy()
                    .into_owned(),
                title: pf.title,
                group: pf.group,
                focus: pf.focus,
                entries,
                related: pf.related,
                related_note: pf.related_note,
            });
            files.push(f);
        }
        self.check_related(&out, &files);
        let leading = [
            "001_google",
            "003_amazon",
            "005_microsoft",
            "002_meta",
            "004_apple",
            "070_anthropic",
            "072_spacex",
            "069_openai",
            "074_databricks",
            "077_tesla",
            "071_xai",
            "224_neuralink",
        ];
        out.sort_by_key(|pl| {
            (
                GROUPS.iter().position(|g| *g == pl.group),
                leading
                    .iter()
                    .position(|id| *id == pl.id)
                    .unwrap_or(leading.len()),
            )
        });
        self.playlists = out;
    }
}

fn notes_in(dir: &Path) -> Vec<Note> {
    sorted_files(dir, "md")
        .into_iter()
        .map(|f| Note {
            title: note_title(&f),
            path: f,
        })
        .collect()
}

fn load_guide(dir: &Path) -> Vec<Note> {
    sorted_files(dir, "md")
        .into_iter()
        .filter(|f| {
            f.file_stem()
                .and_then(|s| s.to_str())
                .and_then(split_numbered)
                .is_some()
        })
        .map(|f| Note {
            title: note_title(&f),
            path: f,
        })
        .collect()
}

pub fn note_title(path: &Path) -> String {
    if let Ok(text) = fs::read_to_string(path) {
        if let Some(title) = text.lines().find_map(|l| l.strip_prefix("# ")) {
            return title.trim().to_string();
        }
    }
    let stem = path.file_stem().unwrap_or_default().to_string_lossy();
    let id = split_numbered(&stem).map_or(stem.as_ref(), |(_, id)| id);
    id.split('_')
        .map(|w| {
            let mut c = w.chars();
            c.next()
                .map_or(String::new(), |f| f.to_uppercase().chain(c).collect())
        })
        .collect::<Vec<_>>()
        .join(" ")
}

pub fn load(root: &Path) -> Result<Catalog, LoadError> {
    let modules = list_numbered(&root.join("curriculum"))
        .map_err(|e| LoadError(vec![format!("read curriculum: {e}")]))?;
    let mut l = Loader {
        root,
        errs: Vec::new(),
        modules: Vec::new(),
        problems: Vec::new(),
        by_id: HashMap::new(),
        playlists: Vec::new(),
    };
    for md in modules {
        let mf: ModuleFile = match decode(&md.path.join("module.toml")) {
            Ok(mf) => mf,
            Err(e) => {
                l.report(&md.path, format_args!("module.toml: {e}"));
                continue;
            }
        };
        let module = Module {
            id: md.id,
            title: mf.title,
            description: mf.description,
            notes: notes_in(&md.path.join("notes")),
            number: md.number,
            bank: false,
            techniques: Vec::new(),
            dir: md.path.clone(),
        };
        l.load_techniques(module, &md.path.join("techniques"));
    }
    l.load_bank(&root.join("bank"));
    l.check_follow_up_modules();
    let guide = load_guide(&root.join("guide"));
    l.load_playlists();
    if l.errs.is_empty() {
        Ok(Catalog::new(
            root.to_path_buf(),
            guide,
            l.modules,
            l.playlists,
            l.problems,
        ))
    } else {
        Err(LoadError(l.errs))
    }
}

/// The edge cases a problem's tests check, from the names of its `def test_` functions.
fn test_checks(id: &str, path: &Path) -> Vec<myleet_core::mistakes::Habit> {
    let text = fs::read_to_string(path).unwrap_or_default();
    myleet_core::mistakes::checks(
        id,
        text.lines().filter_map(|l| {
            let name = l.strip_prefix("def ")?;
            let end = name.find('(')?;
            name[..end].starts_with("test_").then(|| &name[..end])
        }),
    )
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::catalog::testdata;
    use std::time::Duration;

    fn good() -> Catalog {
        load(&testdata("good")).expect("load good")
    }

    #[test]
    fn loads_good_in_order() {
        let c = good();
        let ids: Vec<&str> = c.problems().iter().map(|p| p.id.as_str()).collect();
        assert_eq!(
            ids,
            [
                "p-one",
                "p-two",
                "p-three",
                "two-sum",
                "logger-rate-limiter"
            ]
        );
        for (i, p) in c.problems().iter().enumerate() {
            assert_eq!(p.order, i, "{}", p.id);
        }
        let one = c.problem("p-one").unwrap();
        assert_eq!(one.time_target, Duration::from_secs(25 * 60));
        assert_eq!(one.difficulty, Difficulty::Easy);
        assert!(one.has_solution);
        assert_eq!(
            (one.hints[0].as_str(), one.key_idea.as_str()),
            ("use +", "add them")
        );
        assert_eq!(one.say_aloud, DEFAULT_SAY_ALOUD);
        let two = c.problem("p-two").unwrap();
        assert_eq!(two.time_target, Duration::from_secs(20 * 60));
        assert!(!two.has_solution);
        assert_eq!(two.say_aloud[0], "invariant");
        let three = c.problem("p-three").unwrap();
        assert_eq!(three.time_target, Duration::from_secs(25 * 60));
        let (tech, module) = (c.technique_of(one), c.module_of(one));
        assert_eq!(
            (
                tech.title.as_str(),
                module.title.as_str(),
                module.id.as_str()
            ),
            ("One", "Alpha", "alpha")
        );
        assert!(
            tech.note
                .as_ref()
                .unwrap()
                .ends_with("01_alpha/notes/01_a.md")
        );
        assert!(c.technique_of(three).note.is_none());
        assert_eq!(module.notes.len(), 2);
        assert!(one.starter_path().ends_with("001_p_one/starter.py"));
        assert!(one.test_path().ends_with("test_problem.py"));
        assert!(c.lib_dir().ends_with("curriculum/_lib"));
        assert_eq!(c.curriculum().count(), 4);
        let sum = c.problem("two-sum").unwrap();
        assert_eq!(
            (
                sum.follow_ups[0].id.as_str(),
                sum.follow_ups[0].module.as_str()
            ),
            ("sorted", "alpha")
        );
        assert_eq!(
            sum.follow_ups[0].habit,
            Some(myleet_core::mistakes::Habit::Duplicates)
        );
        assert!(one.follow_ups.is_empty());
    }

    #[test]
    fn bad_reports_every_error() {
        let err = load(&testdata("bad")).unwrap_err().to_string();
        for want in [
            "duplicate id \"dup\"",
            "test_problem.py",
            "invalid difficulty \"brutal\"",
            "related \"nowhere\" is not a company set",
            "related_note does not name \"Globex\"",
            "related and related_note go together",
            "checked \"December 2026\" is not a YYYY-MM-DD date",
            "report \"http://example.com/a\" is not an https link",
            "report \"https://example.com/b\" is listed twice",
            "reports need the date they were checked",
            "id \"Bad Id\" must be a lowercase slug",
            "has 2 choices, wants 3 or 4",
            "choice \"A\" is empty or repeated",
            "unknown habit \"sloppy\"",
            "names unknown module \"nowhere\"",
        ] {
            assert!(err.contains(want), "missing {want:?} in:\n{err}");
        }
    }

    #[test]
    fn playlists_resolve_by_slug() {
        let c = good();
        assert_eq!(c.playlists.len(), 2);
        let pl = &c.playlists[0];
        assert_eq!(
            (pl.id.as_str(), pl.title.as_str(), pl.focus.as_str()),
            ("01_meta", "Meta", "speed")
        );
        assert_eq!(c.problems()[pl.entries[0].problem.unwrap()].id, "two-sum");
        assert!(pl.entries[1].problem.is_none());
    }

    #[test]
    fn numbered_names() {
        assert_eq!(split_numbered("01_alpha"), Some((1, "alpha")));
        assert_eq!(split_numbered("1_2_x"), Some((1, "2_x")));
        for bad in ["_lib", "alpha", "01_", "0a_x"] {
            assert_eq!(split_numbered(bad), None, "{bad}");
        }
    }

    #[test]
    fn note_title_falls_back_to_file_name() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("03_time_and_space.md");
        fs::write(&path, "no heading here\n").unwrap();
        assert_eq!(note_title(&path), "Time And Space");
        fs::write(&path, "intro\n# Big O \n").unwrap();
        assert_eq!(note_title(&path), "Big O");
    }

    #[test]
    fn loads_real_curriculum_with_every_locked_id() {
        let root = Path::new(env!("CARGO_MANIFEST_DIR"));
        let c = load(root).unwrap_or_else(|e| panic!("{e}"));
        assert!(c.problems().len() > 700);
        for id in crate::catalog::read_lock(root).unwrap().unwrap_or_default() {
            assert!(c.problem(&id).is_some(), "locked id {id} missing");
        }
    }

    #[test]
    fn default_slots_resolve_against_curriculum() {
        use crate::placement::{DEFAULT_SLOTS, resolve};
        let Ok(c) = load(Path::new(env!("CARGO_MANIFEST_DIR"))) else {
            return;
        };
        assert_eq!(resolve(&c, DEFAULT_SLOTS).len(), DEFAULT_SLOTS.len());
    }
}
