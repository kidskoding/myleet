import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { Ev } from "./attempts";
import { topicById, topicProblems } from "./diagnostic";
import { covers, diagnosticRead, DIAGNOSTIC_DAYS, findingOf, readFor, readForModule, showRead, sinceText, stepFor, topicOfItem } from "./skills-diagnostic";
import { ROOT } from "./test-util";
import type { Catalog, Item, Plan } from "./types";

const c = JSON.parse(readFileSync(join(ROOT, "public/data/catalog.json"), "utf8")) as Catalog;
const trees = topicById("trees")!;
const window = topicById("sliding-window")!;
const easy = (t = trees) => topicProblems(c, t, ["easy"]);
const medium = (t = trees) => topicProblems(c, t, ["medium"]);

const DAY = 86_400_000;
const T0 = Date.parse("2026-12-10T15:00:00Z");
const ev = (t: number, kind: string, problem: string, attempt: string, mode: string, data: Record<string, string> = {}): Ev => ({ t, kind, problem, attempt, mode, data });
const done = (t: number): Ev => ev(t, "placement_done", "", "", "placement");
/** One attempt that opens and then passes (or fails its submit) `mins` later. */
const run = (t: number, problem: string, mode: string, passed: boolean, mins = 5): Ev[] => {
  const id = `${problem}-${t}`;
  const end = t + mins * 60_000;
  return [
    ev(t, "opened", problem, id, mode),
    ...(passed ? [ev(end, "passed", problem, id, mode, { elapsed_ms: String(mins * 60_000) })] : [ev(end, "test_run", problem, id, mode, { passed: "1", total: "4" }), ev(end + 1000, "left", problem, id, mode)]),
  ];
};
const item = (topic: string, problem: string, outcome: Item["outcome"], level: Item["level"], module = "trees"): Item => ({ topic, problem, module, outcome, level });
const planWith = (problem: string, date = "2026-12-12"): Plan => ({ days: [{ date, sessions: [{ items: [{ problem }] }] }] }) as unknown as Plan;

describe("diagnostic read on Skills", () => {
  it("names the topic a result row came from, older runs included", () => {
    expect(topicOfItem({ topic: "tree dfs or bfs", module: "trees" }).id).toBe("trees");
    expect(topicOfItem({ topic: "sliding-window", module: "sliding_window" }).id).toBe("sliding-window");
    const old = topicOfItem({ topic: "arrays and hashing", module: "arrays_and_hashing" });
    expect(old).toMatchObject({ label: "Arrays and hashing", module: "arrays_and_hashing", techniques: [] });
    expect(covers(topicById("hashing")!, "arrays_and_hashing", "hashing")).toBe(true);
    expect(covers(topicById("hashing")!, "arrays_and_hashing", "prefix_sums")).toBe(false);
    expect(covers(trees, "trees", "anything")).toBe(true);
  });

  it("tells a coded problem from an answered one, with its minutes", () => {
    const p = medium(window)[0]!.id;
    const evs = [...run(T0 - 20 * 60_000, p, "placement", true, 9), done(T0)];
    expect(findingOf({ problem: p, outcome: "clean" }, evs, 0, T0)).toEqual({ source: "coded", grade: "clean", mins: 9 });
    expect(findingOf({ problem: "other", outcome: "spotted" }, evs, 0, T0)).toEqual({ source: "answered", grade: "clean" });
    // A run from an earlier diagnostic doesn't count for this one.
    expect(findingOf({ problem: p, outcome: "clean" }, evs, T0 - 10 * 60_000, T0).source).toBe("answered");
    const failed = [...run(T0 - 20 * 60_000, p, "placement", false), done(T0)];
    expect(findingOf({ problem: p, outcome: "failed" }, failed, 0, T0)).toEqual({ source: "coded", grade: "failed", mins: null });
  });

  it("puts gaps first and counts practice since, not before", () => {
    const e = easy()[0]!.id;
    const before = easy(window)[0]!.id;
    const evs = [...run(T0 - DAY, before, "practice", true), done(T0), ...run(T0 + DAY, e, "practice", true, 3), ...run(T0 + 2 * DAY, easy()[1]!.id, "practice", false)];
    const read = diagnosticRead(c, [item("sliding window", before, "clean", "strong", "sliding_window"), item("tree dfs or bfs", medium()[0]!.id, "failed", "start here")], evs, null)!;
    expect(read.at).toBe(T0);
    expect(read.topics.map((t) => t.level)).toEqual(["start here", "strong"]);
    expect(read.topics[0]!.since).toEqual({ attempts: 2, clean: 1 });
    expect(read.topics[1]!.since).toEqual({ attempts: 0, clean: 0 });
    expect(read.topics[0]!.text).toBe("You picked a different pattern, but this one needs a DFS or BFS walk over the tree");
    expect(diagnosticRead(c, [], evs, null)).toBeNull();
    expect(diagnosticRead(c, [item("tree dfs or bfs", "x", "failed", "start here")], [], null)).toBeNull();
  });

  it("steps: the plan's pick first, then a note, an easy one, a medium or a harder one", () => {
    const diag = easy()[0]!.id;
    const planned = medium()[2]!.id;
    expect(stepFor(c, trees, "shaky", diag, 0, new Set(), planWith(planned))).toMatchObject({ problem: planned, planned: "2026-12-12" });
    const note = stepFor(c, trees, "start here", diag, 0, new Set(), null)!;
    expect(note.kind).toBe("note");
    expect(note.href.startsWith("/notes/")).toBe(true);
    const warm = stepFor(c, trees, "start here", diag, 1, new Set(), null)!;
    expect(warm).toMatchObject({ kind: "problem", planned: null });
    expect(c.problems.find((p) => p.id === warm.problem)?.difficulty).toBe("easy");
    expect(warm.problem).not.toBe(diag);
    const tried = new Set([easy()[1]!.id]);
    expect(stepFor(c, trees, "shaky", diag, 0, tried, null)!.problem).toBe(easy()[2]!.id);
    expect(c.problems.find((p) => p.id === stepFor(c, trees, "spotted", diag, 0, new Set(), null)!.problem)?.difficulty).toBe("medium");
    expect(c.problems.find((p) => p.id === stepFor(c, trees, "strong", diag, 0, new Set(), null)!.problem)?.difficulty).toBe("medium");
    expect(c.problems.find((p) => p.id === stepFor(c, trees, "strong", medium()[0]!.id, 0, new Set(), null)!.problem)?.difficulty).toBe("hard");
    // With every easy one tried, a shaky pattern moves up a level rather than claiming nothing is left.
    const up = stepFor(c, trees, "shaky", diag, 0, new Set(easy().map((p) => p.id)), null)!;
    expect(c.problems.find((p) => p.id === up.problem)?.difficulty).toBe("medium");
    expect(up.reason).toBe("You haven't tried this one yet, and it keeps building the pattern");
  });

  it("calls a spotted answer answered, even when an abandoned run coded the same problem", () => {
    const p = medium(window)[0]!.id;
    const evs = [...run(T0 - 20 * 60_000, p, "placement", true, 9), done(T0)];
    expect(findingOf({ problem: p, outcome: "spotted" }, evs, 0, T0).source).toBe("answered");
  });

  it("counts practice from older events with no mode, and leaves out imported solves", () => {
    const e = easy()[0]!.id;
    const evs = [done(T0), ...run(T0 + DAY, e, "", true, 3), ...run(T0 + 2 * DAY, e, "leetcode", true, 3)];
    const read = diagnosticRead(c, [item("tree dfs or bfs", medium()[0]!.id, "failed", "start here")], evs, null)!;
    expect(read.topics[0]!.since).toEqual({ attempts: 1, clean: 1 });
  });

  it("finds the read for a technique and a map row", () => {
    const read = diagnosticRead(c, [item("hash map or set", easy(topicById("hashing")!)[0]!.id, "hinted", "shaky", "arrays_and_hashing")], [done(T0)], null);
    expect(readFor(read, { module: "arrays_and_hashing", technique: "hashing" })?.level).toBe("shaky");
    expect(readFor(read, { module: "arrays_and_hashing", technique: "prefix_sums" })).toBeUndefined();
    expect(readForModule(read, "arrays_and_hashing")?.level).toBe("shaky");
  });

  it("shows while practice is thin, or while the diagnostic is recent", () => {
    const read = { at: T0, topics: [] };
    expect(showRead(read, false, T0 + DIAGNOSTIC_DAYS * DAY)).toBe(true);
    expect(showRead(read, false, T0 + (DIAGNOSTIC_DAYS + 1) * DAY)).toBe(false);
    expect(showRead(read, true, T0 + 400 * DAY)).toBe(true);
    expect(showRead(null, true, T0)).toBe(false);
  });

  it("says how practice went since in a full sentence", () => {
    expect(sinceText({ attempts: 0, clean: 0 })).toBe("");
    expect(sinceText({ attempts: 1, clean: 1 })).toBe("You've practiced it once since, and it went cleanly");
    expect(sinceText({ attempts: 1, clean: 0 })).toBe("You've practiced it once since, without a clean pass yet");
    expect(sinceText({ attempts: 2, clean: 0 })).toBe("You've practiced it twice since, with no clean pass yet");
    expect(sinceText({ attempts: 5, clean: 1 })).toBe("You've practiced it 5 times since, with 1 clean pass");
    expect(sinceText({ attempts: 5, clean: 3 })).toBe("You've practiced it 5 times since, with 3 clean passes");
  });
});
