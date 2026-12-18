// "Step through" in the problem workspace: a large dialog that records the learner's solution
// while one test runs (runner/trace.py via trace_call) and plays it back in the same viewer the
// notes use. It opens on the first failing test, and a picker switches to any other test.

import type { Failure } from "../../lib/editor/failure";
import { highlightLines } from "../../lib/editor/highlight";
import type { Trace, TraceInput, TestResult } from "../../lib/runner/types";
import { closeDialog, openDialog } from "../../lib/ui/overlay";
import { testCalls } from "../../lib/viz/own-input";
import type { EndNote } from "../viz/StepThrough";
import { icon } from "./icons";
import { h } from "./ui";

export interface StepSheetInput {
  /** The problem's test file and the code that ran. */
  test: string;
  code: string;
  tests: TestResult[];
  fails: Failure[];
  /** The test to open on; the first failing test when left out. */
  start?: string | undefined;
  trace(input: TraceInput): Promise<Trace | null>;
}

/** Failing tests first, then passing ones, each in file order. Large-input tests go last in each. */
export function stepOrder(tests: TestResult[]): { failing: string[]; passing: string[] } {
  const large = (n: string) => n.startsWith("test_large_");
  const sort = (names: string[]) => [...names.filter((n) => !large(n)), ...names.filter(large)];
  return {
    failing: sort(tests.filter((t) => t.outcome !== "passed" && t.name.startsWith("test_")).map((t) => t.name)),
    passing: sort(tests.filter((t) => t.outcome === "passed").map((t) => t.name)),
  };
}

/** A value as a code chip, or as plain text when a backtick in it would break the chip. */
const chip = (v: string) => (v.includes("`") ? v : `\`${v}\``);

/** The last step's note: what came back against what the test wanted. */
export function testEndNote(name: string, passed: boolean, f: Failure | undefined, t: Trace): EndNote {
  // The traced test ran alone on a fresh import; the full run shared one module across every test.
  const ranClean = !t.error && !t.truncated;
  if (passed && ranClean) return { text: `That was the last step, and ${chip(name)} passed` };
  if (passed) return { text: `${chip(name)} passed in the full run but failed here on its own, so it depends on what an earlier test left behind`, bad: true };
  if (ranClean) return { text: "This test passes on its own but failed in the full run. Your code keeps something between calls, such as a module-level dict or a list as a default argument, so an earlier test changed what this one saw", bad: true };
  if (f?.got !== null && f?.got !== undefined && f.expected !== null) return { text: "Your code returned a different answer than the test expected", bad: true, answer: { got: f.got, expected: f.expected } };
  if (f?.error) return { text: `The test stopped with ${chip(f.error)}`, bad: true };
  if (t.error) return { text: `The test failed with \`${t.error.type}\`${t.error.message ? `: ${t.error.message.replaceAll("`", "'")}` : ""}`, bad: true };
  return { text: `${chip(name)} failed after this step`, bad: true };
}

/** The dialog's subline: the call the test makes and, when it failed, what it wanted back. */
export function testCall(f: Failure | undefined): string {
  if (!f?.input) return "";
  return f.expected !== null ? `${chip(f.input)} should return ${chip(f.expected)}` : chip(f.input);
}

let open: { dialog: HTMLDialogElement; unmount: (() => void) | null } | null = null;
/** Recordings run one at a time, and a test the learner has moved past is skipped. */
let recording: Promise<unknown> = Promise.resolve();
let wanted = 0;

export async function openStepSheet(o: StepSheetInput): Promise<void> {
  close();
  const { failing, passing } = stepOrder(o.tests);
  const first = o.start ?? failing[0] ?? passing[0];
  if (!first) return;
  const lines = highlightLines(o.code);

  const option = (n: string) => h("option", { value: n, selected: n === first }, n);
  const picker = h(
    "select",
    { class: "step-pick", "aria-label": "Test to step through" },
    failing.length ? h("optgroup", { label: "Failing" }, failing.map(option)) : null,
    passing.length ? h("optgroup", { label: "Passing" }, passing.map(option)) : null,
  );
  const slot = h("div", { class: "step-slot" });
  const sub = h("p", { class: "step-dlg-call" });
  const title = h("h2", { id: "step-dlg-title" }, "Step through a test");
  const closeBtn = h("button", { class: "icon-btn", type: "button", "aria-label": "Close", html: icon("x", 18, "icon-md") });
  const dialog = h(
    "dialog",
    { class: "dlg step-dlg", "aria-labelledby": "step-dlg-title" },
    h("div", { class: "step-dlg-head" }, h("div", { class: "step-dlg-title" }, title, sub), picker, closeBtn),
    slot,
  );
  document.body.append(dialog);
  open = { dialog, unmount: null };
  const me = open;

  const { mountStepThrough } = await import("../viz/StepThrough");
  if (open !== me) return;
  // Calls the learner can start their own input from: the failing ones first, as pytest printed them.
  const failed = o.fails.map((f) => f.input).filter((x): x is string => !!x && !x.includes("..."));
  const seeds = [...new Set([...failed, ...testCalls(o.test, o.code)])];
  const show = (name: string) => {
    me.unmount?.();
    const passed = passing.includes(name);
    const fail = o.fails.find((f) => f.test === name);
    const subline = (call: string) => {
      sub.replaceChildren(...call.split("`").map((part, i) => (i % 2 ? h("code", {}, part) : part)));
      sub.hidden = !call;
    };
    subline(testCall(fail));
    title.textContent = "Step through a test";
    me.unmount = mountStepThrough(
      slot,
      { code: o.code, lines },
      {
        onClose: close,
        record: () => {
          const ticket = ++wanted;
          const run = recording.then(() => (ticket === wanted && open === me ? o.trace({ code: o.code, test: { src: o.test, name } }) : null));
          recording = run.catch(() => null);
          return run;
        },
        endNote: (t) => testEndNote(name, passed, fail, t),
        emptyNote: "This test never reached your code, so there's nothing to step through",
        loadingNote: "Running the test and recording each line",
        own: {
          whole: true,
          seeds,
          examplesLabel: "From the tests",
          name: "test",
          onChange: (call) => {
            title.textContent = call ? "Step through your input" : "Step through a test";
            subline(call ? chip(call) : testCall(fail));
          },
          record: (src) => {
            const ticket = ++wanted;
            const run = recording.then(() => (ticket === wanted && open === me ? o.trace({ code: src.code }) : null));
            recording = run.catch(() => null);
            return run;
          },
        },
      },
    );
  };
  picker.addEventListener("change", () => show(picker.value));
  closeBtn.addEventListener("click", close);
  dialog.addEventListener("close", () => {
    me.unmount?.();
    dialog.remove();
    if (open === me) open = null;
  });
  openDialog(dialog);
  show(first);
  // The viewer takes focus, so the arrow keys step through the code as its first caption says.
  (dialog.querySelector<HTMLElement>(".stp") ?? picker).focus();
}

function close(): void {
  if (!open) return;
  wanted++;
  // A dialog still waiting on the viewer's code was never opened, so it has no close event.
  if (open.dialog.open) closeDialog(open.dialog);
  else open.dialog.remove();
  open = null;
}
