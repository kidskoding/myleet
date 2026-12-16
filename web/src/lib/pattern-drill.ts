// Pattern drills: problems from one technique until three clean passes in a row show it
// stuck. The drill itself lives in `pattern_drill` events and the pick in crates/core
// pattern.rs; this file turns them into links, copy and event lines.
import { appendEvent } from "./progress";
import { noteHref, problemHref } from "./routes";
import { midSentence } from "./schedule";
import type { TrainerApi } from "./trainer";
import type { PatternDrill } from "./types";

/** The query parameter that marks a problem as opened from a pattern drill. */
export const PATTERN_PARAM = "pattern";

export const drillKey = (d: { module: string; technique: string }): string => `${d.module}/${d.technique}`;

/** The workspace link for the drill's next problem, or null once it stuck. */
export function drillNextHref(d: PatternDrill): string | null {
  const n = d.next;
  if (!n) return null;
  const base = problemHref(n.problem.id, n.mode);
  return `${base}${base.includes("?") ? "&" : "?"}${PATTERN_PARAM}=${encodeURIComponent(drillKey(d))}`;
}

export const drillNoteHref = (d: PatternDrill): string | null => (d.next?.note ? noteHref(d.next.note) : null);

/** "2 of 3 clean in a row". */
export const streakText = (d: PatternDrill): string => `${d.streak} of ${d.need} clean in a row`;

/** "You have 2 of 3 clean passes in a row", for copy that needs a whole sentence. */
export const streakSentence = (d: PatternDrill): string => `You have ${d.streak} of ${d.need} clean ${d.need === 1 ? "pass" : "passes"} in a row`;

/** One sentence on where the drill stands, for Today and the result sheet. */
export function drillLine(d: PatternDrill): string {
  if (d.stuck_ms !== null) return `You passed ${d.need} problems clean in a row on ${midSentence(d.technique_title)}, so this pattern stuck`;
  if (!d.steps.length) return `Pass ${d.need} problems clean in a row and the drill ends. It starts easy and steps up as you go`;
  const left = d.need - d.streak;
  if (d.streak === 0) return `The last try wasn't clean, so the streak starts over. ${left} clean ${left === 1 ? "pass ends" : "passes end"} it`;
  return `${left} more clean ${left === 1 ? "pass ends" : "passes end"} the drill`;
}

export const isRunning = (d: PatternDrill | null): boolean => !!d && d.stuck_ms === null;

/** A finished drill stays on Today for a day so the finish gets seen. */
export const justStuck = (d: PatternDrill | null, now: number): d is PatternDrill =>
  !!d && d.stuck_ms !== null && now - d.stuck_ms < 86_400_000;

export function drillEvent(t: TrainerApi, key: string, action: "start" | "stop", now?: number): string {
  return t.eventLine({ kind: "pattern_drill", problem: "", attempt: "", mode: "drill", data: { technique: key, action }, ...(now === undefined ? {} : { now }) });
}

/** Starts a drill on `key` (module/technique) and returns it with its first pick. */
export async function startDrill(t: TrainerApi, key: string): Promise<PatternDrill | null> {
  const events = await appendEvent(drillEvent(t, key, "start"));
  return t.patternDrill(events);
}

export async function stopDrill(t: TrainerApi, key: string): Promise<void> {
  await appendEvent(drillEvent(t, key, "stop"));
}
