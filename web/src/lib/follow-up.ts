// The interviewer follow-up on the result sheet: which order its choices show in, and what
// the sheet says once it's answered. The question itself is picked in crates/core/src/followup.rs.
import type { FollowUp } from "./types";

export type FollowUpResult = "right" | "missed" | "skipped";

export interface Choice {
  text: string;
  right: boolean;
}

function hash(s: string): number {
  let x = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) x = Math.imul(x ^ s.charCodeAt(i), 0x01000193);
  return x >>> 0;
}

/** The choices in an order fixed by `seed` (the attempt), so the right one isn't always first. */
export function shuffled(f: FollowUp, seed: string): Choice[] {
  const out = f.choices.map((text, i) => ({ text, right: i === 0 }));
  let s = hash(`${seed}:${f.id}`) || 1;
  for (let i = out.length - 1; i > 0; i--) {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    const j = (s >>> 0) % (i + 1);
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

/** The line under the choices once one is picked, ending without a period like all UI text. */
export function verdict(f: FollowUp, right: boolean): string {
  const why = f.why.replace(/\.$/, "");
  return `${right ? "That's right" : "Not quite"}. ${why}`;
}

/** What a miss changes. `due` is the review date after it, `null` for a guest or a problem off the schedule. */
export function missedNote(due: string | null): string {
  return due
    ? `This problem comes back for review on ${due}, and you'll get this question again after a clean pass`
    : "You'll get this question again after your next clean pass";
}
