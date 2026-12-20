// Pure pieces of the Today screen: copy, tags, the time budget and the week strip.
import type { TagKind } from "./ui/bits";
import { RUNG_DAYS } from "./ui/ladder";
import { addDays, localDay } from "./streak";
import type { Plan, PlanItem, State, TodayEntry } from "./types";

/** Late at night "Welcome back" stands in for a time of day, but only for someone who has been here before. */
export function greeting(now: Date, name?: string | null, returning = true): string {
  const h = now.getHours();
  const who = name ? `, ${name}` : "";
  if (h >= 23 || h < 4) return returning ? `Welcome back${who}!` : `Hello${who}!`;
  if (h < 12) return `Good morning${who}!`;
  if (h < 17) return `Good afternoon${who}!`;
  return `Good evening${who}!`;
}

export function dueLabel(overdueDays: number): string {
  if (overdueDays <= 0) return "due today";
  if (overdueDays === 1) return "due yesterday";
  return `due ${overdueDays} days ago`;
}

const REASONS: Record<string, [TagKind, string]> = {
  "weak spot": ["weak", "Weak spot"],
  "in progress": ["progress", "In progress"],
  "new topic": ["new", "New topic"],
  "keep sharp": ["sharp", "Keep sharp"],
  "cold redo": ["sharp", "Cold redo"],
  "interview mix": ["sharp", "Interview mix"],
};

/** Every row says which rule put it on the list. */
export function reasonTag(e: Pick<TodayEntry, "kind" | "reason" | "overdue_days">, long = false): [TagKind, string] {
  if (e.kind === "review") return ["due", long ? `Review, ${dueLabel(e.overdue_days)}` : "Review"];
  return REASONS[e.reason ?? ""] ?? (e.kind === "practice" ? ["sharp", "Keep sharp"] : ["new", "New"]);
}

/** Why this one, and what a clean pass does. `rung` is the core's -1..4. */
export function whyLine(e: TodayEntry, targetMins: number): string {
  const rule = `A clean pass, with no hints and under ${targetMins} minutes,`;
  const r = e.state.rung;
  if (e.kind === "practice") return `Extra practice that does not change your review schedule`;
  if (r < 0) return `${rule} puts it on level 1, back in 1 day`;
  const next = RUNG_DAYS[Math.min(r + 1, RUNG_DAYS.length - 1)] ?? 30;
  if (r >= RUNG_DAYS.length - 1) return `You're on the top level. ${rule} keeps it there for another 30 days`;
  return `You're on level ${r + 1}. ${rule} moves it up to level ${r + 2}, back in ${next} days`;
}

export type Budget = "plan" | "30" | "60" | "all" | "120";

export const BUDGETS: { id: Budget; label: string; secs: number | null }[] = [
  { id: "30", label: "30 min", secs: 30 * 60 },
  { id: "60", label: "1 h", secs: 60 * 60 },
  { id: "all", label: "All due", secs: null },
  { id: "120", label: "2 h+", secs: null },
];

/** Extra new problems the "2 h+" budget asks the scheduler for. */
export const EXTRA_NEW_FOR_LONG_DAY = 2;

/**
 * Trims a queue to a time budget: new problems go first (from the end), then the least
 * overdue reviews. Always keeps one problem so the day has a next step.
 */
export function fitBudget<T extends Pick<TodayEntry, "kind">>(entries: T[], budgetSecs: number | null, secsOf: (e: T) => number): T[] {
  if (budgetSecs === null) return entries;
  const keep = [...entries];
  let total = keep.reduce((n, e) => n + secsOf(e), 0);
  const dropFrom = (pred: (e: T) => boolean) => {
    for (let i = keep.length - 1; i >= 0 && total > budgetSecs && keep.length > 1; i--) {
      const e = keep[i] as T;
      if (!pred(e)) continue;
      total -= secsOf(e);
      keep.splice(i, 1);
    }
  };
  dropFrom((e) => e.kind !== "review");
  dropFrom(() => true);
  return keep;
}

export interface WeekDay {
  day: string;
  count: number;
  today: boolean;
}

/** Reviews due on each of the next 7 local days; today's count includes overdue ones. */
export function weekStrip(states: Record<string, State>, now: Date = new Date()): WeekDay[] {
  const today = localDay(now);
  const days = Array.from({ length: 7 }, (_, i) => addDays(today, i));
  const counts = new Map(days.map((d) => [d, 0]));
  for (const s of Object.values(states)) {
    if (s.status === "unseen" || s.rung < 0 || s.due_ms === null) continue;
    const d = localDay(new Date(s.due_ms));
    const key = d < today ? today : d;
    if (counts.has(key)) counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return days.map((d) => ({ day: d, count: counts.get(d) ?? 0, today: d === today }));
}

/** Today's time budget is per day: tomorrow starts back at "All due". */
const BUDGET_KEY = "myleet:budget";

/** Today's time choice; with a plan, the default is the plan's minutes for today, so finishing Today keeps the plan. */
export function readBudget(now: Date = new Date(), hasPlan = false): Budget {
  try {
    const v = JSON.parse(localStorage.getItem(BUDGET_KEY) ?? "null") as { day: string; b: Budget } | null;
    if (v && v.day === localDay(now)) return v.b;
  } catch {
    // Default below.
  }
  return hasPlan ? "plan" : "all";
}

export function writeBudget(b: Budget, now: Date = new Date()): void {
  try {
    localStorage.setItem(BUDGET_KEY, JSON.stringify({ day: localDay(now), b }));
  } catch {
    // Applies to this visit only.
  }
}

const SKIP_KEY = "myleet:skipped";

/** Problems skipped for today ("x"). */
export function readSkipped(now: Date = new Date()): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(SKIP_KEY) ?? "null") as { day: string; ids: string[] } | null;
    return v && v.day === localDay(now) ? v.ids : [];
  } catch {
    return [];
  }
}

export function writeSkipped(ids: string[], now: Date = new Date()): void {
  try {
    localStorage.setItem(SKIP_KEY, JSON.stringify({ day: localDay(now), ids }));
  } catch {
    // Skip lasts this visit only.
  }
}

/** The state of a problem the learner has never opened. */
export const UNSEEN: State = { status: "unseen", rung: -1, due_ms: null, last_ms: null, first_ms: null, attempts: 0, clean_passes: 0, fails: 0, hint_attempts: 0, best_secs: null };

const PLAN_KINDS = new Set<PlanItem["kind"]>(["review", "new", "drill"]);

/**
 * What today's planned sessions hold beside the queue's problems: a mock or a check-in. Counted only
 * in sessions that still hold one of `left`, so Today's minutes add up to the sessions Plan shows.
 * Notes are counted by `plannedNotes`. Null when today has no plan.
 */
export function sessionExtras(plan: Plan | null | undefined, today: string, left: Set<string>): { minutes: number; mocks: number; checkins: number } | null {
  const day = plan?.days[0];
  if (!day || day.date !== today) return null;
  const out = { minutes: 0, mocks: 0, checkins: 0 };
  for (const s of day.sessions) {
    if (!s.items.some((i) => i.problem && left.has(i.problem))) continue;
    for (const i of s.items) {
      if ((i.problem && PLAN_KINDS.has(i.kind)) || i.kind === "note") continue;
      out.minutes += i.minutes;
      if (i.kind === "mock") out.mocks += 1;
      else if (i.kind === "checkpoint") out.checkins += 1;
    }
  }
  return out;
}

/** Today's planned notes not yet read, in the plan's order. A note stays on Today until it's read, even once the problems beside it are done. */
export function plannedNotes(plan: Plan | null | undefined, today: string, isRead: (i: PlanItem) => boolean): PlanItem[] {
  const day = plan?.days[0];
  if (!day || day.date !== today) return [];
  return day.sessions.flatMap((s) => s.items).filter((i) => i.kind === "note" && i.note && !isRead(i));
}

/** Today's planned problems in the plan's order, or null when the plan has none for today. Today and
 * the result sheet's Next both follow this list when it exists, so the two never point at different problems. */
export function plannedToday(plan: Plan | null | undefined, today: string): { problem: string; kind: "new" | "review" }[] | null {
  const day = plan?.days[0];
  if (!day || day.date !== today) return null;
  const out: { problem: string; kind: "new" | "review" }[] = [];
  for (const i of day.sessions.flatMap((s) => s.items)) {
    if (!i.problem || !PLAN_KINDS.has(i.kind) || out.some((o) => o.problem === i.problem)) continue;
    out.push({ problem: i.problem, kind: i.kind === "new" ? "new" : "review" });
  }
  return out.length ? out : null;
}
