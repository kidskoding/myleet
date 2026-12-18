// "Step through" in the problem workspace: a large dialog that records the learner's solution
// while one test runs (runner/trace.py via trace_call) and plays it back in the same viewer the
// notes use. It opens on the first failing test, and a picker switches to any other test.

import type { Failure } from "../../lib/editor/failure";
import { highlightLines } from "../../lib/editor/highlight";
import type { Trace, TraceInput, TestResult } from "../../lib/runner/types";
import { closeDialog, openDialog } from "../../lib/ui/overlay";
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

/** The last step's note: what came back against what the test wanted. */
export function testEndNote(name: string, passed: boolean, f: Failure | undefined, t: Trace): EndNote {
  if (passed) return { text: `That was the last step, and \`${name}\` passed` };
  if (f?.got !== null && f?.got !== undefined && f.expected !== null) return { text: "Your code returned a different answer than the test expected", bad: true, answer: { got: f.got, expected: f.expected } };
  if (f?.error) return { text: `The test stopped with \`${f.error}\``, bad: true };
  if (t.error) return { text: `The test failed with \`${t.error.type}\`${t.error.message ? `: ${t.error.message}` : ""}`, bad: true };
  return { text: `\`${name}\` failed after this step`, bad: true };
}

/** The dialog's subline: the call the test makes and, when it failed, what it wanted back. */
export function testCall(f: Failure | undefined): string {
  if (!f?.input) return "";
  return f.expected !== null ? `\`${f.input}\` should return \`${f.expected}\`` : `\`${f.input}\``;
}

let open: { dialog: HTMLDialogElement; unmount: (() => void) | null } | null = null;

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
  const closeBtn = h("button", { class: "icon-btn", type: "button", "aria-label": "Close", html: icon("x", 18, "icon-md") });
  const dialog = h(
    "dialog",
    { class: "dlg step-dlg", "aria-labelledby": "step-dlg-title" },
    h("div", { class: "step-dlg-head" }, h("div", { class: "step-dlg-title" }, h("h2", { id: "step-dlg-title" }, "Step through a test"), sub), picker, closeBtn),
    slot,
  );
  document.body.append(dialog);
  open = { dialog, unmount: null };
  const me = open;

  const { mountStepThrough } = await import("../viz/StepThrough");
  if (open !== me) return;
  const show = (name: string) => {
    me.unmount?.();
    const passed = passing.includes(name);
    const fail = o.fails.find((f) => f.test === name);
    const call = testCall(fail);
    sub.replaceChildren(...call.split("`").map((part, i) => (i % 2 ? h("code", {}, part) : part)));
    sub.hidden = !call;
    me.unmount = mountStepThrough(
      slot,
      { code: o.code, lines },
      {
        onClose: close,
        record: () => o.trace({ code: o.code, test: { src: o.test, name } }),
        endNote: (t) => testEndNote(name, passed, fail, t),
        emptyNote: "This test never reached your code, so there's nothing to step through",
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
  if (open) closeDialog(open.dialog);
}
