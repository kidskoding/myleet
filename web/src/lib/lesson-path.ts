// A technique on a module page as a short lesson: read its note, spot the pattern, warm up on
// its first problem, then work through the rest. Each step is done, current (the first one
// that isn't done) or still to come. A pattern-check miss nothing has fixed yet sends the
// learner back to the note, the same way the plan does (crates/core skills.rs). Pure.
import type { ReadState } from "./annotations";
import { isDue, pstatus } from "./learn";
import { moduleHref, noteHref, problemHref } from "./routes";
import type { Catalog, Module, State, Technique } from "./types";

export type StepKind = "note" | "check" | "warmup" | "core";
export type StepState = "done" | "current" | "todo";

export interface Step {
  kind: StepKind;
  state: StepState;
  label: string;
  /** One short line under the label: the note and its minutes, a difficulty, a count. */
  detail: string;
  href: string;
  /** The step is back because of a pattern-check miss. */
  missed: boolean;
  /** Core problems: passed, out of, and due for review now. */
  count?: { passed: number; total: number; due: number };
}

export interface CheckRecord {
  right: number;
  missed: number;
  /** A miss nothing has fixed yet: no right answer and no pass since. */
  open: boolean;
}

export interface LessonInput {
  catalog: Catalog;
  module: Module;
  technique: Technique;
  states: Record<string, State>;
  reads: Record<string, ReadState>;
  minutes: Record<string, number>;
  check: CheckRecord | null;
  /** The module's pattern check can ask about this technique. */
  checkable: boolean;
  now: number;
  /** Signed out, nothing is kept, so no step is done or current. */
  guest?: boolean;
}

type Draft = Omit<Step, "state"> & { done: boolean; skippable?: boolean };

const passed = (st: State | undefined) => {
  const s = pstatus(st);
  return s === "climbing" || s === "mastered";
};

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export function lessonPath(i: LessonInput): Step[] {
  const { catalog: c, technique: t } = i;
  const ids = t.problems.map((n) => c.problems[n]?.id).filter((id): id is string => !!id);
  const miss = !!i.check?.open;
  const steps: Draft[] = [];

  if (t.note) {
    const r = i.reads[t.note];
    const title = c.modules.flatMap((m) => m.notes).find((n) => n.path === t.note)?.title ?? "";
    const mins = i.minutes[t.note];
    const detail = miss && r?.read
      ? "You missed this pattern, so read it again"
      : r && !r.read && r.pct > 0.02
        ? `${title}, ${Math.round(r.pct * 100)}% read`
        : [title, mins ? `${mins} min` : ""].filter(Boolean).join(", ");
    // Unread but every problem passed: the note is still there, but it isn't the next step.
    steps.push({ kind: "note", label: miss && r?.read ? "Read the note again" : "Read the note", detail, href: noteHref(t.note), missed: miss && !!r?.read, done: !!r?.read && !miss, skippable: !miss });
  }

  if (i.checkable) {
    const ch = i.check;
    const done = !!ch && ch.right > 0 && !ch.open;
    const detail = ch?.open ? "You missed it last time" : done ? `You spotted it in ${plural(ch.right, "check")}` : "You haven't tried it yet";
    steps.push({ kind: "check", label: "Spot the pattern", detail, href: `${moduleHref(i.module)}?check=${encodeURIComponent(t.id)}#check`, missed: !!ch?.open, done });
  }

  const first = ids[0];
  if (first) {
    const p = c.problems[t.problems[0] ?? -1];
    const due = isDue(i.states[first], i.now);
    const detail = due ? "Due for review" : p ? `${cap(p.difficulty)}, ${Math.round(p.time_target_secs / 60)} min` : "";
    steps.push({ kind: "warmup", label: "Warm up", detail, href: problemHref(first), missed: false, done: passed(i.states[first]) && !due });
  }

  const rest = ids.slice(1);
  if (rest.length) {
    const ok = rest.filter((id) => passed(i.states[id])).length;
    const due = rest.filter((id) => isDue(i.states[id], i.now));
    const next = due[0] ?? rest.find((id) => !passed(i.states[id])) ?? (rest[0] as string);
    const detail = !ok ? plural(rest.length, "problem") : due.length ? `${ok} of ${rest.length} passed, ${due.length} due for review` : `${ok} of ${rest.length} passed`;
    steps.push({ kind: "core", label: "Core problems", detail, href: problemHref(next), missed: false, done: ok === rest.length && !due.length, count: { passed: ok, total: rest.length, due: due.length } });
  }

  if (i.guest) return steps.map(({ done: _d, skippable: _s, ...s }) => ({ ...s, state: "todo" }));
  // A learner who has passed every problem isn't sent back to an unread note.
  const solved = steps.filter((s) => s.kind === "warmup" || s.kind === "core").every((s) => (s.count ? s.count.passed === s.count.total : s.done));
  const counts = (s: Draft) => s.done || (solved && !!s.skippable);
  const at = steps.findIndex((s) => !counts(s));
  return steps.map(({ done, skippable: _s, ...s }, k) => ({ ...s, state: done ? "done" : k === at ? "current" : "todo" }));
}

/** The step to take next, or null when nothing is left to do. */
export const currentStep = (steps: Step[]): Step | null => steps.find((s) => s.state === "current") ?? null;

/** "Next: spot the pattern", for a collapsed technique row. */
export function pathLine(steps: Step[]): string {
  const cur = currentStep(steps);
  if (!steps.length) return "";
  if (cur) return `Next: ${cur.label.charAt(0).toLowerCase()}${cur.label.slice(1)}`;
  return steps.every((s) => s.state === "done") ? "You've done every step" : "You've passed every problem";
}
