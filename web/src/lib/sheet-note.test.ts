import { describe, expect, it } from "vitest";
import { caseName, checkMissNote, checkVerdict, masteredLine, stripShared, nextReason, planChange, resultNote, spacingNote, type NextFacts, type ResultFacts } from "./sheet-note";
import type { Plan } from "./types";

const now = new Date(2026, 10, 15, 9);
const facts = (f: Partial<ResultFacts> = {}): ResultFacts => ({
  kind: "clean", technique: "Sliding Window", passed: 7, total: 7, failing: [], cleanThisWeek: 3, reviewDays: 7,
  levelAfter: "building", attempts: 5, priorEdge: null, company: null, daysLeft: null, targetMins: 25, now, ...f,
});
const next = (n: Partial<NextFacts> = {}): NextFacts => ({
  title: "X", kind: "new", technique: "Sliding Window", difficulty: "medium", overdueDays: 0, started: false, weak: false,
  currentTechnique: "Sliding Window", currentDifficulty: "easy", ...n,
});
const plan = (days: { kind: string; technique: string | null }[][]) =>
  ({ days: days.map((items) => ({ sessions: [{ items }] })) }) as unknown as Plan;

describe("resultNote", () => {
  it("says a slow pass is right but slower than the problem expects", () => {
    const slow = facts({ kind: "slow", reviewDays: 1, speed: { expected: "O(n)", measured: "O(n²)" } });
    expect(resultNote(slow)).toBe("It passes, but its time grew like O(n²) as the input doubled, and this problem expects O(n). That counts like a hint, so it comes back tomorrow and we'll look for a faster approach");
    expect(resultNote({ ...slow, speed: { expected: "O(n log n)", measured: null } })).toContain("faster than the O(n log n) this problem expects");
    expect(resultNote({ ...slow, company: "Google", daysLeft: 9 })).toContain("In a Google interview, expect to be asked for the O(n) version, and yours is 9 days away");
    expect(resultNote({ ...slow, guest: true })).toContain("doesn't count as a clean pass yet");
  });

  it("celebrates a clean pass with the review and the level", () => {
    expect(resultNote(facts())).toBe("That's your third clean sliding window solve this week! This problem comes back in 7 days, which puts it one step from mastered. Sliding window is starting to feel solid");
  });
  it("names the problem, not the topic, when it says what the pass means for mastery", () => {
    const n = resultNote(facts({ reviewDays: 14, levelBefore: "strong", levelAfter: "strong" })) ?? "";
    expect(n).toBe("That's your third clean sliding window solve this week! This problem comes back in 14 days, which means you've mastered it");
  });
  it("ties in a company only when given", () => {
    expect(resultNote(facts({ company: "Meta", daysLeft: 12 }))).toContain("Meta's set leans on sliding window and your interview is 12 days away");
    expect(resultNote(facts())).not.toContain("leans");
  });
  it("holds back the level on a first read", () => {
    expect(resultNote(facts({ attempts: 1 }))).not.toContain("feel solid");
  });
  it("handles a first solve with no history", () => {
    expect(resultNote(facts({ cleanThisWeek: 0, levelAfter: null, attempts: 0, reviewDays: 1 }))).toBe("That's your first clean sliding window solve this week! This problem comes back tomorrow to help it stick");
  });
  it("names the missed case and the earlier edge-case miss on a near miss", () => {
    const n = resultNote(facts({ kind: "miss", passed: 6, total: 7, failing: ["test_empty_array"], reviewDays: 1, priorEdge: { title: "Two Sum", date: "2026-11-08" } }));
    expect(n).toBe("Super close! You passed 6 of 7 test cases and only missed the empty array case. That's the same kind of edge case that tripped you up on Two Sum a week ago. Let's revisit it tomorrow so this one sticks");
  });
  it("is plain on a far miss without a case name", () => {
    expect(resultNote(facts({ kind: "miss", passed: 2, total: 7, failing: ["test_case_3"], reviewDays: 1 }))).toBe("You passed 2 of 7 test cases. Let's come back to it tomorrow and work through it again!");
    expect(resultNote(facts({ kind: "miss", passed: 0, total: 0, reviewDays: 1 }))).toBe("The tests couldn't finish this time, so it counts as a miss. Let's come back to it tomorrow and work through it again!");
  });
  it("says what a hint means for the review", () => {
    expect(resultNote(facts({ kind: "hint", reviewDays: 1 }))).toBe("You got there with a hint. The review stays at 1 day for now, and a clean pass on a later day starts it climbing again");
  });
  it("explains going over the target", () => {
    expect(resultNote(facts({ kind: "over", reviewDays: 1 }))).toContain("past the 25-minute target");
  });
});

describe("a level that did not move", () => {
  it("leaves the level out instead of calling it a gain", () => {
    expect(resultNote(facts({ levelAfter: "solid", levelBefore: "solid" }))).not.toContain("solid");
    expect(resultNote(facts({ levelAfter: "solid", levelBefore: "building" }))).toContain("Sliding window feels solid now");
  });
  it("calls a level regained after today's miss a recovery, not a win", () => {
    expect(resultNote(facts({ levelAfter: "solid", levelBefore: "building", levelToday: "solid" }))).toContain("Sliding window is back to solid after today's miss");
    expect(resultNote(facts({ levelAfter: "building", levelBefore: "shaky", levelToday: "strong" }))).not.toContain("solid");
  });
});

describe("a guest's result note", () => {
  it("says a review needs an account instead of promising one", () => {
    expect(resultNote(facts({ guest: true, reviewDays: 1, levelAfter: null }))).toBe("That's your third clean sliding window solve this week! With an account, this comes back for review tomorrow");
    expect(resultNote(facts({ guest: true, kind: "miss", passed: 2, total: 7, failing: [], reviewDays: 1 }))).toBe("You passed 2 of 7 test cases. With an account, this comes back tomorrow so you can work through it again");
    expect(resultNote(facts({ guest: true, kind: "hint", reviewDays: 1 }))).not.toContain("review stays");
    expect(resultNote(facts({ guest: true, kind: "miss", passed: 0, total: 0, failing: [], reviewDays: 1, stopped: "slow" }))).toBe("Your code was too slow for a large input, so the tests stopped before they finished. With an account, this comes back tomorrow so you can work through it again");
    expect(resultNote(facts({ kind: "miss", passed: 0, total: 0, failing: [], reviewDays: 1, stopped: "slow" }))).toBe("Your code was too slow for a large input, so the tests stopped before they finished. Let's come back to it tomorrow and look for a faster approach!");
    expect(resultNote(facts({ kind: "miss", passed: 0, total: 0, failing: [], reviewDays: 1, stopped: "hang" }))).toContain("never finished");
  });
});

describe("caseName", () => {
  it("humanizes test names and drops generic ones", () => {
    expect(caseName("test_single_element[2]")).toBe("the single element case");
    expect(caseName("test_edge_cases")).toBe("the edge cases");
    expect(caseName("test_example_1")).toBeNull();
    expect(caseName("test_large_repeat_is_the_last_two_values")).toBe("a large input");
  });
  it("drops the function name every test in the run shares", () => {
    const all = ["test_length_of_lis_empty", "test_length_of_lis_single", "test_length_of_lis_large_sorted[1]"];
    const [first] = stripShared(["test_length_of_lis_empty"], all);
    expect(caseName(first ?? "")).toBe("the empty case");
    expect(stripShared(["test_a"], ["test_a"])).toEqual(["test_a"]);
    expect(stripShared(["test_two_sum"], ["test_two_sum", "test_two_sum"])).toEqual(["sum"]);
  });
  it("keeps large-input tests from hiding the function name", () => {
    const all = ["test_length_of_lis_empty", "test_length_of_lis_normal", "test_large_decreasing_blocks"];
    const out = stripShared(["test_length_of_lis_empty", "test_large_decreasing_blocks"], all);
    expect(out.map(caseName)).toEqual(["the empty case", "a large input"]);
    expect(resultNote({ ...facts({ kind: "miss", passed: 3, total: 5, reviewDays: 1 }), failing: out })).toBe("You passed 3 of 5 test cases but missed the empty case and one other test. Let's come back to it tomorrow and work through it again!");
  });
});

describe("nextReason", () => {
  it("steps up within the same technique", () => {
    expect(nextReason(next())).toBe("It's more sliding window, one step harder");
  });
  it("names a due review", () => {
    expect(nextReason(next({ kind: "review", overdueDays: 2 }))).toBe("It's a review that's 2 days overdue, and a clean pass keeps it on schedule");
  });
  it("calls out a weak or started topic, else a fresh one", () => {
    expect(nextReason(next({ technique: "Trees", weak: true }))).toBe("Trees is your weakest spot right now");
    expect(nextReason(next({ technique: "Trees", started: true }))).toBe("You've started this one before, so it's a chance to finish it");
    expect(nextReason(next({ technique: "Trees" }))).toBe("It moves you on to trees");
  });
  it("falls back with no technique", () => {
    expect(nextReason(next({ technique: null, currentTechnique: null }))).toBe("It's next in today's queue");
  });
});

describe("checklist changes", () => {
  const topic = (module: string, status: string, ready_by: string | null = null) => ({ module, title: module[0]?.toUpperCase() + module.slice(1), status, ready_by, from_leetcode: false });
  const prep = (topics: ReturnType<typeof topic>[]) => ({ days: [], prep: { company: "Meta", date: "2026-12-10", left: 9, planned: 4, topics } }) as unknown as Plan;
  it("names a topic that just became ready", () => {
    expect(planChange(prep([topic("graphs", "started"), topic("trees", "new")]), prep([topic("graphs", "ready"), topic("trees", "new")]), null)).toBe(
      "Graphs is ready now, which makes 1 of the 2 Meta topics ready",
    );
    expect(planChange(prep([topic("graphs", "started"), topic("trees", "ready")]), prep([topic("graphs", "ready"), topic("trees", "ready")]), null)).toBe(
      "Graphs is ready now, which means every topic Meta leans on is ready",
    );
  });
  it("says when a topic's solid date moves", () => {
    expect(planChange(prep([topic("graphs", "started", "2026-12-05")]), prep([topic("graphs", "started", "2026-12-02")]), null)).toBe("Graphs is now on track to be solid by Dec 2");
    expect(planChange(prep([topic("graphs", "started", "2026-12-02")]), prep([topic("graphs", "started", null)]), null)).toBe(
      "Graphs needs another pass, so the plan gives it more practice before your interview",
    );
  });
});

describe("planChange", () => {
  const t = (technique: string) => ({ kind: "new", technique });
  it("notices the technique moving up tomorrow", () => {
    expect(planChange(plan([[], [t("Trees")]]), plan([[], [t("Trees"), t("Sliding Window")]]), "Sliding Window")).toBe("We moved sliding window up in tomorrow's session");
  });
  it("notices fewer reviews this week, and stays silent when nothing changed", () => {
    const r = { kind: "review", technique: null };
    expect(planChange(plan([[], [r], [r]]), plan([[], [r], []]), null)).toBe("You need one fewer review this week");
    expect(planChange(plan([[], [r]]), plan([[], [r]]), null)).toBeNull();
    expect(planChange(null, plan([[]]), null)).toBeNull();
  });
});

describe("spacingNote", () => {
  it("says nothing when the gap is the usual one", () => {
    expect(spacingNote(1, "Sliding Window")).toBeNull();
  });
  it("names the topic when the learner keeps it", () => {
    expect(spacingNote(1.5, "Sliding Window")).toBe("You've been keeping your sliding window reviews clean, so this one waits longer than the usual gap");
  });
  it("names the topic when it slips", () => {
    expect(spacingNote(0.5, "Two Pointers")).toBe("Your two pointers reviews have been slipping, so this one comes back sooner than the usual gap");
  });
});

describe("unseen checks", () => {
  const playlists = [{ id: "001_google", title: "Google" }];
  const tech = { technique_title: "BFS On Grids", checked_with: "shortest-path-binary-matrix", company: null, at: "2026-12-20T18:00:00Z" };
  it("keeps a failed check calm", () => {
    expect(checkMissNote()).toBe("Not quite yet. You'll get another unseen one in a few days");
  });
  it("celebrates a passed check, with the company whose set the problem is on", () => {
    expect(masteredLine({ ...tech, company: "google" }, playlists)).toEqual({ title: "You've mastered BFS on grids!", line: "You proved it on an unseen problem from Google's set" });
    expect(masteredLine(tech, playlists)).toEqual({ title: "You've mastered BFS on grids!", line: "You proved it on a problem you'd never seen" });
    expect(masteredLine({ ...tech, company: "nowhere" }, playlists)).toEqual({ title: "You've mastered BFS on grids!", line: "You proved it on a problem you'd never seen" });
  });
  it("explains a mastery reached with no unseen problem left", () => {
    expect(masteredLine({ ...tech, checked_with: null }, playlists)).toEqual({ title: "You've mastered BFS on grids", line: "It's Strong, and you've worked through all of its problems" });
  });
});

describe("checklist changes with triage statuses", () => {
  const topic = (module: string, status: string) => ({ module, title: module[0]?.toUpperCase() + module.slice(1), status, ready_by: null, from_leetcode: false });
  const prep = (topics: ReturnType<typeof topic>[]) => ({ days: [], prep: { company: "Meta", date: "2026-12-10", left: 9, planned: 4, topics } }) as unknown as Plan;
  it("names a topic that just became mastered", () => {
    expect(planChange(prep([topic("graphs", "depth"), topic("trees", "warmup")]), prep([topic("graphs", "mastered"), topic("trees", "warmup")]), null)).toBe(
      "Graphs is ready now, which makes 1 of the 2 Meta topics ready",
    );
  });
});

describe("checkVerdict", () => {
  const moment = { technique_title: "BFS On Grids", checked_with: "grid-path", company: null, at: "2026-12-20T18:00:00Z" };
  it("takes mastery from the plan, whatever the finish", () => {
    expect(checkVerdict({ check: true, kind: "clean", problem: "grid-path", mastered: [moment] })).toEqual({ won: moment, missed: false });
    expect(checkVerdict({ check: true, kind: "hint", problem: "grid-path", mastered: [moment] }).won).toBe(moment);
  });
  it("reads any finish that isn't clean as a missed check", () => {
    for (const kind of ["hint", "slow", "over", "miss"] as const) expect(checkVerdict({ check: true, kind, problem: "grid-path", mastered: [] })).toEqual({ won: null, missed: true });
    expect(checkVerdict({ check: true, kind: "clean", problem: "grid-path", mastered: [] })).toEqual({ won: null, missed: false });
  });
  it("leaves an ordinary attempt alone", () => {
    expect(checkVerdict({ check: false, kind: "hint", problem: "grid-path", mastered: [moment] })).toEqual({ won: null, missed: false });
  });
});
