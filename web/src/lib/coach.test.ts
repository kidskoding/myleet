import { describe, expect, it } from "vitest";
import { backlogLine, masteringLine, reviewCount, milestone, milestoneLine, momentum, onThisDay, personalCards, reviewWhy, todaySummary, wrapUp } from "./coach";
import type { Mastering, Skill, SkillAttempt, State, TodayEntry } from "./types";

const now = new Date(2026, 10, 15, 9);
const attempt = (a: Partial<SkillAttempt>): SkillAttempt => ({ problem: "swm", title: "Sliding Window Maximum", date: "2026-11-14", mark: "missed", cause: null, detail: "passed 5 of 7 tests", ...a });
const skill = (s: Partial<Skill>): Skill =>
  ({ technique_title: "Sliding Window", level: "shaky", weak_spot: false, need: 0.5, evidence: { attempts: 3 }, history: [], ...s }) as Skill;
const item = (kind: "new" | "review", technique: string, tag = "new", chips: { icon: string; text: string }[] = []) => ({ kind, tag, technique, chips }) as never;
const state = (s: Partial<State>): State => ({ status: "learning", rung: 0, due_ms: null, last_ms: null, first_ms: null, attempts: 1, clean_passes: 0, fails: 0, hint_attempts: 0, best_secs: null, ...s });
const entry = (problem: string, kind: TodayEntry["kind"], s: Partial<State> = {}, overdue = 0): TodayEntry => ({ problem, index: 0, kind, reason: null, overdue_days: overdue, state: state(s) });

describe("todaySummary", () => {
  it("weaves the last miss, the company, the reviews and the level move", () => {
    const items = [item("review", "Hashing"), item("review", "Trees"), ...[1, 2, 3].map(() => item("new", "Sliding Window", "weak", [{ icon: "b", text: "Meta leans on sliding window" }]))];
    const skills = [skill({ weak_spot: true, history: [attempt({ cause: "edge_cases" })] })];
    expect(todaySummary({ items, skills, daysLeft: 12, now })).toBe(
      "Today we're focusing on sliding window, your weakest spot right now. Yesterday on Sliding Window Maximum you passed 5 of 7 tests but missed edge cases. Meta's set leans on sliding window and your interview is 12 days away, so it's likely to come up.\n\nWe'll warm up with two quick reviews, then work through three sliding window problems! Solve them cleanly and you'll stop needing hints on sliding window",
    );
  });
  it("names a focus topic behind the theme", () => {
    const items = [item("new", "Graph Traversal"), item("new", "Graph Traversal")];
    expect(todaySummary({ items, skills: null, daysLeft: null, now, focus: { "Graph Traversal": "graphs" } })).toBe(
      "Today we're spending most of our time on graph traversal. You asked to focus on graphs, so it gets extra time",
    );
  });
  it("says when LeetCode history is why a topic comes first", () => {
    const skills = [skill({ module: "sliding_window", seen: 0, evidence: { attempts: 0 } as never })];
    const text = todaySummary({ items: [item("new", "Sliding Window")], skills, daysLeft: null, now, leetcodeWeak: ["sliding_window"] });
    expect(text).toContain("Your LeetCode history is light on sliding window, so this is where we're starting.");
    expect(todaySummary({ items: [item("new", "Sliding Window")], skills, daysLeft: null, now, leetcodeWeak: ["dp"] })).not.toContain("LeetCode");
  });
  it("names a hint without a company", () => {
    const skills = [skill({ level: "building", history: [attempt({ mark: "hint", detail: "used a hint", date: "2026-11-12" })] })];
    expect(todaySummary({ items: [item("new", "Sliding Window")], skills, daysLeft: null, now })).toBe(
      "Today we're spending most of our time on sliding window. 3 days ago on Sliding Window Maximum you needed a hint.\n\nWe'll start with one sliding window problem! Solve it cleanly and sliding window will start to feel solid",
    );
  });
  it("says the day comes from the interview company's list", () => {
    const listed = item("new", "Hashing", "new", [{ icon: "building-2", text: "On the DRW list" }]);
    expect(todaySummary({ items: [item("review", "Arrays"), listed, listed], skills: null, daysLeft: 6, now })).toBe(
      "Today we'll start with one review to keep you on schedule, then work through two problems from DRW's list. Your interview is 6 days away",
    );
  });
  it("names today's checklist topic and how many are left", () => {
    const topic = (title: string, status: "ready" | "started" | "new") => ({ module: title.toLowerCase(), title, status, ready_by: null, from_leetcode: false });
    const prep = { company: "Meta", date: "2026-11-25", left: 10, planned: 4, topics: [topic("Graphs", "new"), topic("Trees", "started"), topic("Arrays", "ready")], today: "Graphs" };
    expect(todaySummary({ items: [item("review", "Arrays"), item("new", "BFS")], skills: null, daysLeft: 6, now, prep })).toBe(
      "Today we'll start with one review to keep you on schedule, then work on graphs, which is one of the two Meta topics you still need. Your Meta interview is 6 days away",
    );
    expect(todaySummary({ items: [item("new", "BFS")], skills: null, daysLeft: 30, now, prep: { ...prep, early: true } })).toBe(
      "Today we'll work on graphs, which is one of the two Meta topics you still need. Your Meta interview is 30 days away. The plan started on Meta's topics early because three weeks at your pace wouldn't get them all ready",
    );
    const done = { ...prep, topics: prep.topics.map((t) => ({ ...t, status: "ready" as const })), today: null };
    expect(todaySummary({ items: [item("new", "BFS"), item("new", "DFS")], skills: null, daysLeft: 6, now, prep: done })).toBe(
      "Every topic Meta leans on is ready, so today we'll work through two more problems from Meta's list. Your Meta interview is 6 days away",
    );
    // A reviews-only day says what those reviews do for the interview the checklist is behind on.
    expect(todaySummary({ items: [item("review", "Arrays"), item("review", "Trees")], skills: null, daysLeft: 19, now, prep })).toBe(
      "Today we'll work through two of your oldest reviews, so what you've already learned stays fresh for Meta. Once that pile is smaller, the plan moves on to new problems in the Meta topics you're not ready for yet",
    );
  });
  it("says what an unfamiliar technique name means the first time the day names it", () => {
    const items = [item("new", "Search On Answer"), item("new", "Search On Answer")];
    expect(todaySummary({ items, skills: null, daysLeft: null, now, glosses: { "Search On Answer": "binary searching over the possible answers" } })).toMatch(
      /^Today we're spending most of our time on search on answer \(binary searching over the possible answers\)/,
    );
  });
  it("folds a short why and the plan into one paragraph", () => {
    const items = [item("new", "Hashing"), item("new", "Trees"), item("new", "Graphs")];
    expect(todaySummary({ items, skills: null, daysLeft: 30, now })).toBe("Today we'll work through three new problems in hashing, trees, and graphs. Your interview is 30 days away");
    expect(todaySummary({ items: [item("review", "Arrays"), item("review", "Arrays"), ...items], skills: null, daysLeft: null, now })).toBe(
      "Today we'll start with two reviews to keep you on schedule, then move on to three new problems in hashing, trees, and graphs",
    );
    expect(todaySummary({ items: [item("new", "Hashing"), item("new", "Hashing"), item("new", "Trees")], skills: null, daysLeft: 30, now })).toBe(
      "Today we're spending most of our time on hashing. Your interview is 30 days away, so we'll start with two hashing problems and then work through one more from another topic!",
    );
    expect(todaySummary({ items: [item("review", "Trees"), item("new", "Hashing")], skills: null, daysLeft: null, now })).toBe(
      "Today we're spending most of our time on hashing. We'll warm up with a quick review, then work through one hashing problem!",
    );
  });
  it("stays short with no history and leaves clauses out without data", () => {
    expect(todaySummary({ items: [item("new", "Hashing")], skills: null, daysLeft: null, now })).toBe("Today we're spending most of our time on hashing");
    expect(todaySummary({ items: [item("review", "Hashing")], skills: null, daysLeft: null, now })).toBe("Today we'll review one older problem to keep you on schedule");
    expect(todaySummary({ items: [], skills: null, daysLeft: null, now })).toBeNull();
  });
});

describe("personal cards", () => {
  const title = (id: string) => id.toUpperCase();
  it("shows jump back in and still building from real data", () => {
    const q = [entry("a", "new", { rung: -1, attempts: 2 }), entry("r", "review", {}, 3), entry("s", "review", {}, 1)];
    const skills = [skill({ history: [attempt({ problem: "a", date: "2026-11-13" })] }), skill({ technique_title: "Hashing", level: "solid", need: 0.1 })];
    expect(personalCards(q, skills, title, now)).toEqual([
      { kind: "resume", label: "Jump back in", title: "A", body: "2 days ago you passed 5 of 7 tests. Let's finish it today", problem: "a" },
      { kind: "weak", label: "Still building", title: "Sliding Window", body: "This one still feels shaky. A few clean solves and you'll stop needing hints on it", problem: null },
    ]);
  });
  it("leaves the hero's problem and a flagged weak spot to their own cards", () => {
    const q = [entry("r", "review", {}, 3), entry("s", "review", {}, 1)];
    const skills = [skill({ weak_spot: true }), skill({ technique_title: "Hashing", level: "building", need: 0.9 })];
    expect(personalCards(q, skills, title, now, "r")).toEqual([]);
  });
  it("renders nothing without data", () => {
    expect(personalCards([entry("n", "new", { attempts: 0 })], null, title, now)).toEqual([]);
  });
});

describe("on this day, milestones and momentum", () => {
  it("recalls a miss from a week ago that is due today", () => {
    const skills = [skill({ history: [attempt({ problem: "r", title: "Two Sum", date: "2026-11-08" })] })];
    expect(onThisDay([entry("r", "review")], skills, now)).toBe("A week ago Two Sum didn't come together for you. It's back in today's reviews, and this is your chance to solve it cleanly");
    expect(onThisDay([], skills, now)).toBeNull();
  });
  it("fires each milestone once", () => {
    const s = { a: state({ clean_passes: 6 }), b: state({ clean_passes: 4 }) };
    expect(milestone(s, 0)).toBe(10);
    expect(milestone(s, 10)).toBeNull();
    expect(milestoneLine(10)).toBe("You've now reached 10 clean passes in all");
    expect(milestoneLine(1000)).toBe("You've now reached 1000 clean passes in all");
  });
  it("only shows momentum when true", () => {
    expect(momentum(3)).toBe("You've practiced 3 days in a row, so keep that rhythm going");
    expect(momentum(12, ["2026-11-15"])).toBe("You're on a 12-day streak, counting Sunday, November 15 as your rest day");
    expect(momentum(20, ["2026-11-15", "2026-11-06"])).toBe("You're on a 20-day streak, with a rest day each week");
    expect(momentum(1)).toBeNull();
  });
});

describe("empty Today", () => {
  it("wraps up the day", () => {
    expect(wrapUp({ clean: 2, total: 3, minutes: 52 })).toBe(
      "You worked through three problems today, two of them cleanly, in about 52 minutes. Nothing else is due until tomorrow, so the rest of the day is yours",
    );
    expect(wrapUp({ clean: 2, total: 2, minutes: 40 }, { technique: "Opposite-End Pointers", reviews: 2 })).toBe(
      "You worked through two problems today, all cleanly, in about 40 minutes! Nothing else is due until tomorrow, so the rest of the day is yours. Tomorrow we'll pick up opposite-end pointers, after two quick reviews",
    );
    expect(wrapUp({ clean: 0, total: 0, minutes: 0 })).toBe("You're all caught up. Nothing is due today, so the rest of the day is yours");
    expect(wrapUp({ clean: 0, total: 0, minutes: 0 }, null, { techniques: ["Dynamic Programming"], minutes: 10 })).toBe("One note is left today, on dynamic programming, about 10 minutes of reading");
    expect(wrapUp({ clean: 1, total: 1, minutes: 20 }, null, { techniques: ["Dynamic Programming"], minutes: 10 })).toContain("cleanly, in about 20 minutes! One note is left today, on dynamic programming");
  });
});

describe("reviewWhy", () => {
  it("uses the last attempt, else the due date", () => {
    const skills = [skill({ history: [attempt({ problem: "r", mark: "hint", detail: "used a hint", date: "2026-11-09" })] })];
    expect(reviewWhy(entry("r", "review", { rung: 1 }), skills, now)).toBe("6 days ago you needed a hint, so a clean pass now puts it one step from mastered");
    const lc = { ...entry("lc", "review", { rung: 0 }, 20), why: "This review is 20 days overdue, and you only just learned it. You solved this on LeetCode 3 weeks ago, so let's see if it stuck" };
    expect(reviewWhy(lc, null, now)).toBe("You solved this on LeetCode 3 weeks ago, so let's see if it stuck, and a clean pass now starts to lock it in");
    expect(reviewWhy(entry("x", "review", { rung: 0 }, 2), null, now)).toBe("It came due 2 days ago, and a clean pass starts to lock it in");
  });
});

describe("reviewCount", () => {
  it("says how many of the due reviews today takes when it does not take them all", () => {
    expect(reviewCount(3, 3)).toBe("3 reviews due");
    expect(reviewCount(1, 1)).toBe("1 review due");
    expect(reviewCount(3, 33)).toBe("3 of your 33 due reviews");
  });
});

describe("backlogLine", () => {
  it("names the whole backlog and the share today's session takes", () => {
    expect(backlogLine(44, 2)).toBe(
      "You have 44 reviews waiting, which is more than one day can hold. Today's session covers the 2 reviews that have waited longest, and we'll spread the rest over the next few days",
    );
    expect(backlogLine(41, 1)).toContain("covers the 1 review that has waited longest");
  });
});

describe("masteringLine", () => {
  const states: Mastering["problems"][number]["state"][] = ["learning", "reviewing", "mastered", "learning", ...Array.from({ length: 8 }, () => "unseen" as const)];
  const m = (o: Partial<Mastering> = {}): Mastering => ({
    module: "10_graphs",
    module_title: "Graphs",
    technique: "bfs_on_grids",
    technique_title: "BFS On Grids",
    focus: true,
    stage: "learning",
    problems: states.map((state, i) => ({ id: `p${i}`, title: `P${i}`, state })),
    reviews_waiting: 2,
    up_next: [],
    milestones: [],
    mastered: [],
    ...o,
  });
  it("names the technique, its topic, and the focus when it is one", () => {
    expect(masteringLine(m())).toBe("You're on BFS on grids, in graphs, the topic you asked to focus on. You've started 4 of its 12 problems, and a few more clean solves will make it solid");
    expect(masteringLine(m({ focus: false }))).toBe("You're on BFS on grids, in graphs. You've started 4 of its 12 problems, and a few more clean solves will make it solid");
  });
  it("says when the technique is just starting", () => {
    expect(masteringLine(m({ focus: false, problems: [{ id: "a", title: "A", state: "unseen" }] }))).toBe("You're starting BFS on grids, in graphs. A few clean solves on its first problems will make it solid");
  });
  it("names no topic at the gate on a day with an unseen check", () => {
    expect(masteringLine(m({ stage: "gate" }), true)).not.toContain("BFS");
    expect(masteringLine(m({ stage: "gate" }))).toContain("BFS on grids");
  });
  it("says nothing without a mastering block, so a guest keeps the guest line", () => {
    expect(masteringLine(null)).toBeNull();
    expect(masteringLine(undefined)).toBeNull();
  });
});
