import { describe, expect, it } from "vitest";
import { currentSection, findList, listEntries, listProgress, nextInList } from "./study-lists";
import type { Catalog, State, StudyList } from "./types";

const st = (p: Partial<State>): State => ({
  status: "learning", rung: 0, due_ms: null, last_ms: 1, first_ms: 1, attempts: 1, clean_passes: 1, fails: 0, hint_attempts: 0, best_secs: 60, ...p,
});

const prob = (id: string) =>
  ({ id, title: id, difficulty: "easy", url: `https://leetcode.com/problems/${id}/`, leetcode: 1, hints: [], key_idea: "", say_aloud: [], time_target_secs: 1500, number: 1, module: 0, technique: 0, has_solution: true, dir: "" }) as const;

const list: StudyList = {
  id: "001_neetcode-150",
  title: "NeetCode 150",
  credit: "NeetCode",
  source: "https://neetcode.io/practice",
  about: "",
  sections: [
    { title: "Arrays & Hashing", entries: [{ title: "a", url: "", problem: 0 }, { title: "b", url: "", problem: 1 }] },
    { title: "Stack", entries: [{ title: "c", url: "", problem: 2 }] },
  ],
};

const cat = {
  guide: [],
  modules: [{ id: "m", title: "M", description: "", number: 1, bank: false, dir: "", notes: [], techniques: [{ id: "t", title: "T", number: 1, note: null, problems: [0, 1, 2] }] }],
  problems: [prob("a"), prob("b"), prob("c")],
  playlists: [],
  lists: [list],
} as unknown as Catalog;

describe("study lists", () => {
  it("finds a list by its slug, and nothing in a catalog without lists", () => {
    expect(findList(cat, "neetcode-150")?.title).toBe("NeetCode 150");
    expect(findList(cat, "blind-75")).toBeUndefined();
    expect(findList({ ...cat, lists: [] }, "neetcode-150")).toBeUndefined();
    expect(listEntries(list).map((e) => e.title)).toEqual(["a", "b", "c"]);
  });

  it("counts readiness for the whole list and for each section", () => {
    const states = { a: st({ status: "mastered", rung: 4 }), b: st({ status: "learning", rung: 1 }) };
    const p = listProgress(list, cat, states, new Set(["b"]), 0);
    expect(p.all).toMatchObject({ tracked: 3, ready: 2, mastered: 1, unseen: 1 });
    expect(p.sections.map((s) => [s.title, s.r.ready, s.r.tracked])).toEqual([
      ["Arrays & Hashing", 2, 2],
      ["Stack", 0, 1],
    ]);
    expect(currentSection(p)).toBe(1);
  });

  it("picks the first problem in list order that isn't ready", () => {
    expect(nextInList(list, cat, {}, new Set())).toBe("a");
    // A started problem with a failed last attempt is still next, ahead of untouched ones.
    expect(nextInList(list, cat, { a: st({ status: "mastered", rung: 4 }), b: st({ rung: 1 }) }, new Set())).toBe("b");
    const done = { a: st({ status: "mastered", rung: 4 }), b: st({ status: "mastered", rung: 4 }), c: st({ status: "mastered", rung: 4 }) };
    expect(nextInList(list, cat, done, new Set())).toBeNull();
    expect(currentSection(listProgress(list, cat, done, new Set(), 0))).toBeNull();
  });
});
