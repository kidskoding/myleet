import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { checkEvent, checkQuestions, giveaway, hasCheck, patternTechniques, roundLine } from "./pattern-check";
import { ROOT } from "./test-util";
import type { TrainerApi } from "./trainer";
import type { Catalog } from "./types";

const catalog = JSON.parse(readFileSync(join(ROOT, "public/data/catalog.json"), "utf8")) as Catalog;
const mod = (id: string) => catalog.modules.find((m) => m.id === id);

describe("pattern checks", () => {
  it("asks about different techniques of the module, with the answer among its own options", () => {
    const qs = checkQuestions(catalog, "sliding_window", { seed: 7 });
    expect(qs).toHaveLength(3);
    const m = mod("sliding_window");
    const titles = new Set(m?.techniques.map((t) => t.title));
    expect(new Set(qs.map((q) => q.technique)).size).toBe(3);
    for (const q of qs) {
      expect(q.options).toContain(q.answer);
      expect(new Set(q.options).size).toBe(q.options.length);
      expect(q.options.length).toBeGreaterThanOrEqual(3);
      expect(q.options.length).toBeLessThanOrEqual(4);
      for (const o of q.options) expect(titles.has(o)).toBe(true);
      const p = catalog.problems.find((x) => x.id === q.problem);
      expect(m?.techniques.find((t) => t.id === q.technique)?.problems).toContain(catalog.problems.indexOf(p as never));
    }
    expect(checkQuestions(catalog, "sliding_window", { seed: 7 })).toEqual(qs);
  });

  it("leads with the focus technique and prefers problems not started", () => {
    const m = mod("binary_search");
    const last = m?.techniques.at(-1)?.id ?? "";
    for (const seed of [1, 2, 3]) expect(checkQuestions(catalog, "binary_search", { seed, focus: last })[0]?.technique).toBe(last);
    const all = checkQuestions(catalog, "binary_search", { seed: 4 });
    const again = checkQuestions(catalog, "binary_search", { seed: 4, started: (id) => all.some((q) => q.problem === id) });
    expect(again.map((q) => q.technique)).toEqual(all.map((q) => q.technique));
    for (const q of again) expect(all.map((x) => x.problem)).not.toContain(q.problem);
  });

  it("covers every teaching module but the mixed one and leaves out non-pattern techniques", () => {
    for (const m of catalog.modules.filter((x) => !x.bank)) {
      if (m.id === "mixed_interview_practice") {
        expect(hasCheck(m)).toBe(false);
        continue;
      }
      expect(hasCheck(m), m.id).toBe(true);
      expect(patternTechniques(m).some((t) => /hards and extensions/i.test(t.title))).toBe(false);
      for (const seed of [1, 2, 3, 4, 5]) {
        const qs = checkQuestions(catalog, m.id, { seed });
        // A technique whose every title names it (the jump game family) is never asked.
        expect(qs.length, m.id).toBeGreaterThanOrEqual(2);
        for (const q of qs) {
          const p = catalog.problems.find((x) => x.id === q.problem);
          expect(giveaway(p?.title ?? "", q.answer, q.options), `${p?.title} for ${q.answer}`).toBe(false);
        }
      }
    }
  });

  it("spots titles that name the answer, unless every option shares the word", () => {
    expect(giveaway("Merge k Sorted Lists", "K-Way Merge", ["K-Way Merge", "Top-K", "Two Heaps"])).toBe(true);
    expect(giveaway("Reverse Linked List", "Reversal", ["Reversal", "Traversal", "Restructure"])).toBe(true);
    expect(giveaway("Search Insert Position", "Exact-Match Search", ["Exact-Match Search", "Boundary Search", "Search On Answer"])).toBe(false);
    expect(giveaway("Two Sum", "Hashing", ["Hashing", "Kadane", "Array Manipulation"])).toBe(false);
    expect(giveaway("Design HashMap", "Hashing", ["Hashing", "Kadane", "Array Manipulation"])).toBe(true);
  });

  it("says how a round went", () => {
    const a = (picked: string) => ({ problem: "p", answer: "A", picked });
    expect(roundLine([a("A"), a("A"), a("A")])).toBe("You spotted all 3 patterns");
    expect(roundLine([a("A"), a("B"), a("A")])).toBe("You spotted 2 of 3");
    expect(roundLine([a("B"), a("B"), a("B")])).toBe("You missed all 3 this time");
  });

  it("writes a right or missed line with the technique picked", () => {
    let seen: unknown = null;
    const t = { eventLine: (e: unknown) => ((seen = e), "line") } as unknown as TrainerApi;
    const q = { problem: "two-sum", technique: "hashing", answer: "Hashing", options: ["Hashing", "Kadane", "Array Manipulation"] };
    expect(checkEvent(t, q, "Kadane", 5)).toBe("line");
    expect(seen).toEqual({ kind: "pattern_check", problem: "two-sum", attempt: "", mode: "practice", data: { result: "missed", picked: "Kadane" }, now: 5 });
    checkEvent(t, q, "Hashing");
    expect((seen as { data: { result: string } }).data.result).toBe("right");
  });
});
