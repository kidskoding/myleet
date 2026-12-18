import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { argsProblem, MAX_ARGS, ownPlan, ownProgram, splitCall, testCalls } from "./own-input";

const TWO_SUM = `def two_sum(nums: list[int], target: int) -> list[int]:
    seen = {}
    for i, n in enumerate(nums):
        if target - n in seen:
            return [seen[target - n], i]
        seen[n] = i
    return []


assert two_sum([2, 7, 11, 15], 9) == [0, 1]
assert two_sum([3, 3], 6) == [0, 1]
assert two_sum([1], 2) == []
`;

describe("ownPlan", () => {
  it("finds the function an example calls and the arguments it uses", () => {
    const plan = ownPlan(TWO_SUM);
    expect(plan?.fns).toEqual([{ name: "two_sum", params: ["nums", "target"], examples: ["[2, 7, 11, 15], 9", "[3, 3], 6", "[1], 2"] }]);
  });

  it("keeps definitions and drops the asserts", () => {
    const plan = ownPlan(TWO_SUM);
    expect(plan?.defs).toContain("def two_sum");
    expect(plan?.defs).not.toContain("assert");
    expect(ownProgram(plan!, "two_sum", " [5, 5], 10 ")).toMatch(/\n\n\nresult = two_sum\(\[5, 5\], 10\)\n$/);
  });

  it("writes a variable's value into the call, so a function that changes its input still has one", () => {
    const code = `def move_zeroes(nums: list[int]) -> None:\n    pass\n\n\nvalues = [0, 1, 0, 3]\nmove_zeroes(values)\nassert values == [1, 3, 0, 0]\n`;
    expect(ownPlan(code)?.fns[0]?.examples).toEqual(["[0, 1, 0, 3]"]);
  });

  it("joins a call written across lines into one line", () => {
    const code = `def f(grid):\n    return grid\n\n\nassert f([\n    [1, 2],\n    [3, 4],\n]) == [[1, 2], [3, 4]]\n`;
    expect(ownPlan(code)?.fns[0]?.examples).toEqual(["[[1, 2], [3, 4]]"]);
  });

  it("skips a call that passes one object twice, like a tree and a node in it", () => {
    const code = `def dist(root, target, k):\n    return []\n\n\nroot = make()\nassert dist(root, root.left, 2) == []\nassert dist(root, None, 0) == []\n`;
    const plan = ownPlan(`def make():\n    return None\n\n\n${code}`);
    expect(plan?.fns.find((f) => f.name === "dist")?.examples).toEqual(["make(), None, 0"]);
  });

  it("skips a call whose arguments read names the program won't have", () => {
    const code = `def f(x):\n    return x\n\n\nfor v in range(3):\n    assert f(v) == v\nassert f(4) == 4\n`;
    expect(ownPlan(code)?.fns[0]?.examples).toEqual(["4"]);
  });

  it("counts names from earlier blocks as defined", () => {
    const code = `def depth(root):\n    return 0\n\n\nassert depth(small) == 2\n`;
    expect(ownPlan(code)).toBeNull();
    expect(ownPlan(code, { before: ["small = TreeNode(1)"] })?.fns[0]?.examples).toEqual(["small"]);
  });

  it("keeps constants, type aliases and module-level state a function reads", () => {
    const code = `MOD = 10**9 + 7\nPoint = tuple[int, int]\nmemo = {}\n\n\ndef ways(n: int) -> int:\n    if n in memo:\n        return memo[n]\n    memo[n] = n % MOD\n    return memo[n]\n\n\nvalues = [1]\nassert ways(5) == 5\n`;
    const defs = ownPlan(code)?.defs ?? "";
    expect(defs).toContain("MOD = 10**9 + 7");
    expect(defs).toContain("Point = tuple[int, int]");
    expect(defs).toContain("memo = {}");
    expect(defs).not.toContain("values = [1]");
  });

  it("puts the function called most first, and lists helpers it calls too", () => {
    const code = `def make(n):\n    return list(range(n))\n\n\ndef find(parent, x):\n    return x\n\n\nassert find(make(5), 0) == 0\nassert find(make(5), 2) == 2\n`;
    expect(ownPlan(code)?.fns.map((f) => f.name)).toEqual(["find", "make"]);
  });

  it("offers nothing for a class-only example", () => {
    expect(ownPlan(`class Stack:\n    def push(self, x):\n        pass\n\n\ns = Stack()\ns.push(1)\n`)).toBeNull();
  });

  it("puts seeds first and keeps the whole file when asked", () => {
    const code = `import math\n\ncache = {}\n\n\ndef two_sum(nums, target):\n    return []\n`;
    const plan = ownPlan(code, { seeds: ["two_sum([3, 3], 6)", "not a call", "other(1)"], whole: true });
    expect(plan?.fns).toEqual([{ name: "two_sum", params: ["nums", "target"], examples: ["[3, 3], 6"] }]);
    expect(plan?.defs).toBe(code.trimEnd());
  });
});

describe("ownPlan edge cases", () => {
  it("reads keyword arguments as parameter names", () => {
    const plan = ownPlan("def f(a, b):\n    return a + b\n\nnums = [1, 2]\nprint(f(a=nums, b=2))\n");
    expect(plan?.fns[0]?.examples).toEqual(["a=[1, 2], b=2"]);
    expect(testCalls("def test_x():\n    assert f(a=[1, 2], b=1) == 3\n", "def f(a, b):\n    pass\n")).toEqual(["f(a=[1, 2], b=1)"]);
  });

  it("keeps the setup a kept variable is built from", () => {
    const code = "edges = [(0, 1), (1, 2)]\ngraph = {u: [] for u, _ in edges}\nfor u, v in edges:\n    graph[u].append(v)\n\ndef dfs(u):\n    return [u] + [x for v in graph.get(u, []) for x in dfs(v)]\n\nprint(dfs(0))\n";
    const defs = ownPlan(code)?.defs ?? "";
    expect(defs).toContain("edges = [(0, 1), (1, 2)]");
    expect(defs).toContain("graph[u].append(v)");
    expect(defs).not.toContain("print(");
  });

  it("forgets a value once the example changes it in place", () => {
    const plan = ownPlan("def f(xs):\n    return len(xs)\n\nnums = [1, 2]\nnums.append(3)\nprint(f(nums))\n");
    expect(plan?.fns[0]?.examples ?? []).not.toContain("[1, 2]");
  });

  it("doesn't keep a test variable that shares a parameter's name", () => {
    const plan = ownPlan("def f(nums):\n    return sum(nums)\n\nnums = [1, 2]\nprint(f(nums))\n");
    expect(plan?.defs).not.toContain("nums = [1, 2]");
    expect(plan?.fns[0]?.examples).toEqual(["[1, 2]"]);
  });
});

describe("argsProblem", () => {
  it("accepts argument lists, including none", () => {
    for (const ok of ["[1, 2], 3", "", '"abc", k=2', "[[1, 0], [0, 1]]", "None", "{'a': 1}"]) expect(argsProblem(ok)).toBeNull();
  });

  it("names a bracket or quote that doesn't close", () => {
    expect(argsProblem("[1, 2")).toBe("A bracket is still open. Add a `]` to close it");
    expect(argsProblem("[1, 2]]")).toBe("There's a `]` without a matching opening bracket");
    expect(argsProblem('"abc, 2')).toBe('A string starts with `"` but never ends');
  });

  it("rejects text that isn't an argument list", () => {
    expect(argsProblem("1)(2")).not.toBeNull();
    expect(argsProblem("1).bit_length(")).not.toBeNull();
    expect(argsProblem("1 2")).toMatch(/isn't valid Python/);
    expect(argsProblem("1), print(2")).not.toBeNull();
    expect(argsProblem("x".repeat(MAX_ARGS + 1))).toMatch(/under 400 characters/);
  });
});

describe("splitCall and testCalls", () => {
  it("splits a call", () => {
    expect(splitCall("two_sum([1,\n 2], 3)")).toEqual({ fn: "two_sum", args: "[1, 2], 3" });
    expect(splitCall("a.b(1)")).toBeNull();
    expect(splitCall("f(1) + 1")).toBeNull();
  });

  it("finds a test file's calls with plain arguments", () => {
    const test = `from solution import two_sum\n\n\ndef test_basic():\n    assert two_sum([2, 7], 9) == [0, 1]\n\n\ndef test_large_input():\n    nums = list(range(10**5))\n    assert two_sum(nums, 3) == [1, 2]\n`;
    expect(testCalls(test, "def two_sum(nums, target):\n    pass\n")).toEqual(["two_sum([2, 7], 9)"]);
  });
});

describe("the notes", () => {
  const root = join(__dirname, "../../../../curriculum");
  const notes = readdirSync(root)
    .filter((d) => /^\d\d_/.test(d))
    .flatMap((d) => {
      try {
        return readdirSync(join(root, d, "notes")).map((f) => join(root, d, "notes", f));
      } catch {
        return [];
      }
    })
    .filter((f) => f.endsWith(".md"));

  it("offers own input on most runnable examples, each seeded with a valid argument list", () => {
    let blocks = 0;
    let offered = 0;
    for (const f of notes) {
      const md = readFileSync(f, "utf8");
      const code = [...md.matchAll(/^```python\n([\s\S]*?)^```/gm)].map((m) => m[1] as string);
      code.forEach((b, i) => {
        if (!/^def /m.test(b)) return;
        blocks++;
        const plan = ownPlan(b, { before: code.slice(0, i) });
        if (!plan) return;
        offered++;
        for (const fn of plan.fns) for (const ex of fn.examples) expect(argsProblem(ex), `${f} block ${i}: ${fn.name}(${ex})`).toBeNull();
      });
    }
    expect(offered / blocks).toBeGreaterThan(0.9);
  });
});
