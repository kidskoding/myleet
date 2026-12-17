// The interviewer follow-up on the result sheet: which order its choices show in, and whether
// this attempt already had one. The question is picked in crates/core/src/followup.rs, and the
// lines the sheet shows once it's answered live in sheet-note.ts.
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

/** Whether `attempt` already had a follow-up, so submitting the same pass again can't re-ask it. */
export function askedOn(events: string, attempt: string): boolean {
  return events.split("\n").some((l) => {
    if (!l.includes('"follow_up"')) return false;
    try {
      const e = JSON.parse(l) as { kind?: string; attempt?: string };
      return e.kind === "follow_up" && e.attempt === attempt;
    } catch {
      return false;
    }
  });
}
