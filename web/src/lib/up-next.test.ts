import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { clip, lede, noteExample } from "./note-example";
import { ROOT } from "./test-util";
import type { Catalog, Plan, PlanItem } from "./types";
import { upNext } from "./up-next";

const NOTES = join(ROOT, "public/data/notes");
const catalog = JSON.parse(readFileSync(join(ROOT, "public/data/catalog.json"), "utf8")) as Catalog;
const sw = catalog.modules.find((m) => m.id.includes("sliding_window"));
const variable = sw?.techniques.find((t) => t.note?.includes("variable"));

const item = (over: Partial<PlanItem>): PlanItem => ({ kind: "new", tag: "new", problem: null, title: "", technique: null, minutes: 20, reason: "", ...over });
const plan = (items: PlanItem[]): Plan => ({ days: [{ date: "2026-12-18", weekday: "fri", rest: false, minutes: 60, sessions: [{ id: "s", start_ms: 0, end_ms: 0, minutes: 60, title: "", items }], cap: 60, off: false, windows: [] }] }) as unknown as Plan;

describe("upNext", () => {
  it("takes the plan's next note, its reason and the problems after it", () => {
    const first = catalog.problems[variable?.problems[0] ?? 0]?.id ?? null;
    const up = upNext({
      catalog,
      plan: plan([item({ kind: "note", tag: "weak", note: variable?.note ?? "", reason: "You haven't practiced variable window yet." }), item({ problem: first })]),
      next: null,
      reads: {},
      signedIn: true,
    });
    expect(up?.note.path).toBe(variable?.note);
    expect(up?.module?.id).toBe(sw?.id);
    expect(up?.reason).toBe("You haven't practiced variable window yet");
    expect(up?.then).toEqual([first]);
    expect(up).toMatchObject({ source: "plan", date: "2026-12-18", tag: "weak" });
  });

  it("skips a planned note that's already read", () => {
    const reads = { [variable?.note ?? ""]: { pct: 1, read: true, at: 0 } };
    const up = upNext({ catalog, plan: plan([item({ kind: "note", note: variable?.note ?? "" })]), next: null, reads, signedIn: true });
    expect(up?.source).not.toBe("plan");
  });

  it("brings back a read note when the plan says to re-read it", () => {
    const reads = { [variable?.note ?? ""]: { pct: 1, read: true, at: 0 } };
    const reason = "In a pattern check you picked fixed window for Fruit Into Baskets, but it's a variable window problem, so the note is worth a read before the next one";
    const up = upNext({ catalog, plan: plan([item({ kind: "note", tag: "progress", title: "Re-read: Variable Window", note: variable?.note ?? "", reason })]), next: null, reads, signedIn: true });
    expect(up?.source).toBe("plan");
    expect(up?.reread).toBe(true);
    expect(up?.tag).toBe("weak");
    expect(up?.pct).toBe(0);
    expect(up?.reason).toBe(reason);
  });

  it("falls back to the note behind today's first problem, with the technique's unstarted problems", () => {
    const ids = (variable?.problems ?? []).map((n) => catalog.problems[n]?.id ?? "");
    const up = upNext({ catalog, plan: null, next: ids[1] ?? null, reads: {}, signedIn: true, started: (id) => id === ids[0] });
    expect(up?.source).toBe("next");
    expect(up?.reason).toContain("uses variable window");
    expect(up?.then).toEqual(ids.slice(1, 4));
  });

  it("starts a learner with no history at the start-here notes, not their first problem", () => {
    const up = upNext({ catalog, plan: null, next: catalog.problems[0]?.id ?? null, reads: {}, signedIn: true, fresh: true });
    expect(up?.note).toEqual(catalog.guide[0]);
  });

  it("starts a guest at the first start-here note", () => {
    const up = upNext({ catalog, plan: null, next: null, reads: {}, signedIn: false });
    expect(up?.note).toEqual(catalog.guide[0]);
    expect(up?.reason).toMatch(/^New to coding interviews\?/);
  });

  it("walks the book in order once the start-here notes are read", () => {
    const reads = Object.fromEntries(catalog.guide.map((g) => [g.path, { pct: 1, read: true, at: 0 }]));
    const up = upNext({ catalog, plan: null, next: null, reads, signedIn: true });
    expect(up?.note).toEqual(catalog.modules[0]?.notes[0]);
  });
});

describe("noteExample", () => {
  it("picks a short runnable function and keeps the blocks above it", () => {
    const md = "# T\n\nFirst para line one\nline two.\n\n## A\n\n```python\nx = 1\n```\n\n```python\ndef f(a):\n    s = 0\n    for v in a:\n        s += v\n    return s\n\nassert f([1, 2]) == 3\n```\n\n## B section\n";
    const e = noteExample(md);
    expect(e.lede).toBe("First para line one line two.");
    expect(e.code?.startsWith("def f(a):")).toBe(true);
    expect(e.before).toEqual(["x = 1"]);
    expect(e.lines).toHaveLength(7);
    expect(e.headings).toEqual(["A", "B section"]);
  });

  it("cuts the lede at a sentence, never mid-word", () => {
    expect(clip("One two. Three four five. Six.", 12)).toBe("One two.");
    expect(clip("A very long single sentence without a stop", 5)).toBe("A very long single sentence without a stop");
    expect(lede("# T\n\nSee [the window](x.md) and `nums`.\n")).toBe("See the window and nums.");
    expect(clip('They scan again. "Seen it?", "Where?" are lookups. Next one.', 50)).toBe('They scan again. "Seen it?", "Where?" are lookups.');
  });

  it("finds an example in every module note that has a runnable block", () => {
    const files: string[] = [];
    const walk = (d: string) => {
      for (const f of readdirSync(d)) {
        const p = join(d, f);
        if (statSync(p).isDirectory()) walk(p);
        else if (f.endsWith(".md")) files.push(p);
      }
    };
    walk(join(NOTES, "curriculum"));
    expect(files.length).toBeGreaterThan(50);
    for (const f of files) {
      const md = readFileSync(f, "utf8");
      const e = noteExample(md);
      expect(e.lede, f).not.toBe("");
      if (/```python\n[\s\S]*?^\s*assert\b/m.test(md)) expect(e.code, f).not.toBeNull();
    }
  });
});
