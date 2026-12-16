// What a run says about how the code failed, as the `tests` value of a `tests_failed`
// event: `name:how` pairs, where how is `wrong`, `slow`, `hang` or the exception class
// (`TypeError:none` when the message blames a missing value). The core turns these
// into habits (crates/core/src/mistakes.rs), so only facts are stored here.
import { stoppedOnLargeInput, type RunResult, type TestResult } from "./runner/types";

export interface FailedTest {
  name: string;
  how: string;
}

/** At most this many tests per event; a run that fails more says little per test. */
const MAX_TESTS = 20;
const MISSING = /NoneType|of null\b|of undefined\b|null pointer|nullptr/;

/** The exception line of a failure, as `failure.ts` reads it: the last `E   SomeError: ...`. */
function errorLine(text: string): string | null {
  const lines = text.split("\n").filter((l) => /^E\s+\w*(Error|Exception)\b/.test(l));
  return lines.length ? lines[lines.length - 1]!.replace(/^E\s+/, "") : null;
}

function howOf(t: TestResult): string | null {
  const text = t.detail || t.message;
  if (/NotImplementedError/.test(text)) return null;
  const err = errorLine(text) ?? (/^\w*(Error|Exception)\b/.test(t.message) ? t.message : null);
  if (!err || /^AssertionError\b/.test(err)) return "wrong";
  const cls = /^(\w+)/.exec(err)?.[1] ?? "Error";
  if (cls === "RangeError" && /call stack/i.test(err)) return "RecursionError";
  return MISSING.test(err) ? `${cls}:none` : cls;
}

/** The failing tests of one run, each once; empty for an untouched starter or a syntax error. */
export function failedTests(r: RunResult): FailedTest[] {
  if (r.notStarted) return [];
  const out = new Map<string, string>();
  for (const t of r.tests) {
    if ((t.outcome !== "failed" && t.outcome !== "error") || !t.name.startsWith("test_")) continue;
    const how = howOf(t);
    if (how) out.set(t.name, how);
  }
  if (r.timedOut && r.stoppedIn?.startsWith("test_")) out.set(r.stoppedIn, stoppedOnLargeInput(r) ? "slow" : "hang");
  return [...out].slice(0, MAX_TESTS).map(([name, how]) => ({ name, how }));
}

export function testsValue(tests: FailedTest[]): string {
  return tests.map((t) => `${t.name}:${t.how}`).join(" ");
}
