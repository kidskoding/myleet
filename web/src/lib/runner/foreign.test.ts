import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { loadPyodide, type PyodideAPI } from "pyodide";
import { beforeAll, describe, expect, it } from "vitest";
import { failures } from "../editor/failure";
import { starterFor } from "../langs";
import { ROOT } from "../test-util";
import type { ProblemFiles } from "../types";
import { bootPython, runTests } from "./engine";
import { loadForeign } from "./foreign";
import { CPP_SOLUTIONS } from "./fixtures/cpp-solutions";
import { JAVA_SOLUTIONS } from "./fixtures/java-solutions";
import { JS_SOLUTIONS, TS_SOLUTIONS } from "./fixtures/js-solutions";
import { useClang } from "./targets/cpp";
import { useJavac } from "./targets/java";

const problem = (id: string) => JSON.parse(readFileSync(join(ROOT, "public/data/problems", `${id}.json`), "utf8")) as ProblemFiles;
const libDir = join(ROOT, "public/data/lib");
const lib = Object.fromEntries(readdirSync(libDir).map((f) => [f, readFileSync(join(libDir, f), "utf8")]));

let py: PyodideAPI;

beforeAll(async () => {
  // The site loads the compiler from a CDN; the tests use the copy bun installed.
  useClang(pathToFileURL(join(ROOT, "node_modules/@yowasp/clang/gen/bundle.js")).href);
  const javac = join(ROOT, "node_modules/@browserrun/java/");
  useJavac(async (f) => new Uint8Array(readFileSync(join(javac, f))));
  py = await loadPyodide({ packageCacheDir: join(ROOT, "node_modules/.cache/pyodide") });
  await bootPython(py, lib);
}, 180_000);

async function run(lang: "javascript" | "typescript" | "cpp" | "java", id: string, code: string) {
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

// Big arguments cross once and stay with the code (see bridge.py), so these check that a
// change on either side between calls still reaches the other.
const KEPT_STARTER = `from tree_node import TreeNode


def bump(nums: list[int]) -> int:
    raise NotImplementedError


def second(nums: list[int]) -> int:
    raise NotImplementedError


def root_val(root: TreeNode | None) -> int:
    raise NotImplementedError


def bump_root(root: TreeNode | None) -> TreeNode | None:
    raise NotImplementedError


def last_left(root: TreeNode | None) -> TreeNode | None:
    raise NotImplementedError


def sum_firsts(a: list[int], b: list[int], c: list[int], d: list[int], e: list[int], f: list[int], g: list[int], h: list[int], i: list[int]) -> int:
    raise NotImplementedError


def sum_roots(a: TreeNode | None, b: TreeNode | None, c: TreeNode | None, d: TreeNode | None, e: TreeNode | None, f: TreeNode | None, g: TreeNode | None, h: TreeNode | None, i: TreeNode | None) -> int:
    raise NotImplementedError
`;

const KEPT_TESTS = `from solution import bump, bump_root, last_left, root_val, second, sum_firsts, sum_roots
from tree_node import TreeNode


def test_lists_changed_on_either_side():
    nums = list(range(1000))
    for i in range(5):
        assert second(nums) == 1
        assert bump(nums) == i + 1
    assert nums[0] == 5
    nums[1] = 99
    assert second(nums) == 99


def test_trees_changed_on_either_side():
    nodes = [TreeNode(i) for i in range(1000)]
    for a, b in zip(nodes, nodes[1:]):
        a.left = b
    root = nodes[0]
    for i in range(5):
        assert root_val(root) == i
        assert bump_root(root) is root
    assert root.val == 5
    root.val = 40
    assert root_val(root) == 40
    assert last_left(root) is nodes[-1]
    nodes[-1].left = TreeNode(7)
    assert last_left(root).val == 7
    assert last_left(nodes[500]) is nodes[-1].left


def chain(val):
    nodes = [TreeNode(val) for _ in range(300)]
    for a, b in zip(nodes, nodes[1:]):
        a.left = b
    return nodes[0]


def test_more_big_arguments_than_the_bridge_keeps():
    lists = [[k] * 300 for k in range(9)]
    trees = [chain(k) for k in range(9)]
    for _ in range(2):
        assert sum_firsts(*lists) == 36
        assert sum_roots(*trees) == 36
    lists = lists[:1] + [[k] * 300 for k in range(10, 18)]
    trees = trees[:1] + [chain(k) for k in range(10, 18)]
    assert sum_firsts(*lists) == 108
    assert sum_roots(*trees) == 108
`;

const KEPT_CODE = {
  javascript: `
function bump(nums) { return ++nums[0]; }
function second(nums) { return nums[1]; }
function rootVal(root) { return root.val; }
function bumpRoot(root) { root.val++; return root; }
function lastLeft(root) { while (root.left) root = root.left; return root; }
function sumFirsts(a, b, c, d, e, f, g, h, i) { return [a, b, c, d, e, f, g, h, i].reduce((s, l) => s + l[0], 0); }
function sumRoots(a, b, c, d, e, f, g, h, i) { return [a, b, c, d, e, f, g, h, i].reduce((s, r) => s + r.val, 0); }`,
  cpp: `
class Solution {
public:
    int bump(vector<int>& nums) { return ++nums[0]; }
    int second(vector<int>& nums) { return nums[1]; }
    int rootVal(TreeNode* root) { return root->val; }
    TreeNode* bumpRoot(TreeNode* root) { root->val++; return root; }
    TreeNode* lastLeft(TreeNode* root) { while (root->left) root = root->left; return root; }
    int sumFirsts(vector<int>& a, vector<int>& b, vector<int>& c, vector<int>& d, vector<int>& e, vector<int>& f, vector<int>& g, vector<int>& h, vector<int>& i) {
        return a[0] + b[0] + c[0] + d[0] + e[0] + f[0] + g[0] + h[0] + i[0];
    }
    int sumRoots(TreeNode* a, TreeNode* b, TreeNode* c, TreeNode* d, TreeNode* e, TreeNode* f, TreeNode* g, TreeNode* h, TreeNode* i) {
        return a->val + b->val + c->val + d->val + e->val + f->val + g->val + h->val + i->val;
    }
};`,
  java: `
class Solution {
    public int bump(int[] nums) { return ++nums[0]; }
    public int second(int[] nums) { return nums[1]; }
    public int rootVal(TreeNode root) { return root.val; }
    public TreeNode bumpRoot(TreeNode root) { root.val++; return root; }
    public TreeNode lastLeft(TreeNode root) { while (root.left != null) root = root.left; return root; }
    public int sumFirsts(int[] a, int[] b, int[] c, int[] d, int[] e, int[] f, int[] g, int[] h, int[] i) {
        return a[0] + b[0] + c[0] + d[0] + e[0] + f[0] + g[0] + h[0] + i[0];
    }
    public int sumRoots(TreeNode a, TreeNode b, TreeNode c, TreeNode d, TreeNode e, TreeNode f, TreeNode g, TreeNode h, TreeNode i) {
        return a.val + b.val + c.val + d.val + e.val + f.val + g.val + h.val + i.val;
    }
}`,
};

describe("arguments the bridge keeps between calls", () => {
  for (const [lang, code] of Object.entries(KEPT_CODE) as ["javascript" | "cpp" | "java", string][]) {
    it(`carries changes both ways in ${lang}`, async () => {
      const r = await runTests(py, KEPT_TESTS, code, undefined, await loadForeign(lang, code, KEPT_STARTER));
      expect(r.tests.map((t) => `${t.name}: ${t.outcome} ${t.message ?? ""}`.trim())).toEqual([
        "test_lists_changed_on_either_side: passed",
        "test_trees_changed_on_either_side: passed",
        "test_more_big_arguments_than_the_bridge_keeps: passed",
      ]);
    }, 60_000);
  }
});

describe("C++ through the bridge", () => {
  for (const [id, code] of Object.entries(CPP_SOLUTIONS)) {
    it(`passes ${id}`, async () => {
      const r = await run("cpp", id, code);
      expect(r.tests.filter((t) => t.outcome !== "passed").map((t) => `${t.name}: ${t.message}`)).toEqual([]);
      expect(r.error).toBeNull();
      expect(r.total).toBeGreaterThan(0);
      expect(r.timedOut).toBe(false);
    }, 60_000);
  }

  const twoSum = (body: string) => `class Solution {\npublic:\n    vector<int> twoSum(vector<int>& nums, int target) {\n${body}\n    }\n};`;
  const message = async (id: string, code: string) => (await run("cpp", id, code)).tests.find((t) => t.outcome !== "passed")?.message ?? "";

  it("reads an untouched starter as not started", async () => {
    const r = await run("cpp", "two-sum", starterFor("cpp", problem("two-sum").starter));
    expect(r.passed).toBe(0);
    expect(r.notStarted).toBe(true);
  }, 60_000);

  it("shows a compile error with its line", async () => {
    const code = twoSum("        return {;");
    const f = failures(await run("cpp", "two-sum", code), code, true)[0];
    expect(f?.error).toBe("CompileError: expected expression (line 4)");
  }, 60_000);

  it("says when a function takes the wrong number of parameters", async () => {
    const code = "class Solution {\npublic:\n    vector<int> twoSum(vector<int>& nums) {\n        return {0, 1};\n    }\n};";
    expect((await run("cpp", "two-sum", code)).output).toContain("E   CompileError: twoSum should take 2 parameters, like the starter code\n");
  }, 60_000);

  it("names a null pointer dereference", async () => {
    const code = "class Solution {\npublic:\n    ListNode* reverseList(ListNode* head) {\n        return head->next->next;\n    }\n};";
    expect(await message("reverse-linked-list", code)).toMatch(/^RuntimeError: member access within null pointer/);
  }, 60_000);

  it("names an index past the end of a vector", async () => {
    expect(await message("two-sum", twoSum("        return {nums[nums.size() + 5], 0};"))).toMatch(/^RuntimeError: .*out of bounds/i);
  }, 60_000);

  it("names an int overflow", async () => {
    expect(await message("two-sum", twoSum("        int big = INT_MAX;\n        big += (int)nums.size();\n        return {big, 0};"))).toContain("signed integer overflow");
  }, 60_000);

  it("names runaway recursion", async () => {
    const code = "class Solution {\npublic:\n    int maxDepth(TreeNode* root) {\n        return 1 + maxDepth(root);\n    }\n};";
    expect(await message("maximum-depth-of-binary-tree", code)).toMatch(/^RecursionError: /);
  }, 60_000);

  it("shows what the code printed", async () => {
    const r = await run("cpp", "two-sum", twoSum('        cout << "size " << nums.size() << endl;\n        return {9, 9};'));
    expect(r.output).toContain("size 4");
  }, 60_000);

  it("calls a brute force on a large input too slow", async () => {
    // Two Sum's large input is small enough that a C++ brute force finishes near the budget, so this uses one it can't.
    const brute = "class Solution {\npublic:\n    bool containsDuplicate(vector<int>& nums) {\n        for (int i = 0; i < (int)nums.size(); i++)\n            for (int j = i + 1; j < (int)nums.size(); j++)\n                if (nums[i] == nums[j]) return true;\n        return false;\n    }\n};";
    const r = await run("cpp", "contains-duplicate", brute);
    expect(r.timedOut).toBe(true);
    expect(r.stoppedIn).toMatch(/^test_large_/);
  }, 60_000);
});

describe("Java through the bridge", () => {
  for (const [id, code] of Object.entries(JAVA_SOLUTIONS)) {
    it(`passes ${id}`, async () => {
      const r = await run("java", id, code);
      expect(r.tests.filter((t) => t.outcome !== "passed").map((t) => `${t.name}: ${t.message}`)).toEqual([]);
      expect(r.error).toBeNull();
      expect(r.total).toBeGreaterThan(0);
      expect(r.timedOut).toBe(false);
    }, 60_000);
  }

  const twoSum = (body: string) => `class Solution {\n    public int[] twoSum(int[] nums, int target) {\n${body}\n    }\n}`;
  const message = async (id: string, code: string) => (await run("java", id, code)).tests.find((t) => t.outcome !== "passed")?.message ?? "";

  it("reads an untouched starter as not started", async () => {
    const r = await run("java", "two-sum", starterFor("java", problem("two-sum").starter));
    expect(r.passed).toBe(0);
    expect(r.notStarted).toBe(true);
  }, 60_000);

  it("shows a compile error with its line", async () => {
    const code = twoSum("        return new int[] {;");
    const f = failures(await run("java", "two-sum", code), code, true)[0];
    expect(f?.error).toMatch(/^CompileError: .* \(line 3\)$/);
  }, 60_000);

  it("says when a method takes the wrong number of parameters", async () => {
    const code = "class Solution {\n    public int[] twoSum(int[] nums) {\n        return new int[] {0, 1};\n    }\n}";
    expect((await run("java", "two-sum", code)).output).toContain("E   CompileError: twoSum should take 2 parameters, like the starter code\n");
  }, 60_000);

  it("recovers when the compiler itself gives up", async () => {
    const bad = twoSum('        @SuppressWarnings("unchecked") int x = 0;\n        return new int[] {x, 1};');
    expect((await run("java", "two-sum", bad)).output).toContain("CompileError: ");
    const r = await run("java", "two-sum", JAVA_SOLUTIONS["two-sum"]!);
    expect(r.passed).toBe(r.total);
  }, 60_000);

  it("names a null pointer dereference", async () => {
    const code = "class Solution {\n    public ListNode reverseList(ListNode head) {\n        return head.next.next.next.next;\n    }\n}";
    expect(await message("reverse-linked-list", code)).toMatch(/^NullPointerException: /);
  }, 60_000);

  it("names an index past the end of an array", async () => {
    expect(await message("two-sum", twoSum("        return new int[] {nums[nums.length + 5], 0};"))).toMatch(/^ArrayIndexOutOfBoundsException: /);
  }, 60_000);

  it("names an exception the code throws", async () => {
    expect(await message("two-sum", twoSum('        throw new IllegalStateException("no pair");'))).toBe("IllegalStateException: no pair");
  }, 60_000);

  it("suggests long when a test passes a number past an int", async () => {
    const code = "class Solution {\n    public int reverseBits(int n) {\n        return n;\n    }\n}";
    expect(await message("reverse-bits", code)).toBe("OverflowError: a test passed 4294967295, which doesn't fit in an int. Try long");
  }, 60_000);

  it("reads the starter's method when an overload of it comes first", async () => {
    const code = [
      "class Solution {",
      "    private long reverseBits(long n, int bits) {",
      "        long r = 0;",
      "        for (int i = 0; i < bits; i++, n >>= 1) r = (r << 1) | (n & 1);",
      "        return r;",
      "    }",
      "",
      "    public long reverseBits(long n) {",
      "        return reverseBits(n, 32);",
      "    }",
      "}",
    ].join("\n");
    const r = await run("java", "reverse-bits", code);
    expect(r.passed).toBe(r.total);
  }, 60_000);

  it("names runaway recursion", async () => {
    const code = "class Solution {\n    public int maxDepth(TreeNode root) {\n        return 1 + maxDepth(root);\n    }\n}";
    expect(await message("maximum-depth-of-binary-tree", code)).toMatch(/^StackOverflowError: /);
  }, 60_000);

  it("shows what the code printed", async () => {
    const r = await run("java", "two-sum", twoSum('        System.out.println("size " + nums.length);\n        return new int[] {9, 9};'));
    expect(r.output).toContain("size 4");
  }, 60_000);

  it("calls a brute force on a large input too slow", async () => {
    const brute = "class Solution {\n    public boolean containsDuplicate(int[] nums) {\n        for (int i = 0; i < nums.length; i++)\n            for (int j = i + 1; j < nums.length; j++)\n                if (nums[i] == nums[j]) return true;\n        return false;\n    }\n}";
    const r = await run("java", "contains-duplicate", brute);
    expect(r.timedOut).toBe(true);
    expect(r.stoppedIn).toMatch(/^test_large_/);
  }, 60_000);
});
