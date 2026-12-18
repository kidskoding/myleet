// Device preferences and the learner's plan. Local-first (localStorage); the account
// copy is pushed by lib/account.ts when signed in. Theme lives under its own key so the
// blocking head script can read it before first paint.
import { SITE_FLAVOR, SITE_LIGHT, familyOf, flavorTokens, isFlavor, isLight, type DarkFlavor, type Family, type Flavor, type LightFlavor, type Mode } from "./flavors";
import type { Lang } from "./langs";
import { localDay } from "./streak";
import type { Availability, BusyBlock, Difficulty, Interview, PlanMove, PlanSettings } from "./types";

export type ThemePref = Flavor;
export type Goal = "internship" | "coop" | "newgrad" | "notlooking";
/** What the learner is working toward; any mix. Decides which onboarding questions follow. */
export type Aim = "interview" | "companies" | "topics" | "sharp";
/** What a learner hid from "Finish setting up": the whole card, or the optional LeetCode row. */
export type SetupHide = "card" | "leetcode";

export interface EditorPrefs {
  keymap: "standard" | "vim";
  fontSize: number;
  ligatures: boolean;
  minimap: boolean;
  indent: 2 | 4;
  formatOnSave: boolean;
  runOnSave: boolean;
}

export interface Plan {
  goal: Goal | null;
  /** Playlist slugs (`companySlug`). */
  companies: string[];
  /** Curriculum module ids to lean toward, e.g. `graphs`. */
  focusTopics: string[];
  /** The goals picked, in onboarding or "Your goals". Synced, so a new device personalizes the same way. */
  aims: Aim[];
  /** The interview the plan paces toward, `YYYY-MM-DD` in the learner's zone. Kept in step with `interviews`. */
  interviewDate: string | null;
  /** Every interview, soonest first. */
  interviews: Interview[];
  /** Goal changes made through "Edit goals" on Plan, newest last. */
  history: { date: string; kind: "date" | "company" | "topic" | "time" | "preset"; text: string }[];
  /** Minutes on weekdays (null until onboarding asks; the planner defaults to 60). */
  dailyMinutes: number | null;
  /** Saturday and Sunday budget; null = same as weekdays. Device-local for now. */
  weekendMinutes: number | null;
  /** One-day budgets ("Shorter day"). Device-local for now. */
  dayMinutes: { date: string; minutes: number }[];
  /** Sessions dragged to another window or day. Device-local for now. */
  moves: PlanMove[];
  /** Busy time from Google Calendar (two-way sync), refreshed on app open. Device-local. */
  busy: BusyBlock[];
  /** Longest single sitting the planner schedules. */
  sessionMinutes: number;
  /** Weekly windows to plan sessions in; empty = around the hour you usually practice. */
  availability: Availability[];
  /** `YYYY-MM-DD` dates with nothing planned. */
  daysOff: string[];
  /** Calendar alarm before each planned session; null = none. */
  reminderMinutes: number | null;
  /** When the plan was made, `YYYY-MM-DD`. */
  startedAt: string | null;
  /** Finished or skipped onboarding. */
  onboarded: boolean;
}

export interface Prefs {
  reduceMotion: boolean;
  /** Interface font: Geist (stored as "archivo" for old saves), or JetBrains Mono everywhere (<html data-font="mono">). */
  font: "archivo" | "mono";
  /** Notes and problem statements: Literata, or JetBrains Mono (<html data-read-font="mono">). */
  readFont: "literata" | "mono";
  editor: EditorPrefs;
  /** The language the learner solves in. Synced, so every device opens problems in it. */
  language: Lang;
  newPerDay: number;
  /** Minutes per difficulty. */
  timeTargets: Record<Difficulty, number>;
  /**
   * Browser notifications: `lead` minutes before each planned session (or at `time` on a
   * day without one), never inside the quiet hours.
   */
  reminders: { on: boolean; time: string; lead: number; quietFrom: string; quietTo: string };
  publicProfile: boolean;
  /** The connected LeetCode username (synced); null when not connected. */
  leetcodeUsername: string | null;
  /** Synced, so a card hidden on one device stays hidden on the others. */
  setupHidden: SetupHide[];
  plan: Plan;
}

export const MODE_KEY = "myleet-mode";
export const DARK_KEY = "myleet-dark";
export const LIGHT_KEY = "myleet-light";
const PREFS_KEY = "myleet-prefs";

export const DEFAULT_PREFS: Prefs = {
  reduceMotion: false,
  font: "archivo",
  readFont: "literata",
  editor: { keymap: "standard", fontSize: 14, ligatures: true, minimap: false, indent: 4, formatOnSave: true, runOnSave: false },
  language: "python",
  newPerDay: 3,
  timeTargets: { easy: 15, medium: 25, hard: 40 },
  reminders: { on: false, time: "19:00", lead: 15, quietFrom: "23:00", quietTo: "08:00" },
  publicProfile: false,
  leetcodeUsername: null,
  setupHidden: [],
  plan: {
    goal: null,
    companies: [],
    focusTopics: [],
    aims: [],
    interviewDate: null,
    interviews: [],
    history: [],
    dailyMinutes: null,
    weekendMinutes: null,
    dayMinutes: [],
    moves: [],
    busy: [],
    sessionMinutes: 45,
    availability: [],
    daysOff: [],
    reminderMinutes: 15,
    startedAt: null,
    onboarded: false,
  },
};

type Patch<T> = { [K in keyof T]?: T[K] extends object ? (T[K] extends unknown[] ? T[K] : Patch<T[K]>) : T[K] };

function merge<T extends object>(base: T, patch: Patch<T> | undefined): T {
  if (!patch) return base;
  const out = { ...base } as Record<string, unknown>;
  for (const [k, v] of Object.entries(patch)) {
    const b = out[k];
    out[k] =
      v && typeof v === "object" && !Array.isArray(v) && b && typeof b === "object"
        ? merge(b as object, v as Patch<object>)
        : v === undefined
          ? b
          : v;
  }
  return out as T;
}

function storage(): Storage | undefined {
  try {
    return typeof localStorage === "undefined" ? undefined : localStorage;
  } catch {
    return undefined;
  }
}

type HistoryLine = Prefs["plan"]["history"][number];

/** Union of two histories by `date|kind|text`, oldest first. */
export function mergeHistory(a: HistoryLine[], b: HistoryLine[]): HistoryLine[] {
  const seen = new Map<string, HistoryLine>();
  for (const h of [...a, ...b]) seen.set(`${h.date}|${h.kind}|${h.text}`, h);
  return [...seen.values()].sort((x, y) => x.date.localeCompare(y.date));
}

export function readPrefs(): Prefs {
  try {
    const raw = storage()?.getItem(PREFS_KEY);
    const p = merge(DEFAULT_PREFS, raw ? (JSON.parse(raw) as Patch<Prefs>) : undefined);
    // Before interviews were a list, a single date stood for one interview with no company.
    if (!p.plan.interviews.length && p.plan.interviewDate) p.plan = { ...p.plan, interviews: [{ date: p.plan.interviewDate, company: null }] };
    // The saved date was the next interview when it was written; once that one passes, the next is a later one.
    if (p.plan.interviews.length) p.plan = { ...p.plan, interviewDate: nextInterview(p.plan.interviews)?.date ?? null };
    return p;
  } catch {
    return DEFAULT_PREFS;
  }
}

/** Your next interview: the soonest from today on (today's included), else the latest. */
export function nextInterview(list: Interview[], today: string = localDay()): Interview | null {
  const sorted = [...list].sort((a, b) => a.date.localeCompare(b.date));
  return sorted.find((i) => i.date >= today) ?? sorted.at(-1) ?? null;
}

/** The interview the plan paces toward, as the planner picks it (Settings::resolved in
 * crates/core/src/planner.rs): the soonest after today, else today's, else the latest. */
export function pacingInterview(list: Interview[], today: string = localDay()): Interview | null {
  const sorted = [...list].sort((a, b) => a.date.localeCompare(b.date));
  return sorted.find((i) => i.date > today) ?? sorted.find((i) => i.date === today) ?? sorted.at(-1) ?? null;
}

/**
 * Keeps `interviewDate` and `interviews` in step. Setting `interviews` moves the date to the next one;
 * setting only `interviewDate` (presets, "No date") moves or drops the next interview and keeps its company.
 */
function syncInterviews(base: Prefs, patch: Patch<Prefs>): Patch<Prefs> {
  const pp = patch.plan;
  if (!pp || (pp.interviews === undefined && pp.interviewDate === undefined)) return patch;
  let list = pp.interviews ?? base.plan.interviews;
  if (pp.interviews === undefined) {
    const cur = nextInterview(list);
    const rest = list.filter((i) => i !== cur);
    list = pp.interviewDate ? [...rest, { date: pp.interviewDate, company: cur?.company ?? null, ...(cur?.time ? { time: cur.time } : {}) }] : rest;
  }
  // Keeps only what settings store (the plan's display `name` is dropped), start time included.
  list = [...list].map(({ date, company, time }) => ({ date, company, ...(time ? { time } : {}) })).sort((a, b) => a.date.localeCompare(b.date));
  return { ...patch, plan: { ...pp, interviews: list, interviewDate: nextInterview(list)?.date ?? null } };
}

/** "Keep practicing without a date": drops the interviews that have passed and keeps any still ahead. */
export function dropPastInterviews(today: string = localDay()): Prefs {
  return updatePrefs({ plan: { interviews: readPrefs().plan.interviews.filter((i) => i.date >= today) } });
}

type Listener = (p: Prefs, patch: Patch<Prefs>) => void;
const listeners = new Set<Listener>();

/** Subscribes to changes made in this tab; returns the unsubscribe. */
export function onPrefsChange(fn: Listener): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function updatePrefs(patch: Patch<Prefs>, opts: { silent?: boolean } = {}): Prefs {
  const base = readPrefs();
  patch = syncInterviews(base, patch);
  const next = merge(base, patch);
  try {
    storage()?.setItem(PREFS_KEY, JSON.stringify(next));
  } catch {
    // Private mode or full storage: the change still applies to this page.
  }
  if (!opts.silent) for (const fn of listeners) fn(next, patch);
  if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent("myleet:prefs", { detail: next }));
  return next;
}

/** Windows the planner and the account accept: at least one day, start before end. */
export const validWindows = (w: Availability[]): Availability[] => w.filter((x) => x.days.length > 0 && x.start < x.end);

/** What the wasm planner (`trainer.plan`, `trainer.skills`) reads, in the account's field names. */
export function planSettings(p: Prefs = readPrefs()): PlanSettings {
  return {
    interview_date: p.plan.interviewDate,
    interviews: p.plan.interviews,
    target_companies: p.plan.companies,
    focus_topics: p.plan.focusTopics,
    new_per_day: p.newPerDay,
    daily_minutes: p.plan.dailyMinutes ?? 60,
    weekend_minutes: p.plan.weekendMinutes,
    session_minutes: p.plan.sessionMinutes,
    availability: validWindows(p.plan.availability),
    days_off: p.plan.daysOff,
    day_minutes: Object.fromEntries(p.plan.dayMinutes.map((d) => [d.date, d.minutes])),
    moves: p.plan.moves,
    busy: p.plan.busy,
    job: p.plan.goal,
  };
}

function write(key: string, value: string | null): void {
  const s = storage();
  try {
    if (value === null) s?.removeItem(key);
    else s?.setItem(key, value);
  } catch {
    // Not persisted; still applied.
  }
}

/** Light or dark mode, and the variant picked for each; anything unknown falls back to Macchiato and Latte. */
export interface Appearance {
  mode: Mode;
  dark: DarkFlavor;
  light: LightFlavor;
}

export function readAppearance(): Appearance {
  const s = storage();
  const d = s?.getItem(DARK_KEY);
  const l = s?.getItem(LIGHT_KEY);
  return {
    mode: s?.getItem(MODE_KEY) === "light" ? "light" : "dark",
    dark: isFlavor(d) && !isLight(d) ? d : SITE_FLAVOR,
    light: isFlavor(l) && isLight(l) ? l : SITE_LIGHT,
  };
}

/** The theme showing now. */
export function readTheme(): Flavor {
  const a = readAppearance();
  return a.mode === "light" ? a.light : a.dark;
}

/** Only the scheme, for callers that don't care which theme. */
export function resolvedTheme(pref: Flavor = readTheme()): Mode {
  return isLight(pref) ? "light" : "dark";
}

function saveAppearance(a: Appearance, announce: boolean): void {
  write(MODE_KEY, a.mode === "light" ? "light" : null);
  write(DARK_KEY, a.dark === SITE_FLAVOR ? null : a.dark);
  write(LIGHT_KEY, a.light === SITE_LIGHT ? null : a.light);
  applyTheme(readTheme(), true);
  if (announce && typeof window !== "undefined") window.dispatchEvent(new CustomEvent("myleet:theme", { detail: readTheme() }));
}

/** Shows `f` and switches to its mode. The other mode follows to the same family, keeping its variant if it is already there. */
export function setTheme(f: Flavor): void {
  const a = readAppearance();
  const fam = familyOf(f);
  if (isLight(f)) saveAppearance({ mode: "light", light: f, dark: familyOf(a.dark) === fam ? a.dark : fam.dark[0] }, true);
  else saveAppearance({ mode: "dark", dark: f, light: familyOf(a.light) === fam ? a.light : fam.light[0] }, true);
}

/** Switches family in the current mode, keeping the variant if this family is already showing. */
export function setFamily(fam: Family): void {
  const now = readTheme();
  if (familyOf(now) !== fam) setTheme(isLight(now) ? fam.light[0] : fam.dark[0]);
}

export function setMode(mode: Mode): void {
  saveAppearance({ ...readAppearance(), mode }, true);
}

/** The account's copy, without the sync event. `theme` is the one showing; an unknown or `system` theme is the default. */
export function adoptAppearance(a: { theme?: unknown; dark_theme?: unknown; light_theme?: unknown }): void {
  const t = isFlavor(a.theme) ? a.theme : SITE_FLAVOR;
  const light = isLight(t);
  saveAppearance(
    {
      mode: light ? "light" : "dark",
      dark: isFlavor(a.dark_theme) && !isLight(a.dark_theme) ? a.dark_theme : light ? familyOf(t).dark[0] : t,
      light: isFlavor(a.light_theme) && isLight(a.light_theme) ? a.light_theme : light ? t : familyOf(t).light[0],
    },
    false,
  );
}

export function applyTheme(pref: Flavor = readTheme(), ease = false): void {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  if (ease) root.classList.add("theme-transition");
  root.dataset.flavor = pref;
  root.dataset.theme = resolvedTheme(pref);
  const ground = flavorTokens(pref).ground ?? "";
  for (const meta of document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')) meta.content = ground;
  if (ease) setTimeout(() => root.classList.remove("theme-transition"), 300);
}

/** Sets data-font and data-read-font; the head script in lib/flavors.ts does the same before first paint. */
export function applyFontPrefs(p: Prefs = readPrefs()): void {
  if (typeof document === "undefined") return;
  const r = document.documentElement;
  if (p.font === "mono") r.dataset.font = "mono";
  else delete r.dataset.font;
  if (p.readFont === "mono") r.dataset.readFont = "mono";
  else delete r.dataset.readFont;
}

export function applyMotionPref(p: Prefs = readPrefs()): void {
  if (typeof document === "undefined") return;
  if (p.reduceMotion) document.documentElement.dataset.motion = "reduce";
  else delete document.documentElement.dataset.motion;
}
