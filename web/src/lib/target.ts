// The interview a learner names on the diagnostic: one company and, if they know it, a date.
// Dated, it is their next interview; undated, it is their first dream company. Pure, so the
// rules are tested without a page.
import type { Plan } from "./prefs";
import { addDays } from "./streak";

export interface Target {
  /** Playlist slug, or null for no specific company. */
  company: string | null;
  /** `YYYY-MM-DD`, or null when they don't know it yet. */
  date: string | null;
}

type Goals = Pick<Plan, "companies" | "interviews">;

/** The soonest interview after today, the one a target date stands for. */
const upcoming = (p: Goals, today: string) => [...p.interviews].sort((a, b) => a.date.localeCompare(b.date)).find((i) => i.date > today) ?? null;

/** The earliest date the picker takes: interviews are always after today. */
export const firstDate = (today: string): string => addDays(today, 1);

/** The target as saved: the next interview, else the first dream company. */
export function targetOf(p: Goals, today: string): Target {
  const iv = upcoming(p, today);
  return iv ? { company: iv.company, date: iv.date } : { company: p.companies[0] ?? null, date: null };
}

/** The plan change that makes `t` the target, leaving every other interview and company as it was. */
export function targetPatch(p: Goals, t: Target, today: string): Goals {
  const cur = upcoming(p, today);
  const rest = p.interviews.filter((i) => i !== cur);
  const date = t.date && t.date > today ? t.date : null;
  const interviews = date ? [...rest, { date, company: t.company, ...(cur?.time ? { time: cur.time } : {}) }] : rest;
  // With no interview ahead, the target was the first dream company, so the new target takes its place.
  const others = cur ? p.companies : p.companies.slice(1);
  const companies = !date && t.company ? [t.company, ...others.filter((c) => c !== t.company)] : others;
  return { companies, interviews: interviews.sort((a, b) => a.date.localeCompare(b.date)) };
}
