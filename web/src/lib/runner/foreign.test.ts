import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { loadPyodide, type PyodideAPI } from "pyodide";
import { beforeAll, describe, expect, it } from "vitest";
import { failures } from "../editor/failure";
import { starterFor } from "../langs";
import { ROOT } from "../test-util";
import type { ProblemFiles } from "../types";
import { bootPython, runTests } from "./engine";
import { loadForeign } from "./foreign";
import { JS_SOLUTIONS, TS_SOLUTIONS } from "./fixtures/js-solutions";

const problem = (id: string) => JSON.parse(readFileSync(join(ROOT, "public/data/problems", `${id}.json`), "utf8")) as ProblemFiles;
const libDir = join(ROOT, "public/data/lib");
const lib = Object.fromEntries(readdirSync(libDir).map((f) => [f, readFileSync(join(libDir, f), "utf8")]));

let py: PyodideAPI;

beforeAll(async () => {
  py = await loadPyodide({ packageCacheDir: join(ROOT, "node_modules/.cache/pyodide") });
  await bootPython(py, lib);
}, 180_000);

async function run(lang: "javascript" | "typescript", id: string, code: string) {
  const p = problem(id);
  return runTests(py, p.test, code, undefined, await loadForeign(lang, code, p.starter));
}

describe("JavaScript through the bridge", () => {
  for (const [id, code] of Object.entries(JS_SOLUTIONS)) {
    it(`passes ${id}`, async () => {
      const r = await run("javascript", id, code);
      const failed = r.tests.filter((t) => t.outcome !== "passed");
      expect(failed.map((t) => `${t.name}: ${t.message}`)).toEqual([]);
      expect(r.error).toBeNull();
      expect(r.total).toBeGreaterThan(0);
      expect(r.timedOut).toBe(false);
    });
  }
});

describe("TypeScript through the bridge", () => {
  for (const [id, code] of Object.entries(TS_SOLUTIONS)) {
    it(`passes ${id}`, async () => {
      const r = await run("typescript", id, code);
      expect(r.tests.filter((t) => t.outcome !== "passed").map((t) => `${t.name}: ${t.message}`)).toEqual([]);
      expect(r.total).toBeGreaterThan(0);
    });
  }
});

describe("bridge errors", () => {
  it("reads an untouched starter as not started", async () => {
    const p = problem("two-sum");
    const r = await run("javascript", "two-sum", starterFor("javascript", p.starter));
    expect(r.passed).toBe(0);
    expect(r.notStarted).toBe(true);
  });

  it("shows a thrown error with its line", async () => {
    const r = await run("javascript", "reverse-linked-list", "function reverseList(head) {\n  return head.next.val;\n}");
    const failed = r.tests.find((t) => t.outcome === "failed");
    expect(failed?.message).toMatch(/TypeError: .*\(line 2\)/);
  });

  it("reports a thrown error by its own name and line, without bridge frames", async () => {
    const code = "function twoSum(nums, target) {\n  if (nums[0] < 0) throw new Error('negative ' + nums[0]);\n  return [0, 1];\n}";
    const r = await run("javascript", "two-sum", code);
    expect(r.output).toContain("E       Error: negative -1 (line 2)");
    expect(r.output).not.toContain("_myleet_bridge");
  });

  it("reports a syntax error by its own name", async () => {
    const r = await run("javascript", "two-sum", "function twoSum(nums, target) {\n  return [;\n}");
    expect(r.output).toMatch(/^E\s+SyntaxError: /m);
    expect(r.output).not.toContain("_myleet_bridge");
  });

  it("gives the workspace the thrown error, its line and the call", async () => {
    const code = "function twoSum(nums, target) {\n  if (nums[0] < 0) throw new Error('negative ' + nums[0]);\n  return [0, 1];\n}";
    const f = failures(await run("javascript", "two-sum", code), code, true).find((x) => x.test === "test_two_sum_all_negative");
    expect(f?.error).toBe("Error: negative -1 (line 2)");
    expect(f?.line).toBe(2);
    expect(f?.input).toBe("twoSum([-1, -2, -3, -4, -5], -8)");
  });

  it("gives the workspace a TypeScript syntax error", async () => {
    const code = "function twoSum(nums: number[], target: number): number[] {\n  return [;\n}";
    expect(failures(await run("typescript", "two-sum", code), code, true)[0]?.error).toMatch(/^SyntaxError: /);
  });

  it("names a missing function", async () => {
    const r = await run("javascript", "two-sum", "function twosum() {}");
    expect(r.tests[0]?.message).toContain("twoSum is not defined");
  });

  it("surfaces a syntax error like Python's", async () => {
    const r = await run("javascript", "two-sum", "function twoSum(nums, target) {\n  return [;\n}");
    expect(r.passed).toBe(0);
    expect(r.output).toContain("SyntaxError");
  });

  it("passes None in as null", async () => {
    const code = "function reverseList(head) {\n  if (head === null) return null;\n  let prev = null;\n  while (head !== null) { const n = head.next; head.next = prev; prev = head; head = n; }\n  return prev;\n}";
    const r = await run("javascript", "reverse-linked-list", code);
    expect(r.tests.filter((t) => t.outcome !== "passed")).toEqual([]);
  });

  it("shows console.log output", async () => {
    const r = await run("javascript", "two-sum", "function twoSum() { console.log('hello', [1, 2]); return [9, 9]; }");
    expect(r.output).toContain("hello [1,2]");
  });

  it("calls a brute force on a large input too slow", async () => {
    const brute = "function containsDuplicate(n) { for (let i = 0; i < n.length; i++) for (let j = i + 1; j < n.length; j++) if (n[i] === n[j]) return true; return false; }";
    const r = await run("javascript", "contains-duplicate", brute);
    expect(r.timedOut).toBe(true);
    expect(r.stoppedIn).toMatch(/^test_large_/);
  });
});

describe("every problem's starter", () => {
  it("loads in JavaScript and TypeScript and fails cleanly", async () => {
    const dir = join(ROOT, "public/data/problems");
    const broken: string[] = [];
    const ids = readdirSync(dir).map((f) => f.replace(/\.json$/, ""));
    for (const [i, id] of ids.entries()) {
      const p = problem(id);
      const lang = i % 2 ? "typescript" : "javascript";
      const starter = starterFor(lang, p.starter);
      if (starter === p.starter) continue;
      const r = runTests(py, p.test, starter, undefined, await loadForeign(lang, starter, p.starter));
      if (r.error || !r.total || !r.notStarted) broken.push(`${id} (${lang}): ${r.error ?? r.output.split("\n").find((l) => /Error/.test(l)) ?? "no tests"}`);
    }
    expect(broken).toEqual([]);
  }, 1_200_000);
});
