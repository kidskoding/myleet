import { describe, expect, it } from "vitest";
import { failedTests, testsValue } from "./mistakes";
import type { RunResult, TestResult } from "./runner/types";

const ok = (name: string): TestResult => ({ name, outcome: "passed", message: "", detail: "" });
const bad = (name: string, message: string, detail = ""): TestResult => ({ name, outcome: "failed", message, detail });

function run(tests: TestResult[], extra: Partial<RunResult> = {}): RunResult {
  const passed = tests.filter((t) => t.outcome === "passed").length;
  return { tests, passed, total: tests.length, notStarted: false, timedOut: false, stoppedIn: null, error: null, output: "", durationMs: 10, ...extra };
}

describe("failedTests", () => {
  it("records wrong answers, exception classes and missing values once per test", () => {
    const r = run([
      ok("test_example"),
      bad("test_empty_input", "AssertionError: assert 1 == 0"),
      bad("test_single", "IndexError: list index out of range", "def f():\nE   IndexError: list index out of range"),
      bad("test_tree", "AttributeError: 'NoneType' object has no attribute 'val'"),
    ]);
    expect(failedTests(r)).toEqual([
      { name: "test_empty_input", how: "wrong" },
      { name: "test_single", how: "IndexError" },
      { name: "test_tree", how: "AttributeError:none" },
    ]);
    expect(testsValue(failedTests(r))).toBe("test_empty_input:wrong test_single:IndexError test_tree:AttributeError:none");
  });

  it("ignores an untouched starter and NotImplementedError", () => {
    expect(failedTests(run([bad("test_a", "NotImplementedError")], { notStarted: true }))).toEqual([]);
    expect(failedTests(run([bad("test_a", "NotImplementedError")]))).toEqual([]);
  });

  it("tells a slow answer on a large input from a loop that never ends", () => {
    expect(failedTests(run([ok("test_a")], { timedOut: true, stoppedIn: "test_large_n" }))).toEqual([{ name: "test_large_n", how: "slow" }]);
    expect(failedTests(run([ok("test_a")], { timedOut: true, stoppedIn: "test_cycle" }))).toEqual([{ name: "test_cycle", how: "hang" }]);
  });

  it("reads a JavaScript stack overflow as recursion too deep", () => {
    expect(failedTests(run([bad("test_deep", "RangeError: Maximum call stack size exceeded")]))).toEqual([{ name: "test_deep", how: "RecursionError" }]);
  });
});
