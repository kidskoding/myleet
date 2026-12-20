import { describe, expect, it } from "vitest";
import { parseStarter, pySignature, pyType, pythonize, snake } from "./pythonize";
import { renderMarkdown } from "./markdown";

const TIME_MAP = `class TimeMap:
    def __init__(self) -> None:
        raise NotImplementedError

    def set(self, key: str, value: str, timestamp: int) -> None:
        raise NotImplementedError

    def get(self, key: str, timestamp: int) -> str:
        raise NotImplementedError
`;

const TIME_MAP_MD = [
  "Implement the `TimeMap` class:",
  "",
  "*   `TimeMap()` Initializes the object of the data structure.",
  "*   `void set(String key, String value, int timestamp)` Stores the key `key` with the value `value` at the given time `timestamp`.",
  "*   `String get(String key, int timestamp)` Returns a value such that `set` was called previously.",
  "",
  "**Example 1:**",
  "",
  "**Input**",
  '["TimeMap", "set", "get"]',
  '[[], ["foo", "bar", 1], ["foo", 1]]',
  "**Output**",
  '[null, null, "bar"]',
  "",
  "**Explanation**",
  "TimeMap timeMap = new TimeMap();",
  'timeMap.set("foo", "bar", 1);  // store the key "foo" and value "bar" along with timestamp = 1.',
  'timeMap.get("foo", 1);         // return "bar"',
  "",
  "**Constraints:**",
].join("\n");

describe("pythonize", () => {
  it("writes Time Based Key-Value Store's signatures and calls as its starter's Python", () => {
    const md = pythonize(TIME_MAP_MD, TIME_MAP);
    expect(md).toContain("*   `TimeMap()` Initializes");
    expect(md).toContain("*   `set(key: str, value: str, timestamp: int) -> None` Stores");
    expect(md).toContain("*   `get(key: str, timestamp: int) -> str` Returns");
    expect(md).toContain("time_map = TimeMap()\n");
    expect(md).toContain('time_map.set("foo", "bar", 1)  # store the key "foo" and value "bar" along with timestamp = 1.');
    expect(md).toContain('time_map.get("foo", 1)  # return "bar"');
    expect(md).not.toMatch(/String|void|new |;/);
  });

  it("keeps the converted explanation a code block in the example card", () => {
    const html = renderMarkdown(pythonize(TIME_MAP_MD, TIME_MAP));
    expect(html).toContain('<span class="ex-k">Explanation</span><div class="ex-code"><span class="ln">time_map = TimeMap()</span><span class="ln">time_map.set(&quot;foo&quot;, &quot;bar&quot;, 1) # store');
    expect(html).toContain("<code>set(key: str, value: str, timestamp: int) -&gt; None</code>");
  });

  it("takes snake_case names, the starter's own parameter names, and its renamed class", () => {
    const starter = `class WeightedRandomPicker:
    def __init__(self, w: list[int]) -> None:
        pass

    def pick_index(self) -> int:
        pass

    def book(self, start: int, end: int) -> bool:
        pass
`;
    const md = pythonize(
      [
        "*   `Solution(int[] w)` Initializes the object.",
        "*   `int pickIndex()` Picks an index; `pickIndex` will be called at most `10^4` times.",
        "*   `boolean book(int startTime, int endTime)` Returns `true` if it fits.",
        "Solution solution = new Solution([1, 3]);",
        "solution.pickIndex(); // return true",
        '["Solution", "pickIndex"]',
      ].join("\n"),
      starter,
    );
    expect(md).toContain("`WeightedRandomPicker(w: list[int])`");
    expect(md).toContain("`pick_index() -> int` Picks an index; `pick_index` will be called at most `10^4` times.");
    expect(md).toContain("`book(start: int, end: int) -> bool` Returns `true`");
    expect(md).toContain("solution = WeightedRandomPicker([1, 3])\nsolution.pick_index()  # return True");
    expect(md).toContain('["Solution", "pick_index"]');
  });

  it("falls back to a Java-to-Python type map when the starter has no match", () => {
    const s = parseStarter("");
    expect(pySignature("List<List<Integer>> getGroups(int[][] grid, Map<String, Integer> seen)", s)).toBe(
      "get_groups(grid: list[list[int]], seen: dict[str, int]) -> list[list[int]]",
    );
    expect(pySignature("double findMedian()", s)).toBe("find_median() -> float");
    expect(pySignature("void addWord(word)", s)).toBe("add_word(word) -> None");
    expect(pySignature("Codec(char c, long n, boolean b)", s)).toBe("Codec(c: str, n: int, b: bool)");
    expect(pyType("String[]")).toBe("list[str]");
    expect(snake("bSTIterator")).toBe("b_st_iterator");
    expect(snake("BSTIterator")).toBe("bst_iterator");
  });

  it("leaves code that is not a signature alone", () => {
    const s = parseStarter("def f(nums: list[int]) -> int:\n    pass\n");
    for (const code of ["O(n log n)", "O(n)", "O(1)", "snap()", "f(x)", "1 <= n <= 10^4", "nums[i] == nums[j]"]) expect(pySignature(code, s)).toBeNull();
    expect(pythonize("Return `O(n)` and call `snap()`.", "")).toBe("Return `O(n)` and call `snap()`.");
  });

  it("renames camelCase mentions of the starter's parameters, outside fenced code", () => {
    const starter = "def find_order(num_courses: int, prerequisites: list[list[int]]) -> list[int]:\n    pass\n";
    expect(pythonize("**Input:** `numCourses = 2`, and `otherName`\n```\nnumCourses\n```", starter)).toBe("**Input:** `num_courses = 2`, and `otherName`\n```\nnumCourses\n```");
  });
});
