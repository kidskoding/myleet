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

/** A block of Python to record for the step-through viewer. */
export interface TraceInput {
  code: string;
  /** Code that runs first, untraced: a note's earlier blocks. */
  before?: string[];
  /**
   * Record the learner's solution (`code`) while one test from `src` runs, instead of running
   * `code` as a block. Only the solution's own lines are recorded.
   */
  test?: { src: string; name: string };
}

/**
 * A value in a trace: a number, bool or null as itself; `["s", text, kind?]` for a string or
 * something shown as text (`kind` is "int", "float" or "fn"); `["r", id]` for an object.
 */
export type TraceValue = number | boolean | null | ["s", string, string?] | ["r", number];

/** An object's contents at one step. `n` is its full length where `v` may be cut short. */
export type TraceObject =
  | { t: "seq"; c: "list" | "tuple" | "deque"; n: number; v: TraceValue[] }
  | { t: "set"; c: string; n: number; v: TraceValue[] }
  | { t: "map"; c: string; n: number; v: [TraceValue, TraceValue][] }
  | { t: "obj"; c: string; v: [string, TraceValue][] }
  | { t: "repr"; c: string; v: string };

export interface TraceFrame {
  /** Unique per call, so a recursive call is a new frame. */
  id: number;
  /** Function name, or "<module>". */
  n: string;
  l: number;
  /** Index into `Trace.objects` of this frame's `[name, value]` pairs. */
  v: number;
  /** Index into `Trace.objects` of the function's parameter names; absent at the top level. */
  p?: number;
}

export interface TraceStep {
  l: number;
  /**
   * "call" enters a function, "return" leaves it with `r`, "yield" is a generator handing back
   * `r`, "exception" raised `x`, and "unwind" leaves a function because the exception named in
   * `x[0]` passes through it.
   */
  e: "line" | "call" | "return" | "yield" | "exception" | "unwind";
  /** The call stack, outermost first. */
  f: TraceFrame[];
  /** Each object reached this step: `[id, index into Trace.objects]`. */
  h: [number, number][];
  /** Characters of `Trace.output` printed by this step. */
  o: number;
  r?: TraceValue;
  x?: [string, string];
  more?: boolean;
}

export interface Trace {
  steps: TraceStep[];
  /** Interned contents: objects and frame variable lists. */
  objects: unknown[];
  output: string;
  /** An exception that ended the run, with the line it came from. */
  error: { type: string; message: string; line: number } | null;
  /** The run went past the step limit and stopped. */
  truncated: boolean;
}
