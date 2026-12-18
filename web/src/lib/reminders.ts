// Opt-in practice reminders. The device works out when its next reminders are and
// what they say, from its own plan: lib/push.ts hands the times to the server, which
// pushes at each one so they arrive while myleet is closed, and the service worker
// shows the words saved here. Without push, shell.ts shows them while a tab is open.
import { clock, fmtM, midSentence, minuteOf } from "./schedule";
import { localDay } from "./streak";
import type { Plan, PlanSession } from "./types";

export type ReminderSupport = "granted" | "denied" | "default" | "unsupported";

export function reminderSupport(): ReminderSupport {
  if (typeof Notification === "undefined") return "unsupported";
  return Notification.permission;
}

/** Asks for permission; call only from the learner's click. */
export async function requestReminderPermission(): Promise<ReminderSupport> {
  if (typeof Notification === "undefined") return "unsupported";
  return Notification.requestPermission();
}

/** One reminder: when it shows, what it says and where a tap goes. */
export interface ReminderItem {
  at_ms: number;
  title: string;
  body: string;
  url: string;
}

export interface PlannedSession {
  start_ms: number;
  title: string;
  minutes: number;
  /** Overrides the user's lead time, in minutes. */
  lead?: number;
  /** The session's main new technique, mid-sentence ("two pointers"). */
  focus?: string;
  reviews?: number;
  fresh?: number;
  /** A technique the plan picked because it's weak, mid-sentence. */
  weak?: string;
  mock?: boolean;
}

/** A plan session as reminders need it; a mock gets `mockLead` minutes of warning. */
export function toPlanned(s: Pick<PlanSession, "start_ms" | "title" | "minutes" | "items">, mockLead: number): PlannedSession {
  const n = new Map<string, number>();
  for (const i of s.items) if (i.kind !== "review" && i.technique) n.set(i.technique, (n.get(i.technique) ?? 0) + 1);
  const focus = [...n.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
  const weak = s.items.find((i) => i.tag === "weak" && i.technique)?.technique;
  const mock = s.items.some((i) => i.kind === "mock");
  return {
    start_ms: s.start_ms,
    title: s.title,
    minutes: s.minutes,
    reviews: s.items.filter((i) => i.kind === "review").length,
    fresh: s.items.filter((i) => i.kind === "new").length,
    ...(focus ? { focus: midSentence(focus) } : {}),
    ...(weak ? { weak: midSentence(weak) } : {}),
    ...(mock ? { mock: true, lead: mockLead } : {}),
  };
}

/** The part of a plan reminders read, saved whenever Today or Plan re-plans. */
export interface RemindPlan {
  /** `off` is a day the learner took off, which gets no reminder at all. */
  days: { date: string; off?: boolean; sessions: PlannedSession[] }[];
  interviews: { date: string; name: string | null }[];
}

const PLAN_KEY = "myleet:remind-plan";
/** Reminders look this many days ahead, so they stop a week after the last visit. */
/** Capitalize a mid-sentence phrase that opens a line, leaving names like BFS alone. */
const capital = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

export const REMIND_DAYS = 7;

export function remindPlan(p: Plan, mockLead: number): RemindPlan {
  return {
    days: p.days.slice(0, REMIND_DAYS).map((d) => ({ date: d.date, off: d.off, sessions: d.sessions.map((s) => toPlanned(s, mockLead)) })),
    interviews: (p.interviews ?? []).map((i) => ({ date: i.date, name: i.name ?? null })),
  };
}

export function saveRemindPlan(p: Plan, mockLead: number): void {
  try {
    localStorage.setItem(PLAN_KEY, JSON.stringify(remindPlan(p, mockLead)));
  } catch {
    // Reminders fall back to the daily time.
  }
  dispatchEvent(new Event("myleet:reminders"));
}

export function readRemindPlan(): RemindPlan | null {
  try {
    return JSON.parse(localStorage.getItem(PLAN_KEY) ?? "null") as RemindPlan | null;
  } catch {
    return null;
  }
}

/** `HH:MM` inside the quiet range, which may wrap past midnight (23:00 to 08:00). */
export function inQuiet(d: Date, from: string, to: string): boolean {
  const m = d.getHours() * 60 + d.getMinutes();
  const [fh = 0, fm = 0] = from.split(":").map(Number);
  const [th = 0, tm = 0] = to.split(":").map(Number);
  const a = fh * 60 + fm;
  const b = th * 60 + tm;
  if (a === b) return false;
  return a < b ? m >= a && m < b : m >= a || m < b;
}

function count(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

/** "Your Google interview is in 9 days", for an interview up to three weeks after `day`. */
function interviewLine(day: string, interviews: RemindPlan["interviews"]): string | null {
  const next = interviews.filter((i) => i.date >= day).sort((a, b) => a.date.localeCompare(b.date))[0];
  if (!next) return null;
  const n = daysBetween(day, next.date);
  if (n > 21) return null;
  const who = next.name ? `Your ${next.name} interview` : "Your interview";
  return `${who} is ${n === 0 ? "today" : n === 1 ? "tomorrow" : `in ${n} days`}`;
}

function sessionItem(s: PlannedSession, at: number, day: string, interviews: RemindPlan["interviews"]): ReminderItem {
  const when = clock(minuteOf(s.start_ms));
  const title = s.mock ? `Mock interview at ${when}` : s.focus ? `${capital(s.focus)} at ${when}` : `Practice at ${when}`;
  const parts = [s.reviews ? count(s.reviews, "review", "reviews") : "", s.fresh ? count(s.fresh, "new problem", "new problems") : ""].filter(Boolean);
  const what = parts.length ? parts.join(" and ") : s.title;
  const lines = [`${capital(what)}, about ${fmtM(s.minutes)}`];
  const extra = interviewLine(day, interviews) ?? (s.weak ? (s.weak === s.focus ? "It's one of your weak spots" : `${capital(s.weak)} is one of your weak spots`) : null);
  if (extra) lines.push(extra);
  return { at_ms: at, title, body: lines.join(". "), url: "/app" };
}

export interface ScheduleOptions {
  lead: number;
  /** `HH:MM` for days with no planned session. */
  time: string;
  quietFrom: string;
  quietTo: string;
  solvedToday: boolean;
  /** Today's queue as Today last saw it. */
  today: { day: string; due: number; mins: number; left?: number } | null;
}

/**
 * The next week of reminders: one `lead` minutes before each planned session (a mock's
 * own lead wins), and one at `time` on a day with nothing planned. A day off gets none.
 * Never inside quiet hours, never already past, and none today once today's work is done.
 */
export function reminderSchedule(now: Date, plan: RemindPlan | null, o: ScheduleOptions): ReminderItem[] {
  const today = localDay(now);
  const t = o.today?.day === today ? o.today : null;
  const planned = new Map((plan?.days ?? []).map((d) => [d.date, d]));
  const interviews = plan?.interviews ?? [];
  const [h = 19, m = 0] = o.time.split(":").map(Number);
  const out: ReminderItem[] = [];
  const keep = (at: number) => at >= now.getTime() && !inQuiet(new Date(at), o.quietFrom, o.quietTo);
  for (let i = 0; i < REMIND_DAYS; i++) {
    const daily = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i, h, m);
    const day = localDay(daily);
    const p = planned.get(day);
    if (p?.off) continue;
    if (p?.sessions.length) {
      if (i === 0 && o.solvedToday && t?.left === 0) continue;
      for (const s of p.sessions) {
        const at = s.start_ms - (s.lead ?? o.lead) * 60_000;
        if (keep(at)) out.push(sessionItem(s, at, day, interviews));
      }
      continue;
    }
    if (!keep(daily.getTime()) || (i === 0 && o.solvedToday)) continue;
    const exam = interviewLine(day, interviews);
    if (i === 0 && t && t.due > 0) {
      out.push({ at_ms: daily.getTime(), title: `${count(t.due, "review is", "reviews are")} waiting for you today`, body: [`${t.due === 1 ? "It takes" : "They take"} about ${fmtM(t.mins)}`, exam].filter(Boolean).join(". "), url: "/app" });
    } else {
      out.push({ at_ms: daily.getTime(), title: "Your next problem is ready", body: exam ?? "One problem a day keeps what you've solved from fading", url: "/app" });
    }
  }
  return out.sort((a, b) => a.at_ms - b.at_ms);
}

/** Shows a reminder from the page, for browsers without push. */
export async function showReminder(r: ReminderItem): Promise<void> {
  const opts: NotificationOptions = { body: r.body, icon: "/icons/icon-192.png", badge: "/icons/icon-mono.png", tag: "myleet-daily", data: { url: r.url } };
  const reg = await navigator.serviceWorker?.getRegistration();
  if (reg) await reg.showNotification(r.title, opts);
  else new Notification(r.title, opts);
}
