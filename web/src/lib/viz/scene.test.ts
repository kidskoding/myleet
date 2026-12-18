import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { loadPyodide, type PyodideAPI } from "pyodide";
import { beforeAll, describe, expect, it } from "vitest";
import { bootPython, traceBlock, traceTest } from "../runner/engine";
import type { Trace } from "../runner/types";
import { ROOT } from "../test-util";
import { branchNote, buildScene, codeUse, type Scene, type Struct } from "./scene";

// Real Pyodide under Node, as in runner/engine.test.ts.
let py: PyodideAPI;
const libDir = join(ROOT, "public/data/lib");
const lib = Object.fromEntries(readdirSync(libDir).map((f) => [f, readFileSync(join(libDir, f), "utf8")]));

beforeAll(async () => {
  py = await loadPyodide({ packageCacheDir: join(ROOT, "node_modules/.cache/pyodide") });
  await bootPython(py, lib);
}, 180_000);

const run = (code: string, before: string[] = []) => ({ code, trace: traceBlock(py, code, before) });
const scenes = ({ code, trace }: { code: string; trace: Trace }): Scene[] => trace.steps.map((_, index) => buildScene({ trace, index, code }));
type Of<K> = Struct extends infer S ? (S extends { kind: infer T } ? (K extends T ? S : never) : never) : never;
const kind = <K extends Struct["kind"]>(s: Scene, k: K, label?: string) =>
  s.structs.find((x) => x.kind === k && (label === undefined || x.label === label)) as Of<K> | undefined;

describe("codeUse and branchNote", () => {
  it("reads how the code indexes each name", () => {
    const u = codeUse("total = nums[left] + nums[right]\ngrid[r][c] = 1\nheapq.heappush(heap, x)");
    expect([...(u.one.get("nums") ?? [])].sort()).toEqual(["left", "right"]);
    expect(u.two.get("grid")?.map((s) => [...s])).toEqual([["r"], ["c"]]);
    expect(u.heaps.has("heap")).toBe(true);
  });

  it("says which way an if, a while and a for went", () => {
    const code = "while lo < hi:\n    if x:\n        y = 1\n    z = 2\nfor a in b:\n    pass\nq = 3";
    expect(branchNote(code, 1, 2)).toBe("`lo < hi` is true, so the loop body runs");
    expect(branchNote(code, 1, 7)).toBe("`lo < hi` is false, so the loop ends");
    expect(branchNote(code, 2, 3)).toBe("`x` is true, so its block runs");
    expect(branchNote(code, 2, 4)).toBe("`x` is false, so its block is skipped");
    expect(branchNote(code, 5, 7)).toBe("The loop has no items left, so it ends");
    expect(branchNote(code, 4, 5)).toBeNull();
  });
});

describe("step-through scenes", () => {
  it("puts an index the code reads as text[i - 1] on the cell it reads, and only on its own string", () => {
    expect(codeUse("a[i - 1] == b[j - 1]\ndp[i][j] = dp[i - 1][j]").shift.get("a")?.get("i")).toBe(-1);
    expect(codeUse("a[i] + a[i - 1]").shift.get("a")?.has("i") ?? false).toBe(false);
    const all = scenes(
      run(`def lcs(text1, text2):
    m, n = len(text1), len(text2)
    dp = [[0] * (n + 1) for _ in range(m + 1)]
    for i in range(1, m + 1):
        for j in range(1, n + 1):
            if text1[i - 1] == text2[j - 1]:
                dp[i][j] = dp[i - 1][j - 1] + 1
            else:
                dp[i][j] = max(dp[i - 1][j], dp[i][j - 1])
    return dp[m][n]

assert lcs("abc", "ac") == 2`),
    );
    const s = all.find((x) => x.vars.some((v) => v.name === "i" && v.text === "3") && x.vars.some((v) => v.name === "j" && v.text === "2")) as Scene;
    const t1 = kind(s, "array", "text1");
    const t2 = kind(s, "array", "text2");
    expect(t1?.pointers.map((p) => [p.name, p.label, p.at])).toEqual([["i", "i-1", 2]]);
    expect(t2?.pointers.map((p) => [p.name, p.label, p.at])).toEqual([["j", "j-1", 1]]);
  });

  it("puts the code's index variables on the array and shades the window between them", () => {
    const all = scenes(
      run(`def two_sum(nums, target):
    left, right = 0, len(nums) - 1
    while left < right:
        total = nums[left] + nums[right]
        if total == target:
            return [left, right]
        if total < target:
            left += 1
        else:
            right -= 1

assert two_sum([1, 3, 4, 6], 7) == [0, 3]`),
    );
    const s = all.find((x) => kind(x, "array", "nums")?.pointers.length === 2) as Scene;
    const arr = kind(s, "array", "nums");
    expect(arr?.cells.map((c) => c.text)).toEqual(["1", "3", "4", "6"]);
    expect(arr?.pointers.map((p) => [p.name, p.at])).toEqual([
      ["left", 0],
      ["right", 3],
    ]);
    expect(arr?.window).toEqual([0, 3]);
    expect(all.at(-2)?.returns ?? all.find((x) => x.returns)?.returns).toBe("[0, 3]");
    expect(all.some((x) => x.caption.includes("`left < right` is true"))).toBe(true);
  });

  it("shows binary search's bounds even though only nums[mid] is read", () => {
    const all = scenes(
      run(`def search(nums, target):
    lo, hi = 0, len(nums) - 1
    while lo <= hi:
        mid = (lo + hi) // 2
        if nums[mid] < target:
            lo = mid + 1
        else:
            hi = mid - 1
    return lo

assert search([1, 3, 5, 7, 9], 7) == 3`),
    );
    const names = new Set(all.flatMap((s) => kind(s, "array")?.pointers.map((p) => p.name) ?? []));
    expect([...names].sort()).toEqual(["hi", "lo", "mid"]);
    const moved = all.find((s) => kind(s, "array")?.pointers.some((p) => p.name === "lo" && p.changed));
    expect(moved).toBeDefined();
  });

  it("marks dict and set changes and says what changed", () => {
    const all = scenes(
      run(`def first_repeat(words):
    seen = set()
    counts = {}
    for w in words:
        counts[w] = counts.get(w, 0) + 1
        if w in seen:
            return w
        seen.add(w)

assert first_repeat(["a", "b", "a"]) == "a"`),
    );
    const added = all.find((s) => kind(s, "map", "counts")?.entries.some((e) => e.added));
    expect(added?.caption).toMatch(/`counts` gets the key `'a'` with `1`/);
    const bumped = all.find((s) => kind(s, "map", "counts")?.entries.some((e) => e.changed));
    expect(bumped?.caption).toMatch(/`counts\['a'\]` becomes `2`/);
    const put = all.find((s) => kind(s, "set", "seen")?.items.some((i) => i.changed));
    expect(put?.caption).toMatch(/`'a'` is added to `seen`/);
  });

  it("draws a stack top first and narrates pushes and pops", () => {
    const all = scenes(
      run(`def valid(s):
    stack = []
    for ch in s:
        if ch == "(":
            stack.append(ch)
        else:
            stack.pop()
    return not stack

assert valid("(())")`),
    );
    expect(all.some((s) => /is pushed onto `stack`/.test(s.caption))).toBe(true);
    expect(all.some((s) => /is popped off `stack`/.test(s.caption))).toBe(true);
    expect(Math.max(...all.map((s) => kind(s, "stack")?.items.length ?? 0))).toBe(2);
  });

  it("follows a queue and marks a grid's visited and queued cells", () => {
    const all = scenes(
      run(`from collections import deque

def bfs(grid):
    rows, cols = len(grid), len(grid[0])
    queue = deque([(0, 0)])
    seen = {(0, 0)}
    while queue:
        r, c = queue.popleft()
        for nr, nc in ((r + 1, c), (r, c + 1)):
            if nr < rows and nc < cols and grid[nr][nc] == 0 and (nr, nc) not in seen:
                seen.add((nr, nc))
                queue.append((nr, nc))
    return len(seen)

assert bfs([[0, 0], [1, 0]]) == 3`),
    );
    expect(all.some((s) => /leaves the front of `queue`/.test(s.caption))).toBe(true);
    const g = all.map((s) => kind(s, "grid", "grid")).find((x) => x?.focus && x.rows.flat().some((c) => c.queued));
    expect(g?.rows.flat().filter((c) => c.seen).length).toBeGreaterThan(0);
    expect(g?.row?.name).toBe("nr");
    expect(g?.col?.name).toBe("nc");
  });

  it("splits a linked list being reversed into two chains and names the relink", () => {
    const all = scenes(
      run(`class ListNode:
    def __init__(self, val, next=None):
        self.val = val
        self.next = next

def reverse(head):
    prev, curr = None, head
    while curr:
        nxt = curr.next
        curr.next = prev
        prev = curr
        curr = nxt
    return prev

head = ListNode(1, ListNode(2, ListNode(3)))
assert reverse(head).val == 3`),
    );
    const split = all.find((s) => (kind(s, "linked")?.chains.length ?? 0) === 2) as Scene;
    expect(kind(split, "linked")?.chains.map((c) => c.nodes.map((n) => n.text))).toEqual([["2", "3"], ["1"]]);
    expect(all.some((s) => /node `2` now points to node `1`/i.test(s.caption))).toBe(true);
    const ptrs = new Set(all.flatMap((s) => kind(s, "linked")?.pointers.map((p) => p.name) ?? []));
    expect(ptrs.has("prev") && ptrs.has("curr") && ptrs.has("nxt")).toBe(true);
  });

  it("finds a cycle", () => {
    const all = scenes(
      run(`class Node:
    def __init__(self, val):
        self.val = val
        self.next = None

a, b, c = Node(1), Node(2), Node(3)
a.next, b.next, c.next = b, c, b
slow = fast = a
assert slow is a`),
    );
    expect(kind(all.at(-1) as Scene, "linked")?.chains[0]?.cycleTo).toBe(1);
  });

  it("lays out a tree, marks the recursion's path and labels the root", () => {
    const all = scenes(
      run(`class TreeNode:
    def __init__(self, val, left=None, right=None):
        self.val, self.left, self.right = val, left, right

def depth(node):
    if node is None:
        return 0
    return 1 + max(depth(node.left), depth(node.right))

root = TreeNode(1, TreeNode(2, TreeNode(4)), TreeNode(3))
assert depth(root) == 3`),
    );
    const deep = all.find((s) => s.frames.length === 4 && kind(s, "tree")?.pointers.length) as Scene;
    const t = kind(deep, "tree");
    expect(t?.label).toBe("root");
    expect(t?.nodes.map((n) => [n.text, n.x, n.y])).toEqual([
      ["4", 0, 2],
      ["2", 1, 1],
      ["1", 2, 0],
      ["3", 3, 1],
    ]);
    expect(t?.nodes.filter((n) => n.onStack).map((n) => n.text)).toEqual(["2", "1"]);
    expect(deep.frames.map((f) => f.args)).toEqual(["", "node=TreeNode(1)", "node=TreeNode(2)", "node=TreeNode(4)"]);
  });

  it("inside a function, points with its own indexes but still draws the top level's list", () => {
    const all = scenes(run("nums = [5, 6, 7]\ni = 2\ndef first():\n    j = 0\n    return nums[j]\nfirst()\nprint(nums[i])"));
    const inFirst = all.find((s) => s.line === 5 && s.event === "line") as Scene;
    expect(kind(inFirst, "array", "nums")?.pointers.map((p) => p.name)).toEqual(["j"]);
    const atTop = all.find((s) => s.line === 7) as Scene;
    expect(kind(atTop, "array", "nums")?.pointers.map((p) => p.name)).toEqual(["i"]);
  });

  it("keeps a list argument whole in the call caption", () => {
    const all = scenes(run("def total(nums, k):\n    return sum(nums) * k\n\nassert total([1, 2], 3) == 9"));
    expect(all.find((s) => s.event === "call")?.caption).toBe("`total` is called with `nums = [1, 2]`, `k = 3`");
  });

  it("draws a trie through its wrapper object, with letters on the edges", () => {
    const all = scenes(
      run(`class TrieNode:
    def __init__(self):
        self.children = {}
        self.is_end = False

class Trie:
    def __init__(self):
        self.root = TrieNode()
    def insert(self, word):
        node = self.root
        for ch in word:
            node = node.children.setdefault(ch, TrieNode())
        node.is_end = True

t = Trie()
t.insert("ab")
t.insert("ac")
assert t.root.children["a"].children["c"].is_end`),
    );
    const t = kind(all.at(-1) as Scene, "tree");
    expect(t?.label).toBe("t.root");
    expect(t?.edges.map((e) => e.label)).toEqual(["a", "b", "c"]);
    expect(t?.nodes.filter((n) => n.end)).toHaveLength(2);
  });

  it("draws a heap as its list and as a tree", () => {
    const all = scenes(
      run(`import heapq

def top(nums, k):
    heap = []
    for n in nums:
        heapq.heappush(heap, n)
        if len(heap) > k:
            heapq.heappop(heap)
    return sorted(heap)

assert top([5, 1, 9, 3], 2) == [5, 9]`),
    );
    const s = all.find((x) => x.structs.filter((st) => st.label === "heap").length === 2) as Scene;
    const t = s.structs.find((x) => x.kind === "tree") as Extract<Struct, { kind: "tree" }>;
    expect(t.heap).toBe(true);
    expect(t.nodes.length).toBe((kind(s, "array", "heap")?.cells.length ?? 0));
  });

  it("never lets a value the tracer can't read break the program", () => {
    const r = run(`class Bad:
    def __lt__(self, other):
        raise RuntimeError("no order")
    def __repr__(self):
        raise RuntimeError("no repr")

class Loud(Exception):
    def __str__(self):
        raise RuntimeError("no str")

big = 2**20000
items = {Bad(), Bad()}
odd = Bad()
try:
    raise Loud()
except Loud:
    pass
assert big > 0`);
    expect(r.trace.error).toBeNull();
    expect(scenes(r).at(-1)?.vars.find((v) => v.name === "big")?.text).toBe("an int of 20001 bits");
  });

  it("captions a generator's yields and a function an exception passes through", () => {
    const all = scenes(
      run(`def gen():
    yield 1
    yield 2

def inner():
    return [][0]

def outer():
    return inner()

assert list(gen()) == [1, 2]
try:
    outer()
except IndexError:
    pass`),
    );
    const caps = all.map((s) => s.caption);
    expect(caps).toContain("`gen` yields `1` and pauses");
    expect(caps).toContain("`outer` stops early, because `IndexError` passes up through it");
    expect(caps.some((x) => x.includes("returns `None`"))).toBe(false);
  });

  it("notes every exception, even when a freed one's address is reused", () => {
    const r = run(`def lookups(d, keys):
    misses = 0
    for k in keys:
        try:
            d[k]
        except KeyError:
            misses += 1
    return misses

assert lookups({}, [1, 2, 3, 4]) == 4`);
    expect(r.trace.steps.filter((s) => s.e === "exception")).toHaveLength(4);
  });

  it("reads __slots__ given as one string", () => {
    const all = scenes(run(`class Box:
    __slots__ = "val"
    def __init__(self, val):
        self.val = val

b = Box(3)
assert b.val == 3`));
    expect(all.at(-1)?.vars.find((v) => v.name === "b")?.text).toBe("Box(3)");
  });

  it("runs earlier blocks first, untraced", () => {
    const r = run("assert double(4) == 8", ["def double(x):\n    return x * 2"]);
    expect(r.trace.error).toBeNull();
    expect(r.trace.steps.some((s) => s.f.at(-1)?.n === "double")).toBe(false);
  });

  it("stops on a failed assert and says so", () => {
    const all = scenes(run("x = 2\nassert x == 3, 'x should be 3'"));
    expect(all.at(-1)?.raised?.type).toBe("AssertionError");
    expect(all.at(-1)?.caption).toBe("This assert failed: x should be 3");
  });

  it("stops recording after 1,000 steps", () => {
    const r = run("total = 0\nfor i in range(10_000):\n    total += i\nassert total");
    expect(r.trace.truncated).toBe(true);
    expect(r.trace.steps.length).toBe(1000);
  });
});

describe("a learner's own code, during one test", () => {
  const test = readFileSync(join(ROOT, "../curriculum/01_arrays_and_hashing/techniques/01_hashing/001_two_sum/test_problem.py"), "utf8");
  const code = `def two_sum(nums, target):
    seen = {}
    for i, n in enumerate(nums):
        if target - n in seen:
            return [i, seen[target - n]]
        seen[n] = i
    return []
`;

  it("records only the solution's lines, from the call with the test's arguments", () => {
    const t = traceTest(py, test, code, "test_two_sum_normal");
    const all = t.steps.map((_, index) => buildScene({ trace: t, index, code }));
    expect(t.steps.every((s) => s.f.every((f) => f.n === "two_sum" || f.n === "<module>"))).toBe(true);
    expect(all.find((s) => s.event === "call")?.caption).toBe("`two_sum` is called with `nums = [2, 7, 11, 15]`, `target = 9`");
    expect(all.at(-1)?.returns).toBe("[1, 0]");
    // The swapped pair fails the test's assert, which happens outside the solution.
    expect(t.error?.type).toBe("AssertionError");
    // enumerate's index rides along the list.
    expect(all.some((x) => x.structs.some((st) => st.kind === "array" && st.pointers.some((p) => p.name === "i" && p.at === 1)))).toBe(true);
  });

  it("stops where the solution raises", () => {
    const t = traceTest(py, test, "def two_sum(nums, target):\n    return nums[99]\n", "test_two_sum_normal");
    expect(t.steps.find((x) => x.e === "exception")?.x?.[0]).toBe("IndexError");
    expect(t.error).toMatchObject({ type: "IndexError", line: 2 });
  });

  it("walks enumerate's index only when it lines up with the list", () => {
    const use = codeUse("for i, x in enumerate(nums):\n    pass\nfor j, y in enumerate(nums, 1):\n    pass\nfor k, z in enumerate(rest[1:]):\n    pass");
    expect([...(use.walk.get("nums") ?? [])]).toEqual(["i"]);
    expect(use.walk.has("rest")).toBe(false);
    expect(use.one.has("nums")).toBe(false);
  });

  it("reports a test name that doesn't exist", () => {
    expect(traceTest(py, test, code, "test_nope").error?.type).toBe("LookupError");
  });
});

describe("every runnable example in the notes", () => {
  // The viewer opens on any block with an assert, so each one has to trace cleanly.
  const notes = join(ROOT, "public/data/notes");
  const files: string[] = [];
  const walk = (d: string) => {
    for (const f of readdirSync(d, { withFileTypes: true })) {
      if (f.isDirectory()) walk(join(d, f.name));
      else if (f.name.endsWith(".md")) files.push(join(d, f.name));
    }
  };
  walk(notes);

  it("traces without an error", () => {
    const failed: string[] = [];
    let n = 0;
    for (const f of files) {
      const blocks = [...readFileSync(f, "utf8").matchAll(/```python\n([\s\S]*?)```/g)].map((m) => m[1] as string);
      blocks.forEach((b, i) => {
        if (!/^\s*assert\b/m.test(b)) return;
        n++;
        const t = traceBlock(py, b, blocks.slice(0, i));
        if (t.error || !t.steps.length) failed.push(`${f.slice(notes.length + 1)} block ${i + 1}: ${t.error?.type ?? "no steps"} ${t.error?.message ?? ""}`);
        else buildScene({ trace: t, index: t.steps.length - 1, code: b });
      });
    }
    expect(n).toBeGreaterThan(500);
    expect(failed).toEqual([]);
  }, 600_000);
});
