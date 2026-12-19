// The Worker's account API (worker/README.md). Every call is same-origin with the
// session cookie. Without a Worker (astro preview, offline) the app is simply signed out.
import type { Flavor, NightFlavor } from "./flavors";
import { isLang, type Lang } from "./langs";
import { DEFAULT_PREFS, mergeHistory, readPrefs, validWindows, type Aim, type Goal, type Prefs, type SetupHide } from "./prefs";
import { mergeLedger, readLedger, writeLedger, type Ledger } from "./plan-progress";
import type { Availability, GoogleState, Interview, PlanSession } from "./types";

export type Provider = "github" | "google" | "email";

export interface ServerSettings {
  /** `light`/`dark` from a Worker that predates the Catppuccin flavors; `system` is the default (Macchiato). */
  theme: "system" | Flavor | "light" | "dark";
  /** Absent on a Worker that predates them; then only a light/dark theme can be sent. */
  night_flavor?: NightFlavor;
  accent?: string;
  /** The variant each mode shows; absent on a Worker that predates the light and dark toggle. */
  dark_theme?: Flavor;
  light_theme?: Flavor;
  editor_keymap: "standard" | "vim";
  editor_font_size: number;
  new_per_day: number;
  interview_date: string | null;
  /** Absent on a Worker that predates interview lists. */
  interviews?: Interview[];
  /** Absent on a Worker that predates plan history. */
  plan_history?: Prefs["plan"]["history"];
  plan_ledger?: Ledger;
  /** Absent on a Worker that predates the LeetCode import. */
  leetcode_username?: string | null;
  target_companies: string[];
  /** Absent on a Worker that predates focus topics. */
  focus_topics?: string[];
  /** Absent on a Worker that predates synced goals. */
  aims?: Aim[];
  /** Finished or skipped setup; absent until the first sync after setup. */
  onboarded?: boolean;
  /** The role picked in onboarding or Settings. */
  goal?: Goal | null;
  /** Absent on a Worker that predates "Finish setting up". */
  setup_hidden?: SetupHide[];
  /** Absent on a Worker that predates other languages, and until first set. */
  language?: Lang;
  reminders: boolean;
  public_profile: boolean;
  daily_minutes: number;
  session_minutes: number;
  availability: Availability[];
  days_off: string[];
  reminder_minutes: number | null;
}

export interface User {
  id: string;
  email: string;
  username: string;
  display_name: string | null;
  avatar_url: string | null;
  created_at: number;
}

export interface Me {
  user: User;
  providers: Provider[];
  /** A password is set; absent from older Workers. */
  password?: boolean;
  settings: ServerSettings;
}

export interface SessionInfo {
  id: string;
  created_at: number;
  expires_at: number;
  user_agent: string;
  current: boolean;
}

export interface PublicProfile {
  username: string;
  display_name: string | null;
  avatar_url: string | null;
  summary: { streak: number; mastered: number; solved: number; heatmap: Record<string, number> } | null;
  updated_at: number | null;
}

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
    /** Machine-readable reason some endpoints add, such as `wrong_password`. */
    readonly code?: string,
    /** A wrong email code's remaining tries; 0 means only a new code will do. */
    readonly triesLeft?: number,
  ) {
    super(message);
  }
}

const ME_CACHE = "myleet:me";
const RETURN_KEY = "myleet:return";

async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body) headers.set("content-type", "application/json");
  const res = await fetch(path, { credentials: "include", ...init, headers });
  const json = res.headers.get("content-type")?.includes("application/json");
  if (!res.ok) {
    const body = json ? ((await res.json().catch(() => ({}))) as { error?: string; code?: string; tries_left?: number }) : {};
    throw new ApiError(res.status, body.error ?? res.statusText, body.code, body.tries_left);
  }
  if (res.status === 204) return undefined as T;
  if (!json) throw new ApiError(404, "no account API here");
  return (await res.json()) as T;
}

function cache(me: Me | null): void {
  try {
    if (me) localStorage.setItem(ME_CACHE, JSON.stringify(me));
    else localStorage.removeItem(ME_CACHE);
  } catch {
    // Storage blocked: the shell just renders signed out until the fetch answers.
  }
  // Pages paint from the cached state; when the live answer differs (first load after
  // signing in, or a session that expired), tell them so they repaint as the right person.
  const next = me ? "in" : "out";
  if (typeof document !== "undefined" && document.documentElement.dataset.auth !== next) {
    document.documentElement.dataset.auth = next;
    window.dispatchEvent(new CustomEvent("myleet:auth", { detail: me }));
  }
}

/** What the shell painted: `<html data-auth>`. Signed-out pages show no personal progress. */
export const signedIn = (): boolean => document.documentElement.dataset["auth"] === "in";

/** Last known account, for painting the shell before `/api/me` answers. */
export function cachedMe(): Me | null {
  try {
    const v = localStorage.getItem(ME_CACHE);
    return v ? (JSON.parse(v) as Me) : null;
  } catch {
    return null;
  }
}

let mePromise: Promise<Me | null> | undefined;

/**
 * The signed-in account, or null. A 401 signs out; a network failure keeps the cached
 * account (offline), so the shell does not flip to signed out on a train.
 */
export function fetchMe(force = false): Promise<Me | null> {
  if (force || !mePromise) {
    mePromise = api<Me>("/api/me")
      .then((me) => (cache(me), me))
      .catch((e: unknown) => {
        if (e instanceof ApiError && (e.status === 401 || e.status === 404)) {
          cache(null);
          return null;
        }
        return cachedMe();
      });
  }
  return mePromise;
}

export async function patchMe(body: {
  username?: string;
  display_name?: string | null;
  settings?: Partial<ServerSettings>;
}): Promise<Me> {
  const me = await api<Me>("/api/me", { method: "PATCH", body: JSON.stringify(body) });
  cache(me);
  mePromise = Promise.resolve(me);
  return me;
}

export async function signOut(): Promise<void> {
  try {
    await api<void>("/api/auth/logout", { method: "POST" });
  } finally {
    cache(null);
    mePromise = Promise.resolve(null);
  }
}

export type CodePurpose = "signin" | "signup";

/** Emails a 6-digit sign-in code, replacing any earlier one. */
export const sendCode = (email: string): Promise<{ sent: boolean }> =>
  api("/api/auth/email", { method: "POST", body: JSON.stringify({ email }) });

/** Emails a 6-digit code; the account and its password are made when the code is entered. */
export const signUpWithPassword = (email: string, password: string): Promise<{ sent: boolean }> =>
  api("/api/auth/signup", { method: "POST", body: JSON.stringify({ email, password }) });

/** Sets the session cookie. A wrong code throws an ApiError carrying `triesLeft`. */
export const verifyCode = (email: string, code: string, purpose: CodePurpose): Promise<{ signed_in: boolean }> =>
  api("/api/auth/code", { method: "POST", body: JSON.stringify({ email, code, purpose }) });

/** Sets the session cookie; the caller then loads `/?signed_in` like the other sign-ins. */
export const signInWithPassword = (email: string, password: string): Promise<{ signed_in: boolean }> =>
  api("/api/auth/password", { method: "POST", body: JSON.stringify({ email, password }) });

/** Adds or changes the password. A 403 carries `code`: `current_password`, `wrong_password` or `reauth`. */
export const setPassword = (password: string, currentPassword?: string): Promise<void> =>
  api("/api/me/password", { method: "POST", body: JSON.stringify({ password, current_password: currentPassword }) });

/** Leaves for the provider; the Worker sends the browser back to `/`, and we return here. */
export function startOAuth(provider: "github" | "google", returnTo = location.pathname + location.search): void {
  rememberReturn(returnTo);
  location.assign(`/api/auth/${provider}`);
}

export function rememberReturn(path: string): void {
  try {
    sessionStorage.setItem(RETURN_KEY, path.replace(/[?&]auth(_error)?=[^&]*/g, ""));
  } catch {
    // No session storage: the user lands on the home page instead.
  }
}

export function takeReturn(): string | null {
  try {
    const v = sessionStorage.getItem(RETURN_KEY);
    sessionStorage.removeItem(RETURN_KEY);
    return v && v.startsWith("/") && !v.startsWith("//") ? v : null;
  } catch {
    return null;
  }
}

/** `GET /api/auth/providers`: the sign-in methods this deployment has set up. */
export interface Providers {
  github: boolean;
  google: boolean;
  email: boolean;
  /** Local dev only: one click signs in as the seeded demo learner. */
  demo?: boolean;
  /** "Find interviews in Google Calendar" is switched on for this deployment. */
  find_interviews?: boolean;
}

let providersPromise: Promise<Providers> | undefined;

/** A Worker without the route (or no Worker) offers every method, as before it existed. */
export function fetchProviders(): Promise<Providers> {
  providersPromise ??= api<Providers>("/api/auth/providers").catch(() => ({ github: true, google: true, email: true }));
  return providersPromise;
}

/** The buttons the sign-in panel shows, in order. */
export function signInMethods(p: Providers): { oauth: ("github" | "google")[]; email: boolean } {
  return { oauth: (["github", "google"] as const).filter((k) => p[k] === true), email: p.email === true };
}

export const listSessions = (): Promise<{ sessions: SessionInfo[] }> => api("/api/sessions");
export const revokeSession = (id: string): Promise<void> =>
  api(`/api/sessions/${encodeURIComponent(id)}`, { method: "DELETE" });
export async function deleteAccount(): Promise<void> {
  await api<void>("/api/me", { method: "DELETE" });
  cache(null);
  mePromise = Promise.resolve(null);
}
export async function resetProgress(): Promise<void> {
  await api<void>("/api/me/reset", { method: "POST" });
}
export const exportUrl = "/api/me/export";

/** Stores the plan for the calendar feed; an identical plan writes nothing server-side. */
export const putPlan = (plan: unknown): Promise<{ changed: boolean; updated_at: number }> =>
  api("/api/plan", { method: "PUT", body: JSON.stringify({ plan }) });

export interface CalendarStatus {
  enabled: boolean;
  created_at: number | null;
  plan_updated_at: number | null;
  /** Two-way Google Calendar sync; absent from older Workers. */
  google?: { connected: boolean; last_synced_at: number | null };
}

/** Starts the Google consent flow; it returns to `/plan?gcal=<outcome>`. */
export const GOOGLE_CONNECT_URL = "/api/calendar/google/connect";
export const googleState = (): Promise<GoogleState> => api("/api/calendar/google/state");

/** An event in the learner's Google Calendar that looks like an interview. The title is shown, never stored. */
export interface FoundInterview {
  date: string;
  time?: string;
  title: string;
}

/** `access: false` means the calendar link can't read events yet; connecting with `?interviews` asks. */
export const findInterviews = (): Promise<{ connected: boolean; access?: boolean; found?: FoundInterview[] }> =>
  api("/api/calendar/google/interviews");
export const pushGoogleSessions = (sessions: PlanSession[]): Promise<{ connected: boolean; more?: boolean; failed?: number }> =>
  api("/api/calendar/google/sessions", { method: "POST", body: JSON.stringify({ sessions }) });
export const disconnectGoogle = (): Promise<void> => api("/api/calendar/google/disconnect", { method: "POST" });

/** The private feed's links; the Worker returns them only when the token is made. */
export interface CalendarLinks {
  https_url: string;
  webcal_url: string;
  google_url: string;
  outlook_url: string;
  outlook365_url: string;
  created_at: number;
}

export const calendarStatus = (): Promise<CalendarStatus> => api("/api/calendar");
/** Creates the feed, or rotates it (the old URL stops at once). */
export const makeCalendarLink = (): Promise<CalendarLinks> => api("/api/calendar/token", { method: "POST" });
export const turnOffCalendarLink = (): Promise<void> => api("/api/calendar/token", { method: "DELETE" });

export const fetchProfile = (username: string): Promise<PublicProfile> =>
  api(`/api/u/${encodeURIComponent(username)}`);

/** Sign-in failure reasons the Worker puts in `?auth_error=`. */
export const AUTH_ERRORS: Record<string, string> = {
  denied: "Sign-in was canceled before it finished. You can try again or choose another way to sign in",
  state: "That sign-in took too long or was opened in two tabs. Please start it again from here",
  email: "That account doesn't have a verified email address yet. Verify one with the provider, or choose another way to sign in",
  upstream: "The sign-in provider didn't respond. Try again in a minute, or choose another way to sign in",
};

// Theme stays device-local, so it never goes to the server.

export function toServer(p: Prefs): Partial<ServerSettings> {
  return {
    editor_keymap: p.editor.keymap,
    editor_font_size: p.editor.fontSize,
    new_per_day: p.newPerDay,
    interview_date: p.plan.interviewDate,
    interviews: p.plan.interviews.map(({ date, company, time }) => ({ date, company, ...(time ? { time } : {}) })),
    plan_history: p.plan.history,
    plan_ledger: readLedger(),
    leetcode_username: p.leetcodeUsername,
    target_companies: p.plan.companies,
    focus_topics: p.plan.focusTopics,
    aims: p.plan.aims,
    ...(p.plan.onboarded ? { onboarded: true } : {}),
    goal: p.plan.goal,
    setup_hidden: p.setupHidden,
    language: p.language,
    reminders: p.reminders.on,
    public_profile: p.publicProfile,
    daily_minutes: p.plan.dailyMinutes ?? 60,
    session_minutes: p.plan.sessionMinutes,
    availability: validWindows(p.plan.availability),
    days_off: p.plan.daysOff,
    reminder_minutes: p.plan.reminderMinutes,
  };
}

/** The account's values as a prefs patch. */
export function fromServer(s: ServerSettings, base: Prefs = readPrefs()) {
  // The ledger lives outside prefs; merging keeps this device's days and the account's.
  if (s.plan_ledger) writeLedger(mergeLedger(readLedger(), s.plan_ledger));
  return {
    editor: { ...base.editor, keymap: s.editor_keymap, fontSize: s.editor_font_size },
    newPerDay: s.new_per_day,
    reminders: { ...base.reminders, on: s.reminders },
    publicProfile: s.public_profile,
    leetcodeUsername: s.leetcode_username === undefined ? base.leetcodeUsername : s.leetcode_username,
    setupHidden: s.setup_hidden ?? base.setupHidden,
    language: isLang(s.language) ? s.language : base.language,
    plan: {
      ...base.plan,
      interviewDate: s.interview_date,
      history: mergeHistory(base.plan.history, s.plan_history ?? []),
      interviews: s.interviews ?? (s.interview_date ? [{ date: s.interview_date, company: null }] : []),
      companies: s.target_companies,
      focusTopics: s.focus_topics ?? base.plan.focusTopics,
      aims: s.aims ?? base.plan.aims,
      onboarded: base.plan.onboarded || s.onboarded === true,
      goal: s.goal === undefined ? base.plan.goal : s.goal,
      dailyMinutes: s.daily_minutes ?? base.plan.dailyMinutes,
      sessionMinutes: s.session_minutes ?? base.plan.sessionMinutes,
      availability: s.availability ?? base.plan.availability,
      daysOff: s.days_off ?? base.plan.daysOff,
      reminderMinutes: s.reminder_minutes === undefined ? base.plan.reminderMinutes : s.reminder_minutes,
    },
  } satisfies Partial<Prefs>;
}

/** True when the account still has the Worker's default settings (a fresh account). */
export function isDefaultServer(s: ServerSettings): boolean {
  const d = toServer(DEFAULT_PREFS);
  return (
    s.editor_keymap === d.editor_keymap &&
    s.new_per_day === d.new_per_day &&
    s.interview_date === null &&
    s.target_companies.length === 0 &&
    (s.focus_topics?.length ?? 0) === 0 &&
    (s.aims?.length ?? 0) === 0 &&
    !s.public_profile &&
    !s.reminders &&
    (s.availability?.length ?? 0) === 0 &&
    (s.days_off?.length ?? 0) === 0 &&
    (isLang(s.language) ? s.language : d.language) === d.language
  );
}

export function initials(me: Pick<User, "display_name" | "username" | "email">): string {
  const name = me.display_name?.trim() || me.username || me.email;
  const parts = name.split(/[\s._-]+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "") + (parts[1]?.[0] ?? "")).toUpperCase() || "?";
}
