import { describe, expect, it } from "vitest";
import { parseEvents } from "./attempts";
import { dropShared, entryState, focusOrder, lastCleanSet, leans, leanText, perDay, readiness, topicReadiness, upcomingByCompany, type Lean } from "./companies";
import type { Catalog, Playlist, Skill, State } from "./types";

const st = (p: Partial<State>): State => ({
  status: "learning", rung: 0, due_ms: null, last_ms: 1, first_ms: 1, attempts: 1, clean_passes: 1, fails: 0, hint_attempts: 0, best_secs: 60, ...p,
});

const prob = (id: string, module: number, technique: number) =>
  ({ id, title: id, difficulty: "medium", url: `https://leetcode.com/problems/${id}/`, leetcode: 1, hints: [], key_idea: "", say_aloud: [], time_target_secs: 600, number: 1, module, technique, has_solution: true, dir: "" }) as const;

const cat = {
  guide: [],
  modules: [
    { id: "graphs", title: "Graphs", description: "", number: 10, bank: false, dir: "", notes: [], techniques: [{ id: "bfs", title: "Grid BFS", number: 1, note: null, problems: [0, 1, 2] }, { id: "topo", title: "Topological Sort", number: 2, note: null, problems: [3] }] },
    { id: "bank", title: "Bank", description: "", number: 99, bank: true, dir: "", notes: [], techniques: [{ id: "x", title: "X", number: 1, note: null, problems: [4] }] },
  ],
  problems: [prob("a", 0, 0), prob("b", 0, 0), prob("c", 0, 0), prob("d", 0, 1), prob("e", 1, 0)],
  playlists: [],
} as unknown as Catalog;

const set: Playlist = {
  id: "001_google",
  title: "Google",
  group: "Big Tech",
  focus: "",
  entries: [
    { title: "a", url: "", problem: 0 },
    { title: "b", url: "", problem: 1 },
    { title: "c", url: "", problem: 2 },
    { title: "d", url: "", problem: 3 },
    { title: "e", url: "", problem: 4 },
    { title: "z", url: "https://leetcode.com/problems/z/", problem: null },
  ],
};

const line = (t: string, kind: string, problem: string, attempt: string, data?: Record<string, string>) =>
  JSON.stringify({ t, kind, problem, attempt, mode: "practice", ...(data ? { data } : {}) });

describe("companies", () => {
  it("counts a clean latest finish as ready, a hinted one as climbing", () => {
    const ev = parseEvents(
      [
        line("2026-11-01T10:00:00Z", "opened", "a", "1"),
        line("2026-11-01T10:05:00Z", "passed", "a", "1", { elapsed_ms: "300000" }),
        line("2026-11-02T10:00:00Z", "opened", "b", "2"),
        line("2026-11-02T10:01:00Z", "hint_revealed", "b", "2"),
        line("2026-11-02T10:05:00Z", "passed", "b", "2", { elapsed_ms: "300000" }),
      ].join("\n"),
    );
    const clean = lastCleanSet(ev, () => 600);
    expect([...clean]).toEqual(["a"]);
    expect(entryState(st({ rung: 0 }), true)).toBe("ready");
    expect(entryState(st({ rung: 0 }), false)).toBe("climbing");
    expect(entryState(st({ status: "mastered", rung: 4 }), false)).toBe("ready");
  });

  it("sums readiness and leaves untracked entries out", () => {
    const states = { a: st({ status: "mastered", rung: 4 }), b: st({ rung: 1, due_ms: 5 }), d: st({ rung: -1 }) };
    const r = readiness(set, cat, states, new Set(), 10);
    expect(r).toEqual({ tracked: 5, untracked: 1, ready: 1, mastered: 1, climbing: 1, started: 1, unseen: 2, due: 1 });
  });

  it("ranks the techniques the set leans on and labels them", () => {
    const states = { a: st({ status: "mastered", rung: 4 }), b: st({ status: "mastered", rung: 4 }) };
    const l = leans(set, cat, states, new Set());
    expect(l.map((x) => [x.title, x.count, leanText(x.status)])).toEqual([
      ["Grid BFS", 3, "Ready"],
      ["Topological Sort", 1, "Not started on 1"],
      ["X", 1, "Not started on 1"],
    ]);
  });

  it("includes bank problems and keeps technique totals consistent with readiness", () => {
    const states = { e: st({ status: "mastered", rung: 4 }) };
    const rows = leans(set, cat, states, new Set());
    const total = readiness(set, cat, states, new Set(), 10);
    expect(rows.reduce((n, row) => n + row.count, 0)).toBe(total.tracked);
    expect(rows.reduce((n, row) => n + row.ready, 0)).toBe(total.ready);
    expect(rows.find((row) => row.module === "bank")?.ready).toBe(1);
  });

  it("paces the rest of the set to the date", () => {
    expect(perDay(36, 23)).toBe(2);
    expect(perDay(36, null)).toBeNull();
    expect(perDay(0, 5)).toBe(1);
  });
});

describe("focusOrder", () => {
  const lean = (technique: string, count: number): Lean => ({ module: "m", technique, title: technique, count, ready: 0, mastery: null, status: { kind: "building" } });
  const sk = (technique: string, o: Partial<Skill>): Skill => ({ module: "m", technique, need: 0.5, weak: false, weak_spot: false, seen: 4, level: "building", ...o }) as Skill;
  it("puts what you need most and the company uses most first, strong topics last", () => {
    const order = focusOrder(
      [lean("graphs", 9), lean("hashing", 9), lean("dp", 3), lean("trees", 6)],
      [sk("graphs", { need: 0.9, weak: true, weak_spot: true }), sk("hashing", { need: 0.1, level: "strong" }), sk("dp", { need: 0.6 })],
    );
    expect(order.map((f) => [f.technique, f.tag])).toEqual([
      ["graphs", "weak"],
      ["trees", "new"],
      ["dp", "building"],
      ["hashing", "strong"],
    ]);
  });
});

describe("topicReadiness", () => {
  const sk = (technique: string, level: Skill["level"], attempts = 3) => ({ module: "graphs", technique, level, evidence: { attempts } }) as unknown as Skill;

  it("counts a topic ready only when every technique the set uses there is solid", () => {
    expect(topicReadiness(set, cat, [sk("bfs", "strong"), sk("topo", "building")])).toEqual({ ready: 0, total: 1 });
    expect(topicReadiness(set, cat, [sk("bfs", "strong"), sk("topo", "solid")])).toEqual({ ready: 1, total: 1 });
  });

  it("counts topics from the catalog with no history, and trusts plenty of LeetCode solves before any practice", () => {
    expect(topicReadiness(set, cat, [])).toEqual({ ready: 0, total: 1 });
    expect(topicReadiness(set, cat, [], { graphs: 25 })).toEqual({ ready: 1, total: 1 });
    expect(topicReadiness(set, cat, [sk("bfs", "new", 0), sk("topo", "new", 0)], { graphs: 25 })).toEqual({ ready: 1, total: 1 });
    expect(topicReadiness(set, cat, [sk("bfs", "new", 0), sk("topo", "new", 0)], { graphs: 24 })).toEqual({ ready: 0, total: 1 });
  });
});

describe("upcomingByCompany", () => {
  it("lists each company's next interview, soonest first, without past or unnamed ones", () => {
    const ivs = [
      { date: "2026-01-20", company: "meta" },
      { date: "2026-01-11", company: "google" },
      { date: "2026-01-04", company: "airbnb" },
      { date: "2026-01-02", company: "stripe" },
      { date: "2026-01-06", company: null },
      { date: "2026-01-15", company: "airbnb" },
    ];
    expect(upcomingByCompany(ivs, "2026-01-04").map((i) => `${i.company} ${i.date}`)).toEqual(["airbnb 2026-01-04", "google 2026-01-11", "meta 2026-01-20"]);
    expect(upcomingByCompany(ivs, "2026-02-01")).toEqual([]);
  });
});

describe("dropShared", () => {
  it("drops the sentences two reasons share, and any the caller skips", () => {
    const pace = "Medium problems usually take you about 19 minutes.";
    const list = "It's on the Google list, and your interview is in 19 days.";
    expect(
      dropShared([`This is your first sequence DP problem. ${pace} ${list}`, `Your search on answer is in good shape. ${pace} ${list}`, `You first solved this 11 days ago. ${list}`]),
    ).toEqual(["This is your first sequence DP problem", "Your search on answer is in good shape", "You first solved this 11 days ago"]);
    expect(dropShared([`One. ${list}`], (s) => s.startsWith("It's on the Google list"))).toEqual(["One"]);
  });

  it("keeps a reason's first sentence when every sentence would go", () => {
    expect(dropShared(["Same here.", "Same here."])).toEqual(["Same here", "Same here"]);
  });
});
