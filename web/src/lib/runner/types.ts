// Same semantics as the Rust runner (src/runner/mod.rs).

import type { Lang } from "../langs";

export type Outcome = "passed" | "failed" | "error" | "skipped";

export interface TestResult {
  name: string;
  outcome: Outcome;
  /** First line of the failure message. */
  message: string;
  detail: string;
}

export interface RunResult {
  tests: TestResult[];
  passed: number;
  total: number;
  /** Every non-passing test hit NotImplementedError: the starter is untouched. */
  notStarted: boolean;
  timedOut: boolean;
  /** The test that was running when time ran out; null unless timed out and known. */
  stoppedIn: string | null;
  error: string | null;
  /** pytest's stdout and stderr, interleaved. */
  output: string;
  durationMs: number;
  /**
   * Set when code in another language went over its time budget for a large input. The
   * runner stops that test itself, so nothing is restarted.
   */
  budgetMs?: number;
}

/** True when a timed-out run stopped in a `test_large_*` test, one only an efficient answer finishes. */
export function stoppedOnLargeInput(r: Pick<RunResult, "timedOut" | "stoppedIn">): boolean {
  return r.timedOut && (r.stoppedIn?.startsWith("test_large_") ?? false);
}

export interface RunInput {
  /** `test_problem.py`; it imports from `solution`. */
  test: string;
  /** The learner's code, staged as `solution.py`. */
  code: string;
  /** Set when `code` is in another language: the problem's Python starter, which the bridge reads signatures from. */
  foreign?: { lang: Exclude<Lang, "python">; pyStarter: string; indent?: number };
}

export type LoadStage = "pyodide" | "pytest" | "ready";

/** A compiled language's build: bytes of the compiler fetched so far, the first time it loads. */
export interface BuildProgress {
  done: number;
  total: number;
}

export interface LoadProgress {
  stage: LoadStage;
  elapsedMs: number;
}

export interface Completion {
  name: string;
  /** jedi's type: function, class, module, keyword, statement, param, ... */
  type: string;
  /** Text to insert after what is already typed. */
  complete: string;
  signature: string;
}

export interface Signature {
  name: string;
  params: string[];
  /** Index of the parameter under the cursor, or null. */
  index: number | null;
  doc: string;
}

/** Editor positions: `line` is 1-based, `col` is 0-based (jedi's convention). */
export interface Position {
  code: string;
  line: number;
  col: number;
}

export function green(r: RunResult): boolean {
  return r.total > 0 && r.passed === r.total;
}
