// The Tests tab: the Python load card, running rows, results with the failing rows open
// (Input / Expected / Got, printed output, a Line N jump), timeouts and errors, and the
// learner's own custom cases under the suite.

import type { Failure } from "../../lib/editor/failure";
import type { SpeedVerdict } from "../../lib/runner/speed";
import { stoppedOnLargeInput, type BuildProgress, type RunResult } from "../../lib/runner/types";
import { icon } from "./icons";
import { h } from "./ui";

export type StepState = "ok" | "now" | "wait" | "off" | "err";

export interface LoadState {
  python: StepState;
  pythonPct: number;
  mbDone: number;
  mbTotal: number;
  smarts: StepState;
  lint: StepState;
  error: string | null;
  /** Python has loaded on this device before, so the download comes from the browser's cache. */
  cached: boolean;
}

export interface CaseRow {
  input: string;
  mine: string | null;
  ref: string | null;
  error: string | null;
}

const MANY = 30;

export function loadCard(s: LoadState, retry: () => void): HTMLElement {
  if (s.python === "err") {
    return h(
      "div",
      { class: "loadcard err", role: "alert" },
      h("strong", {}, "Couldn't download Python. Your code is safe"),
      `The tests need Python, which loads from the internet the first time${s.error ? ` (${s.error})` : ""}. The editor keeps working`,
      h("div", {}, h("button", { class: "btn btn-secondary btn-sm", onclick: retry }, "Retry")),
    );
  }
  const offline = navigator.onLine === false && s.python !== "ok";
  const note = loadNote(s, offline);
  const step = (st: StepState, text: string) =>
    h("li", { class: st }, st === "ok" ? h("span", { html: icon("check", 13, "icon-xs") }) : st === "now" ? null : h("span", { html: icon("circle-dashed", 13, "icon-xs") }), text);
  const pct = Math.round(s.pythonPct);
  return h(
    "div",
    { class: "loadcard", role: "status", "aria-live": "polite" },
    h("strong", {}, note.title),
    note.body,
    h("div", { class: "bar", role: "progressbar", "aria-valuenow": pct, "aria-valuemin": 0, "aria-valuemax": 100, "aria-label": s.cached ? "Starting Python" : "Python download" }, h("span", { style: `width:${pct}%` })),
    h(
      "ul",
      { class: "loadsteps" },
      step("ok", "Editor and highlighting"),
      step(s.python, s.python === "ok" ? "Python runtime (Pyodide)" : `Python runtime (Pyodide), ${pct}%`),
      step(s.smarts, s.smarts === "off" ? "Autocomplete unavailable" : "Autocomplete and hover docs (jedi), after Python"),
      step(s.lint, s.lint === "off" ? "Lint unavailable" : "Lint and format (ruff)"),
    ),
  );
}

/** The load card's heading and line: the download on a first visit, a quick start after that. */
export function loadNote(s: LoadState, offline: boolean): { title: string; body: string } {
  if (s.cached) return { title: "Starting Python", body: "Python is already saved on this device, so this takes a few seconds. You can start typing now" };
  if (offline) return { title: "Python needs one online visit", body: "You're offline and Python isn't saved on this device yet. Keep writing, and Run will work after one visit with a connection" };
  return {
    title: "Getting Python ready for the tests",
    body: `Python downloads once, on your first visit: ${s.mbDone.toFixed(1)} of ${s.mbTotal.toFixed(1)} MB so far. You can start typing now. Run unlocks when the download finishes, and Python stays saved for later visits, even offline`,
  };
}

export function testNames(test: string): string[] {
  return [...test.matchAll(/^def (test_\w+)\s*\(/gm)].map((m) => m[1]!);
}

const testCount = (names: string[]) => (names.length ? `${names.length} tests` : "");

export function runningRows(names: string[]): HTMLElement {
  return h(
    "div",
    {},
    h("div", { class: "tsum", role: "status" }, h("span", { class: "big" }, "Running"), h("span", { class: "muted" }, testCount(names))),
    h(
      "ul",
      { class: "tests" },
      names.map((n) => h("li", {}, h("details", { class: "trow", "data-s": "run" }, h("summary", {}, h("span", { class: "st" }), h("span", { class: "tname" }, n), h("span", { class: "tms" }))))),
    ),
  );
}

/** A compiled language's build before the tests start: the compiler's first download, then the build. */
export function buildStage(rows: HTMLElement, label: string, p: BuildProgress | null): void {
  const mb = (n: number) => Math.round(n / 1e6);
  const note = p && p.total && p.done < p.total ? `Getting the ${label} compiler, ${mb(p.done)} of ${mb(p.total)} MB. This happens once` : "Building your code";
  setStage(rows, "Compiling", note);
}

export function runStage(rows: HTMLElement, names: string[]): void {
  setStage(rows, "Running", testCount(names));
}

function setStage(rows: HTMLElement, big: string, note: string): void {
  rows.querySelector(".tsum .big")!.textContent = big;
  rows.querySelector(".tsum .muted")!.textContent = note;
}

export function agoText(ranAt: number, now = Date.now()): string {
  const s = Math.round((now - ranAt) / 1000);
  if (s < 2) return "just now";
  if (s < 60) return `ran ${s} s ago`;
  const m = Math.round(s / 60);
  return `ran ${m} min ago`;
}

function failureDetail(f: Failure, step: HTMLElement | null = null): HTMLElement {
  return h(
    "div",
    { class: "tdetail" },
    f.input ? [h("span", { class: "k" }, "Input"), h("pre", {}, f.input)] : null,
    f.expected !== null ? [h("span", { class: "k" }, "Expected"), h("pre", { class: "exp" }, f.expected)] : null,
    f.got !== null ? [h("span", { class: "k" }, "Got"), h("pre", { class: "got" }, f.got)] : null,
    f.error ? [h("span", { class: "k" }, "Error"), h("pre", { class: "got" }, f.error)] : null,
    f.printed ? [h("span", { class: "k" }, "Printed"), h("pre", {}, f.printed)] : null,
    step,
  );
}

/**
 * The speed check's line under a green run: a quiet note while it times the answer and when it
 * scales as expected, a warning when it passes but grows faster than the problem expects.
 */
export function speedRow(v: SpeedVerdict | "checking"): HTMLElement {
  if (v === "checking") return h("p", { class: "speed checking" }, "Checking how your answer scales on bigger inputs");
  const gauge = h("span", { html: icon("gauge", 15, "icon-sm") });
  if (!v.slow) return h("p", { class: "speed" }, gauge, `Your answer scales like the ${v.expected} this problem expects!`);
  return h(
    "p",
    { class: "speed slow" },
    gauge,
    h("span", {}, h("strong", {}, `Passed, but slower than ${v.expected}`), `${v.measured ? `Your code's time grew like ${v.measured}` : "Your code's time grew faster than that"} as the input doubled. Look for an approach with a better time complexity`),
  );
}

export function renderResults(
  r: RunResult,
  fails: Failure[],
  o: {
    ranAt: number;
    submit: boolean;
    cases: CaseRow[];
    onJump(line: number): void;
    onNext(): void;
    allPass: boolean;
    /** Opens the step-through viewer on a test (Python only); the first failing one without a name. */
    onStep?: ((test?: string) => void) | undefined;
  },
): HTMLElement {
  if (r.timedOut) {
    const slow = stoppedOnLargeInput(r);
    return h(
      "div",
      {},
      h(
        "div",
        { class: "tsum bad", role: "alert" },
        h("span", { class: "big" }, slow ? "Too slow for a large input" : `Stopped after ${Math.round(r.durationMs / 1000)} s`),
        h(
          "span",
          { class: "muted" },
          slow
            ? `Your code didn't finish ${r.stoppedIn}, which uses a big input. Look for an approach with a better time complexity`
            : `${r.stoppedIn ?? "The tests"} never finished. That usually means a loop that never ends, so check what makes your while condition false`,
        ),
      ),
      h(
        "pre",
        { class: "trace" },
        r.budgetMs
          ? `TimeoutError: your code took longer than the ${r.budgetMs} ms this device allows for a large input`
          : "TimeoutError: the test run went past the time limit, so Python was stopped and restarted",
      ),
    );
  }
  if (r.error || (r.total === 0 && !r.tests.length)) {
    return h(
      "div",
      {},
      h("div", { class: "tsum bad", role: "alert" }, h("span", { class: "big" }, "Couldn't run the tests"), h("span", { class: "muted" }, r.error ?? "pytest didn't find any tests to run")),
      h("pre", { class: "trace" }, r.output.trim()),
    );
  }
  const collect = r.tests.find((t) => t.outcome === "error" && !t.name.startsWith("test_"));
  if (collect) {
    const f = fails.find((x) => x.test === collect.name);
    const syntax = /SyntaxError|IndentationError/.test(collect.detail);
    return h(
      "div",
      {},
      h(
        "div",
        { class: "tsum bad", role: "alert" },
        h("span", { class: "big" }, syntax ? `Syntax error${f?.line ? ` on line ${f.line}` : ""}` : "Your file couldn't load"),
        h("span", { class: "muted" }, f?.error ?? collect.message),
        f?.line ? h("button", { class: "btn btn-ghost btn-sm grow", onclick: () => o.onJump(f.line!) }, `Line ${f.line}`) : null,
      ),
      h("pre", { class: "trace" }, collect.detail.split("\n").filter((l) => /^E\s/.test(l)).map((l) => l.replace(/^E\s{1,3}/, "")).join("\n") || collect.detail),
    );
  }
  const green = r.total > 0 && r.passed === r.total;
  const failing = r.tests.filter((t) => t.outcome !== "passed");
  const passing = r.tests.filter((t) => t.outcome === "passed");
  const ms = `${Math.round(r.durationMs)} ms`;
  const stepBtn = (test?: string) =>
    o.onStep
      ? h(
          "button",
          { class: `btn btn-ghost btn-sm${test ? " step-one" : " grow"}`, type: "button", onclick: (e: Event) => (e.preventDefault(), o.onStep?.(test)) },
          h("span", { html: icon("play", 14, "icon-sm") }),
          test ? "Step through this test" : "Step through",
        )
      : null;
  // The untouched starter is a state to begin from, not a set of failures, so it reads neutral.
  const head = green
    ? h("div", { class: "tsum ok", role: "status" }, h("span", { class: "big" }, `All ${r.total} tests passed`), h("span", { class: "muted", "data-ago": o.ranAt }, ms), stepBtn())
    : r.notStarted
      ? h("div", { class: "tsum idle", role: "status" }, h("span", { class: "big" }, "Not started yet"), h("span", { class: "muted" }, "Every test hit NotImplementedError. Replace the raise line with your code to get started"))
      : h(
          "div",
          { class: "tsum bad", role: "status" },
          h("span", { class: "big" }, `${r.passed} of ${r.total} passed`),
          h("span", { class: "muted", "data-ago": o.ranAt }, `${agoText(o.ranAt)}, ${ms}`),
          stepBtn(),
          h("button", { class: `btn btn-ghost btn-sm${o.onStep ? "" : " grow"}`, onclick: o.onNext }, "Next failure ", h("kbd", {}, "F8")),
        );

  const rows: HTMLElement[] = [];
  failing.forEach((t, i) => {
    const f = fails.find((x) => x.test === t.name);
    const det = h(
      "details",
      { class: "trow", "data-s": r.notStarted ? "todo" : "fail", open: i === 0 && !r.notStarted },
      h(
        "summary",
        {},
        h("span", { class: "st", html: icon(r.notStarted ? "circle-dashed" : "x", 15, "icon-sm") }),
        h("span", { class: "tname", title: t.name }, t.name),
        h("span", { class: "tms" }, f?.line ? h("button", { onclick: (e: Event) => (e.preventDefault(), o.onJump(f.line!)), "aria-label": `Jump to line ${f.line}` }, `Line ${f.line}`) : ""),
      ),
      f ? failureDetail(f, r.notStarted ? null : stepBtn(t.name)) : h("div", { class: "tdetail" }, h("pre", {}, t.message || t.detail), r.notStarted ? null : stepBtn(t.name)),
    );
    rows.push(h("li", {}, det));
  });
  const passRow = (name: string, i: number) =>
    h(
      "li",
      {},
      h(
        "details",
        { class: "trow", "data-s": "pass", style: `--i:${i}` },
        h("summary", {}, h("span", { class: "st", html: icon("check", 15, "icon-sm") }), h("span", { class: "tname", title: name }, name), h("span", { class: "tms" }, "passed")),
        h("div", { class: "tdetail" }, h("span", { class: "k" }, "Passed")),
      ),
    );
  const list = h("ul", { class: "tests" }, rows);
  if (r.tests.length >= MANY && !green) {
    const more = h(
      "li",
      { class: "more-passed" },
      `${passing.length} more passed. `,
      h(
        "button",
        {
          onclick: () => {
            more.replaceWith(...passing.map((t, i) => passRow(t.name, i)));
          },
        },
        "Show them",
      ),
    );
    list.append(more);
  } else passing.forEach((t, i) => list.append(passRow(t.name, i + failing.length)));

  const cases = o.cases.length
    ? [
        h("p", { class: "cases-h" }, "Your cases (not scored)"),
        h(
          "ul",
          { class: "tests" },
          o.cases.map((c) => {
            const same = c.error === null && c.ref !== null && c.mine === c.ref;
            const s = c.error ? "fail" : c.ref === null ? "idle" : same ? "pass" : "fail";
            return h(
              "li",
              {},
              h(
                "details",
                { class: "trow", "data-s": s },
                h(
                  "summary",
                  {},
                  h("span", { class: "st", html: s === "pass" ? icon("check", 15, "icon-sm") : s === "fail" ? icon("x", 15, "icon-sm") : "" }),
                  h("span", { class: "tname" }, c.input),
                  h("span", { class: "tms" }, c.error ? "error" : c.ref === null ? "no reference" : same ? "matches" : "differs"),
                ),
                h(
                  "div",
                  { class: "tdetail" },
                  h("span", { class: "k" }, "Your return"),
                  h("pre", { class: same ? "" : "got" }, c.error ?? c.mine ?? ""),
                  c.ref !== null ? [h("span", { class: "k" }, "Reference returns"), h("pre", { class: "exp" }, c.ref)] : null,
                ),
              ),
            );
          }),
        ),
      ]
    : [];
  return h("div", {}, head, list, cases);
}
