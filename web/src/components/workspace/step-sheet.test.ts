import { describe, expect, it } from "vitest";
import type { Failure } from "../../lib/editor/failure";
import type { Trace, TestResult } from "../../lib/runner/types";
import { stepOrder, testCall, testEndNote } from "./step-sheet";

const t = (name: string, outcome: TestResult["outcome"]): TestResult => ({ name, outcome, message: "", detail: "" });
const trace = (error: Trace["error"] = null): Trace => ({ steps: [], objects: [], output: "", error, truncated: false });
const fail = (f: Partial<Failure>): Failure => ({ test: "test_a", line: null, fromTraceback: false, input: null, expected: null, got: null, error: null, printed: "", ...f });

describe("stepOrder", () => {
  it("puts failing tests first and large-input tests last in each group", () => {
    const tests = [t("test_large_end", "failed"), t("test_a", "passed"), t("test_b", "failed"), t("test_large_x", "passed"), t("test_c", "passed")];
    expect(stepOrder(tests)).toEqual({ failing: ["test_b", "test_large_end"], passing: ["test_a", "test_c", "test_large_x"] });
  });

  it("leaves out a collection error, which isn't a test", () => {
    expect(stepOrder([t("solution.py", "error"), t("test_a", "passed")]).failing).toEqual([]);
  });
});

describe("testEndNote", () => {
  it("says the test passed", () => {
    expect(testEndNote("test_a", true, undefined, trace())).toEqual({ text: "That was the last step, and `test_a` passed" });
  });

  it("compares what came back with what the test expected", () => {
    expect(testEndNote("test_a", false, fail({ got: "[1, 0]", expected: "[0, 1]" }), trace())).toEqual({ text: "Your code returned a different answer than the test expected", bad: true, answer: { got: "[1, 0]", expected: "[0, 1]" } });
  });

  it("names the exception when there was no answer", () => {
    expect(testEndNote("test_a", false, fail({ error: "IndexError: list index out of range" }), trace()).text).toBe("The test stopped with `IndexError: list index out of range`");
    expect(testEndNote("test_a", false, undefined, trace({ type: "AssertionError", message: "", line: 0 })).text).toBe("The test failed with `AssertionError`");
  });
});

describe("testCall", () => {
  it("says what the test calls and what it wants back", () => {
    expect(testCall(fail({ input: "two_sum([2, 7], 9)", expected: "[0, 1]" }))).toBe("`two_sum([2, 7], 9)` should return `[0, 1]`");
    expect(testCall(fail({ input: "two_sum([], 1)" }))).toBe("`two_sum([], 1)`");
    expect(testCall(undefined)).toBe("");
  });
});
