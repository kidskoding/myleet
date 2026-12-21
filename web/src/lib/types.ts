// Mirrors crates/core/src/catalog/data.rs (catalog.json) and crates/wasm (JSON results).

export type Difficulty = "easy" | "medium" | "hard";

export interface NoteRef {
  title: string;
  /** Relative to `data/notes/`, e.g. `guide/01_how_to_prep.md`. */
  path: string;
}

export interface Technique {
  id: string;
  title: string;
  /** What the name means in plain words, for names a beginner wouldn't know; absent when it explains itself. */
  gloss?: string;
  number: number;
  note: string | null;
  /** Indices into `Catalog.problems`. */
  problems: number[];
}

export interface Module {
  id: string;
  title: string;
  description: string;
  number: number;
  bank: boolean;
  dir: string;
  notes: NoteRef[];
  techniques: Technique[];
}

export interface ProblemMeta {
  id: string;
  title: string;
  difficulty: Difficulty;
  url: string;
  leetcode: number;
  hints: string[];
  key_idea: string;
  say_aloud: string[];
  time_target_secs: number;
  number: number;
  /** Index into `Catalog.modules`. */
  module: number;
  /** Index into that module's `techniques`. */
  technique: number;
  has_solution: boolean;
  /** Edge cases its tests check, from their names. */
  checks?: Habit[];
  dir: string;
}

export interface PlaylistEntry {
  title: string;
  url: string;
  /** Index into `Catalog.problems` when the entry is tracked. */
  problem: number | null;
}

export type PlaylistGroup = "Big Tech" | "Consumer and Business Tech" | "AI & Startups" | "Trading Firms" | "Fortune 500";

export interface Playlist {
  id: string;
  title: string;
  group: PlaylistGroup;
  focus: string;
  entries: PlaylistEntry[];
  /** Slugs of other company sets worth practicing too; only a few sets have them. */
  related?: string[];
  /** Why the related sets help, naming each related company by its title. */
  related_note?: string;
}

export interface Catalog {
  guide: NoteRef[];
  modules: Module[];
  problems: ProblemMeta[];
  playlists: Playlist[];
}

/** `problems/<id>.json`. */
export interface ProblemFiles {
  id: string;
  prompt: string;
  starter: string;
  test: string;
  solution?: string;
  /** Interviewer follow-ups; the first choice is the right one. */
  follow_ups?: FollowUp[];
}

/** One follow-up question from `problem.toml` (crates/core/src/followup.rs). */
export interface FollowUp {
  id: string;
  ask: string;
  choices: string[];
  why: string;
  module?: string;
  habit?: string;
}

/** Which follow-up to ask, and the personal reason when one chose it. */
export interface FollowUpPick {
  id: string;
  because: string | null;
}

export type Status = "unseen" | "learning" | "reviewing" | "mastered";

export interface State {
  status: Status;
  rung: number;
  due_ms: number | null;
  last_ms: number | null;
  first_ms: number | null;
  attempts: number;
  clean_passes: number;
  fails: number;
  hint_attempts: number;
  best_secs: number | null;
  /** How much the learner's own recall stretched (above 1) or shrank (below 1) the gap to `due_ms`. */
  scale?: number;
}

export type ItemOutcome = "clean" | "spotted" | "hinted" | "failed" | "skipped";
export type Level = "strong" | "spotted" | "shaky" | "start here";

export interface Item {
  topic: string;
  problem: string;
  module: string;
  outcome: ItemOutcome;
  level: Level;
}

export interface TodayEntry {
  problem: string;
  index: number;
  kind: "review" | "new" | "practice";
  reason: string | null;
  /** The skill model's reason line, e.g. `This review is 2 days overdue, and you only just learned it`. */
  why?: string;
  overdue_days: number;
  state: State;
}

export interface Weak {
  module: string;
  module_title: string;
  technique: string;
  technique_title: string;
  fail_rate: number;
  hint_rate: number;
  attempts: number;
}

export interface Stats {
  counts: Record<Status, number>;
  mastery: [number, number];
  /** Practice days in a row, with one rest day a week forgiven. */
  streak: number;
  /** Rest days inside the streak, newest first. */
  rest_days: string[];
  last_practiced: string | null;
  heatmap: Record<string, number>;
  weakest: Weak[];
  median_secs: Partial<Record<Difficulty, number>>;
}

export interface Placement {
  needs: boolean;
  done: boolean;
  items: { topic: string; problem: string }[];
  result: { skipped: boolean; items: Item[] } | null;
  weak_modules: string[];
  recommend: string | null;
}

export interface PlacementResult {
  topic: string;
  problem: string;
  passed: boolean;
  hints?: number;
  skipped?: boolean;
  over_time?: boolean;
  /** Graded from the pattern question alone, so a quick right answer reads as spotted. */
  answered?: boolean;
}

export interface Checkpoint {
  suggest_through: number;
  default_through: number;
  ceilings: { number: number; id: string; title: string }[];
  result: { through: number; items: Item[] } | null;
  weak_modules: string[];
  recommend: string | null;
}

export interface CheckpointResult {
  problem: string;
  passed: boolean;
  hints?: number;
  skipped?: boolean;
}

export interface InterviewRules {
  round_secs: number;
  hint_penalty_secs: number;
}

// crates/core/src/progress.rs `kind` and `mode`.
export type EventKind =
  | "opened"
  | "hint_revealed"
  | "solution_peeked"
  | "test_run"
  | "passed"
  | "gave_up"
  | "left"
  | "reset"
  | "say_aloud_checked"
  | "timer_restarted"
  | "tests_failed"
  | "placement_done"
  | "checkpoint_done"
  | "leetcode_imported"
  | "leetcode_solved"
  | "leetcode_disconnected"
  | "mock_done"
  | "pattern_drill"
  | "follow_up"
  | "pattern_check";
export type Mode = "practice" | "drill" | "interview" | "placement" | "checkpoint" | "leetcode";

// Planner and skills shapes: crates/wasm README, "Planner and skills".

export type Weekday = "mon" | "tue" | "wed" | "thu" | "fri" | "sat" | "sun";

export interface Availability {
  days: Weekday[];
  /** `HH:MM`; `end` may be `24:00`. */
  start: string;
  end: string;
}

/** One interview: a date and, optionally, a company (a playlist slug). */
export interface Interview {
  date: string;
  company: string | null;
  /** `HH:MM` local start time, when known. */
  time?: string | null;
  /** The company's display name, on a plan only. */
  name?: string | null;
}

/** The account `settings` subset the planner reads; missing fields take defaults. */
export interface PlanSettings {
  interview_date?: string | null;
  interviews?: Interview[];
  target_companies?: string[];
  /** Module ids, e.g. `graphs`. */
  focus_topics?: string[];
  new_per_day?: number;
  daily_minutes?: number;
  session_minutes?: number;
  availability?: Availability[];
  days_off?: string[];
  /** Device-local (the Worker does not store these yet). */
  weekend_minutes?: number | null;
  day_minutes?: Record<string, number>;
  moves?: PlanMove[];
  /** Busy time from a connected calendar, UTC ms; no session overlaps one. */
  busy?: BusyBlock[];
  /** The onboarding job answer; internship and co-op hold back new hard problems. */
  job?: string | null;
}

export interface BusyBlock {
  start_ms: number;
  end_ms: number;
}

/** A session moved in Google Calendar: where we wrote it and where it is now. */
export interface GoogleMove {
  key: string;
  from_start_ms: number;
  from_end_ms: number;
  to_start_ms: number;
  to_end_ms: number;
}

/** A session deleted in Google Calendar. */
export interface GoogleSkip {
  key: string;
  start_ms: number;
  end_ms: number;
}

/** `GET /api/calendar/google/state`. Busy time that couldn't be read in full comes back as one block over the whole range with `busy_complete: false`. */
export interface GoogleState {
  connected: boolean;
  moves?: GoogleMove[];
  skips?: GoogleSkip[];
  busy?: BusyBlock[];
  busy_complete?: boolean;
  last_synced_at?: number;
}

/** A dragged session: `minutes` at `from_start` on `from` now happen at `to_start` on `to`. */
export interface PlanMove {
  from: string;
  from_start: string;
  to: string;
  to_start: string;
  minutes: number;
}

export type PlanItemKind = "review" | "new" | "drill" | "note" | "mock" | "checkpoint";
/** The reason tag an item wears (its hold colour). */
export type PlanTag = "review" | "weak" | "new" | "progress" | "sharp" | "mock" | "check" | "unseen";

export interface WhyChip {
  /** A Lucide icon name. */
  icon: string;
  text: string;
}

export interface PlanItem {
  kind: PlanItemKind;
  tag: PlanTag;
  problem: string | null;
  title: string;
  technique: string | null;
  minutes: number;
  reason: string;
  note?: string;
  chips?: WhyChip[];
  /** An unseen check: shown without its technique, and opened with the topic hidden. */
  check?: boolean;
}

export interface PlanSession {
  id: string;
  start_ms: number;
  end_ms: number;
  minutes: number;
  title: string;
  items: PlanItem[];
  moved_from?: string;
}

export interface PlanDay {
  date: string;
  weekday: Weekday;
  rest: boolean;
  minutes: number;
  sessions: PlanSession[];
  cap: number;
  off: boolean;
  windows: { start: string; end: string }[];
}

export interface NoteAction {
  kind: "weekday_minutes" | "availability" | "set_date" | "clear_date" | "open_plan" | "roadmap" | "change_plan" | "keep_pace" | "add_time" | "spread";
  label: string;
  value?: number;
}

/** A re-plan note: what changed, in counts, and what it means for the date. */
export interface PlanNote {
  kind: "missed" | "away" | "great_day" | "over_budget" | "cram" | "date_passed" | "resume" | "backlog" | "job" | "triage";
  title: string;
  body: string;
  actions: NoteAction[];
}

/** `trainer.planFixes`: the over-budget note for a prep day, when there is one. */
export interface PlanFixes {
  note: PlanNote | null;
}

export interface Insight {
  kind: string;
  icon: string;
  /** `**bold**` marks the two facts. */
  text: string;
  /** The local hour (0 to 23) of a `clean_hour` insight. */
  hour?: number;
}

export interface Habits {
  history: {
    sessions: number;
    /** `[weekday 0 = Monday, half-hour slot 0..47]`. */
    cells: [number, number][];
    suggestion: { windows: Availability[]; sessions: number; text: string } | null;
  };
  insights: Insight[];
}

// crates/core/src/mistakes.rs
export type Habit = "empty" | "single" | "duplicates" | "negatives" | "zeros" | "no_answer" | "slow" | "slow_pass" | "hang" | "index" | "recursion" | "missing";

export interface HabitStat {
  habit: Habit;
  label: string;
  /** Problems that showed it in the last 7 days. */
  week: number;
  /** Problems that showed it in the last 28 days. */
  month: number;
  /** Of `month`, problems passed later in the same attempt. */
  fixed: number;
  /** Problem ids, most recent first. */
  problems: string[];
  /** Plain text with `**bold**` around the count. */
  text: string;
  tip: string;
}

export interface MistakeProfile {
  /** Seen in at least two problems in four weeks, the most pressing first. */
  habits: HabitStat[];
  /** Problems with a recorded test failure in four weeks. */
  problems: number;
}

export type SkillLevel = "new" | "shaky" | "building" | "solid" | "strong";

export interface AttemptFeedback {
  module: string;
  technique: string;
  technique_title: string;
  before: SkillLevel;
  after: SkillLevel;
  trend: "improving" | "flat" | "slipping" | null;
  text: string;
  cleared: boolean;
  weak_spot: boolean;
}

export type SkillCause = "cant_start" | "wrong_approach" | "edge_cases" | "too_slow" | "forgetting";

export interface Plan {
  version: number;
  generated_ms: number;
  tz: string;
  start: string;
  end: string;
  interview_date: string | null;
  /** Today's and later interviews, soonest first. */
  interviews?: Interview[];
  pace: {
    median_secs: Partial<Record<Difficulty, number>>;
    speed: Record<Difficulty, number>;
    new_minutes: Record<Difficulty, number>;
    best_hour: number | null;
    review_minutes?: number | null;
    sample?: number;
  };
  days: PlanDay[];
  summary: {
    days_left: number;
    sessions: number;
    minutes: number;
    reviews: number;
    new: number;
    drills: number;
    mocks: number;
    checkpoints: number;
    headline: string;
  };
  notes?: PlanNote[];
  /** The interview today's new work prepares for, and how much of its list fits before it. */
  prep?: PrepCover | null;
  /** With no interview prep running: the dream companies' topics as a checklist through the plan's last day. */
  dream?: PrepCover | null;
  /** Every upcoming interview inside the plan, soonest first, each with its own checklist. */
  readiness?: PrepCover[];
  /** The technique new work goes to, outside interview prep (the checklist has the slot then). */
  mastering?: Mastering | null;
  /** Techniques mastered since the last day with practice before today, in and out of interview prep. */
  mastered?: MasteredTech[];
}

/** The "Now mastering" card (crates/core planner.rs `Mastering`). */
export interface Mastering {
  module: string;
  module_title: string;
  technique: string;
  technique_title: string;
  /** In one of the learner's focus topics. */
  focus: boolean;
  /** In practice always `learning`: the current technique moves on once it's Solid. */
  stage: "learning" | "solid" | "gate";
  /** Every problem in the technique, in reading order. */
  problems: MasteringProblem[];
  reviews_waiting: number;
  /** The next 3 techniques in queue order. */
  up_next: UpNext[];
  /** Each focus or dream-company module the plan masters before it ends, soonest first. */
  milestones: Milestone[];
  /** Techniques mastered since the last day with practice before today, newest first. */
  mastered: MasteredTech[];
}

export interface MasteringProblem {
  id: string;
  title: string;
  state: "unseen" | "learning" | "reviewing" | "mastered";
}

export interface UpNext {
  technique_title: string;
  module_title: string;
  focus: boolean;
}

export interface Milestone {
  module_title: string;
  /** YYYY-MM-DD: the simulated day its last technique reaches Mastered. */
  date: string;
  focus: boolean;
}

export interface MasteredTech {
  technique_title: string;
  /** The passed check's problem id; null when the technique ran out of unseen problems. */
  checked_with: string | null;
  /** The playlist slug of the first dream company whose list has `checked_with`. */
  company: string | null;
  /** RFC 3339. */
  at: string;
}

export interface SkillAction {
  kind: "read_note" | "warmup" | "edge_case_redo" | "timed_rep" | "spaced_redo" | "next";
  problem: string | null;
  note: string | null;
  reason: string;
  title: string;
  minutes: number;
}

export interface SkillAttempt {
  problem: string;
  title: string;
  date: string;
  mark: "clean" | "missed" | "hint" | "over";
  cause: SkillCause | null;
  detail: string;
}

export interface Skill {
  module: string;
  module_title: string;
  technique: string;
  technique_title: string;
  /** A plain-words gloss of a jargon technique name; empty when the name explains itself. */
  gloss: string;
  mastery: number;
  confidence: number;
  trend: "improving" | "flat" | "slipping" | null;
  cause: SkillCause | null;
  weak: boolean;
  need: number;
  priority: number;
  companies: { company: string; problems: number }[];
  seen: number;
  total: number;
  evidence: Record<string, number>;
  actions: SkillAction[];
  level: SkillLevel;
  sureness: "none" | "first_read" | "fairly_sure" | "sure";
  recent: number;
  /** Weak with 4+ recent attempts: the only case the UI says "Weak spot". */
  weak_spot: boolean;
  /** A first read (1-3 attempts) with a cause: "Early sign". */
  watch: boolean;
  diagnosis: string;
  /** "Which pattern fits?" answers; `open_miss` stays until a right answer or a clean pass. */
  checks: { right: number; missed: number; open_miss: { problem: string; title: string; picked: string } | null };
  history: SkillAttempt[];
  clean_per_week: number[];
  technique_number: number;
  techniques_in_module: number;
}

/** A problem in a pattern drill, from trainer.patternDrill. */
export interface DrillProblem {
  id: string;
  title: string;
  difficulty: Difficulty;
}

/** The pattern drill in progress or finished last (crates/core pattern.rs). */
export interface PatternDrill {
  module: string;
  module_title: string;
  technique: string;
  technique_title: string;
  started_ms: number;
  /** Clean passes in a row, on different problems, that end the drill. */
  need: number;
  streak: number;
  /** When the streak reached `need`; null while the drill runs. */
  stuck_ms: number | null;
  /** Problems in the technique. */
  problems: number;
  steps: { problem: DrillProblem; end_ms: number; passed: boolean; clean: boolean }[];
  /** Null once it stuck. `mode` is practice for a problem not started or due for review. */
  next: { problem: DrillProblem; mode: "practice" | "drill"; reason: string; note: string | null } | null;
}

export interface Skills {
  techniques: Skill[];
  modules: { module: string; title: string; mastery: number; confidence: number }[];
}

// LeetCode import: worker GET /api/leetcode/profile and crates/core leetcode.rs.

export interface LeetcodeProfile {
  username: string;
  solved: { all: number; easy: number; medium: number; hard: number };
  tags: { name: string; solved: number }[];
  recent: { slug: string; timestamp: number }[];
}

export interface LeetcodeImport {
  username: string;
  total: number;
  modules: { id: string; title: string; solved: number }[];
  /** Module ids with little or no LeetCode history, which the planner starts with. */
  weak: string[];
  /** Problems marked "solved on LeetCode". */
  marked: number;
}

/** One checkbox in an interview's checklist: a module the company's list leans on. */
export interface PrepTopic {
  module: string;
  title: string;
  /** A triage class (`mastered`, `depth`, `warmup`); plans made before topic mastery say `ready`, `started` or `new`. */
  status: "mastered" | "depth" | "warmup" | "ready" | "started" | "new";
  ready_by: string | null;
  practiced_by?: string | null;
  from_leetcode: boolean;
  /** For a topic that isn't ready: what your results there show, like "3 of its reviews are waiting". */
  why?: string | null;
}

/** The interview today's new work prepares for: its topic checklist and list coverage. */
export interface PrepCover {
  company: string;
  date: string;
  left: number;
  planned: number;
  topics: PrepTopic[];
  today?: string | null;
  /** The company's playlist slug; empty on the dream checklist. */
  slug?: string;
  /** The first day new work goes to this interview's list. */
  starts?: string;
  /** Prep starts earlier than the usual three weeks because that isn't enough at your pace. */
  early?: boolean;
}
