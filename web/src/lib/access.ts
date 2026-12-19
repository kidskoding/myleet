// The one place that says what a guest (signed-out visitor) can do. Pages ask
// `canUse` / `requireAccount` instead of checking sign-in state themselves.
import { signedIn } from "./account";

export type Tier = "guest" | "account";

export interface Rule {
  tier: Tier;
  /** The shared sign-up prompt's body for this feature; account features only. */
  reason?: string;
}

export const ACCESS = {
  learn: { tier: "guest" },
  companies: { tier: "guest" },
  notes: { tier: "guest" },
  solve: { tier: "guest" },
  diagnostic: { tier: "guest" },
  mock: { tier: "guest" },
  today: { tier: "account", reason: "Make a free account and we'll build you a daily plan from your diagnostic, so you always know what to practice next" },
  "build-plan": { tier: "account", reason: "Make a free account and we'll build a plan around your goals and the hours you have free" },
  progress: { tier: "account", reason: "Make a free account to see your streak, what you've mastered, and which reviews are coming up" },
  "save-plan": { tier: "account", reason: "Make a free account to save this plan and pick it up on any device" },
  "calendar-sync": { tier: "account", reason: "Make a free account to put your plan on your calendar. It stays up to date whenever the plan changes" },
  "save-mock": { tier: "account", reason: "Make a free account to save this score. We'll add the problems you missed to your plan so you can practice them again" },
  "first-solve": { tier: "account", reason: "Nice solve! Make a free account and we'll bring this problem back for review tomorrow, so it sticks" },
  "review-history": { tier: "account", reason: "Make a free account and we'll schedule your reviews and keep a history of everything you've practiced" },
  "pin-company": { tier: "account", reason: "Make a free account to add companies to your goals and see them on every device" },
  "sync-settings": { tier: "account", reason: "Make a free account to keep your settings the same on every device" },
  "leetcode-import": { tier: "account", reason: "Make a free account to connect LeetCode. We'll start your plan with the topics you've done least there" },
  "asked-report": { tier: "account", reason: "Make a free account to tell us you were asked this problem. Your report helps other learners know what comes up" },
} as const satisfies Record<string, Rule>;

export type Feature = keyof typeof ACCESS;

export const canUse = (f: Feature, signed: boolean = signedIn()): boolean => ACCESS[f].tier === "guest" || signed;

export type PromptMode = "allow" | "sheet" | "link";

/** A feature's sheet shows once per session; after any dismissal only a quiet link does. */
export function promptMode(f: Feature, signed: boolean, shown: readonly string[], dismissed: boolean): PromptMode {
  if (canUse(f, signed)) return "allow";
  return dismissed || shown.includes(f) ? "link" : "sheet";
}

const SHOWN = "myleet:prompt-shown";
const DISMISSED = "myleet:prompt-dismissed";
const PENDING = "myleet:pending";

function read(key: string): string | null {
  try {
    return sessionStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, v: string | null): void {
  try {
    if (v === null) sessionStorage.removeItem(key);
    else sessionStorage.setItem(key, v);
  } catch {
    // No session storage: the prompt may repeat, nothing else breaks.
  }
}

export function dismissPrompt(): void {
  write(DISMISSED, "1");
}

const here = (): string => location.pathname + location.search + location.hash;

/** Sign-in or sign-up URL that returns to this exact page. */
export const signupHref = (mode: "signup" | "signin" = "signup"): string =>
  `/signin?${mode === "signup" ? "mode=signup&" : ""}next=${encodeURIComponent(here())}`;

/** The action to finish once the visitor is back and signed in. */
export function takePending(f?: Feature): Feature | null {
  const p = read(PENDING) as Feature | null;
  if (!p || (f ? p !== f : p === "calendar-sync")) return null; // calendar-sync is resumed by the plan page
  write(PENDING, null);
  return p;
}

/**
 * True when the feature is open to this visitor. Otherwise opens the sign-up sheet (or, if
 * they already dismissed one this session, a toast with a quiet link) and returns false.
 */
export function requireAccount(f: Feature, opts: { sheet?: boolean } = {}): boolean {
  const shown = (read(SHOWN) ?? "").split(",").filter(Boolean);
  const mode = promptMode(f, signedIn(), shown, read(DISMISSED) === "1");
  if (mode === "allow") return true;
  write(PENDING, f);
  const reason = (ACCESS[f] as Rule).reason ?? "";
  if (mode === "sheet" && opts.sheet !== false) {
    write(SHOWN, [...shown, f].join(","));
    void import("./ui/signup-prompt").then((m) => m.openSignupPrompt(reason, signupHref("signup"), signupHref("signin")));
  } else {
    void import("./ui/overlay").then((m) =>
      m.toast(reason, { action: { label: "Sign up for free", run: () => location.assign(signupHref("signup")) } }),
    );
  }
  return false;
}
