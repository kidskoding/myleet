import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { currentStep, lessonPath, pathLine, type LessonInput } from "./lesson-path";
import { ROOT } from "./test-util";
import type { Catalog, State } from "./types";

const catalog = JSON.parse(readFileSync(join(ROOT, "public/data/catalog.json"), "utf8")) as Catalog;
const module = catalog.modules.find((m) => m.id === "sliding_window")!;
const technique = module.techniques.find((t) => t.note && t.problems.length > 2)!;
const ids = technique.problems.map((i) => catalog.problems[i]!.id);
const note = technique.note!;

const st = (status: State["status"], rung: number): State => ({ status, rung, due_ms: null, last_ms: null, first_ms: null, attempts: 1, clean_passes: 0, fails: 0, hint_attempts: 0, best_secs: null });
const base = (o: Partial<LessonInput> = {}): LessonInput => ({ catalog, module, technique, states: {}, reads: {}, minutes: { [note]: 12 }, check: null, checkable: true, now: 1000, ...o });
const read = { [note]: { pct: 1, read: true, at: 1 } };
const noteTitle = catalog.modules.flatMap((m) => m.notes).find((n) => n.path === note)!.title;
const first = catalog.problems[technique.problems[0]!]!;
const states = (n: number) => Object.fromEntries(ids.slice(0, n).map((id) => [id, st("learning", 1)]));

describe("lesson path", () => {
  it("starts a new learner on the note, with the rest still to come", () => {
    const s = lessonPath(base());
    expect(s.map((x) => x.kind)).toEqual(["note", "check", "warmup", "core"]);
    expect(s.map((x) => x.state)).toEqual(["current", "todo", "todo", "todo"]);
    expect(s[0]?.detail).toBe(`${noteTitle}, 12 min`);
    expect(s[1]?.detail).toBe("You haven't tried it yet");
    expect(s[2]?.detail).toMatch(/^(Easy|Medium|Hard), \d+ min$/);
    expect(s[2]?.detail.startsWith(first.difficulty.charAt(0).toUpperCase())).toBe(true);
    expect(s[3]?.detail).toBe(`${ids.length - 1} problems`);
    expect(pathLine(s)).toBe("Next: read the note");
  });

  it("moves on once the note is read and the pattern spotted", () => {
    const s = lessonPath(base({ reads: read, check: { right: 1, missed: 0, open: false } }));
    expect(s.map((x) => x.state)).toEqual(["done", "done", "current", "todo"]);
    expect(s[1]?.detail).toBe("You spotted it in 1 check");
    expect(s[1]?.href).toBe(`/learn/${module.number.toString().padStart(2, "0")}-${module.id.replace(/_/g, "-")}?check=${technique.id}#check`);
  });

  it("sends a missed pattern back to the note, even when it was read", () => {
    const s = lessonPath(base({ reads: read, check: { right: 2, missed: 1, open: true }, states: states(3) }));
    expect(s[0]).toMatchObject({ state: "current", label: "Read the note again", missed: true, detail: "You missed this pattern, so read it again" });
    expect(s[1]).toMatchObject({ state: "todo", missed: true, detail: "You missed it last time" });
    expect(currentStep(s)?.kind).toBe("note");
  });

  it("counts core problems passed and points at the first one left", () => {
    const s = lessonPath(base({ reads: read, check: { right: 1, missed: 0, open: false }, states: states(3) }));
    expect(s[2]?.state).toBe("done");
    expect(s[3]).toMatchObject({ state: "current", detail: `2 of ${ids.length - 1} passed`, href: `/p/${ids[3]}`, count: { passed: 2, total: ids.length - 1, due: 0 } });
  });

  it("keeps core problems open while a review is due, and points at it", () => {
    const due = { ...states(ids.length), [ids[2]!]: { ...st("reviewing", 2), due_ms: 500 } };
    const s = lessonPath(base({ reads: read, check: { right: 1, missed: 0, open: false }, states: due }));
    expect(s[3]).toMatchObject({ state: "current", detail: `${ids.length - 1} of ${ids.length - 1} passed, 1 due for review`, href: `/p/${ids[2]}` });
    // A due warm-up is the warm-up's review, not one of the core problems'.
    const warm = lessonPath(base({ reads: read, check: { right: 1, missed: 0, open: false }, states: { ...states(ids.length), [ids[0]!]: { ...st("reviewing", 2), due_ms: 500 } } }));
    expect(warm[2]).toMatchObject({ state: "current", detail: "Due for review" });
    expect(warm[3]).toMatchObject({ state: "done", detail: `${ids.length - 1} of ${ids.length - 1} passed` });
    // With the note unread, the due review still comes before it.
    const unread = lessonPath(base({ check: { right: 1, missed: 0, open: false }, states: due }));
    expect(currentStep(unread)?.kind).toBe("core");
  });

  it("doesn't send a learner who passed every problem back to an unread note", () => {
    const s = lessonPath(base({ check: { right: 1, missed: 0, open: false }, states: states(ids.length) }));
    expect(s.map((x) => x.state)).toEqual(["todo", "done", "done", "done"]);
    expect(currentStep(s)).toBeNull();
    expect(pathLine(s)).toBe("You've passed every problem");
    // A missed check still sends them back.
    const back = lessonPath(base({ check: { right: 1, missed: 1, open: true }, states: states(ids.length) }));
    expect(currentStep(back)?.kind).toBe("note");
  });

  it("marks nothing done or current for a guest", () => {
    const s = lessonPath(base({ guest: true, reads: read, states: states(2) }));
    expect(s.every((x) => x.state === "todo")).toBe(true);
  });

  it("is done when every step is", () => {
    const s = lessonPath(base({ reads: read, check: { right: 1, missed: 0, open: false }, states: states(ids.length) }));
    expect(currentStep(s)).toBeNull();
    expect(pathLine(s)).toBe("You've done every step");
  });

  it("leaves out a check the module can't ask and a note the technique doesn't have", () => {
    const s = lessonPath(base({ checkable: false, technique: { ...technique, note: null } }));
    expect(s.map((x) => x.kind)).toEqual(["warmup", "core"]);
    expect(s[0]?.state).toBe("current");
  });

  it("shows how far a started note got", () => {
    const s = lessonPath(base({ reads: { [note]: { pct: 0.4, read: false, at: 1 } } }));
    expect(s[0]?.detail).toBe(`${noteTitle}, 40% read`);
  });
});
