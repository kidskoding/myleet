// Result sheet copy the workspace owns (the personal note comes from lib/sheet-note).

/** A pass after a miss earlier the same day: the ladder holds, so the sheet doesn't call it clean. */
/** `clock` is null when the timer never started, so the title makes no time claim. */
export function retryResult(f: { clock: string | null; level: number; back: string; guest?: boolean }): { title: string; body: string } {
  const title = f.clock ? `Passed on a retry in ${f.clock}` : "Passed on a retry";
  // A guest has no review schedule, so the line says what an account would do.
  if (f.guest) return { title, body: `Nice recovery! You missed it earlier today, so this pass doesn't count as clean yet. With an account, it would come back for review ${f.back}` };
  return { title, body: `Nice recovery! You missed it earlier today, so it stays on level ${Math.max(1, f.level)} and comes back ${f.back}. A clean pass on a later day moves it up` };
}

/**
 * What a same-day retry's sheet keeps of the personal parts. The skill model still reads the pass
 * as clean, so the personal note and "What this changes" (which counts clean passes and moves the
 * topic up) would contradict the retry headline; they stay off until the model knows about retries.
 */
export function forRetry<E extends { note: string | null }>(retried: boolean, extras: E | null): { extras: E | null; changes: boolean } {
  return retried ? { extras: extras && { ...extras, note: null }, changes: false } : { extras, changes: true };
}

/** True when the miss happened on the same local day as now. */
export function sameDay(a: number, b: number): boolean {
  return new Date(a).toDateString() === new Date(b).toDateString();
}
