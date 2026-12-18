// The later sign-up nudge: a guest who solved problems on an earlier day and comes back
// gets one quiet toast a day. Those problems live only in this browser, and with an account
// they would be coming back for review by now. Pure parts here, tested; shell.ts shows it.
import { attempts, type Ev } from "./attempts";
import { localDay } from "./streak";

/** The day the nudge last showed, so it shows at most once a day. */
export const KEEP_KEY = "myleet:keep-nudge";

/** Distinct problems passed on a day before `today`. */
export function solvedBefore(evs: Ev[], today: string): number {
  return new Set(attempts(evs).filter((a) => a.passed && a.end !== null && localDay(new Date(a.end)) < today).map((a) => a.problem)).size;
}

/** The toast's words, or null when there is nothing to keep or it already showed today. */
export function keepNudge(evs: Ev[], today: string, lastShown: string | null): string | null {
  if (lastShown === today) return null;
  const n = solvedBefore(evs, today);
  if (!n) return null;
  return n === 1
    ? "Welcome back! The problem you solved on an earlier visit is saved only in this browser. Make a free account to keep it, and we'll bring it back when it's due for review"
    : `Welcome back! The ${n} problems you've solved are saved only in this browser. Make a free account to keep them, and we'll bring each one back when it's due for review`;
}
