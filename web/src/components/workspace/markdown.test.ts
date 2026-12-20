import { describe, expect, it } from "vitest";
import { renderMarkdown } from "./markdown";

describe("renderMarkdown", () => {
  it("drops the stars around a bolded lone period", () => {
    expect(renderMarkdown("after removing **exactly** k elements**.**")).toBe("<p>after removing <strong>exactly</strong> k elements.</p>\n");
  });

  it("keeps a short code span on one line but lets a long one wrap", () => {
    expect(renderMarkdown("`n - 1`")).toContain('<code class="nw">n - 1</code>');
    expect(renderMarkdown("`a very long expression that should wrap`")).toContain("<code>a very long");
  });

  it("renders formatting inside link text", () => {
    const html = renderMarkdown("Modify `nums` [**in-place**](https://en.wikipedia.org/wiki/In-place_algorithm).");
    expect(html).toContain('<a href="https://en.wikipedia.org/wiki/In-place_algorithm" target="_blank" rel="noopener"><strong>in-place</strong></a>');
    expect(html).not.toContain("**");
  });

  it("keeps unsafe link targets and raw HTML out", () => {
    const html = renderMarkdown("[x](javascript:alert(1)) <b>hi</b>");
    expect(html).toContain('href="#"');
    expect(html).toContain("&lt;b&gt;");
  });

  it("writes 10^4 and k^th as superscripts, in inline code too, but not in a code block", () => {
    expect(renderMarkdown("1 <= n <= 10^4")).toContain("10<sup>4</sup>");
    expect(renderMarkdown("`-10^4 <= nums[i] <= 10^4`")).toContain("<code class=\"nw\">-10<sup>4</sup> &lt;= nums[i] &lt;= 10<sup>4</sup></code>");
    expect(renderMarkdown("return *the* `k^th` *largest element*")).toContain("<code class=\"nw\">k<sup>th</sup></code>");
    expect(renderMarkdown("`2^(32 - k)` and `(x1 - x2)^2`")).toContain("<code class=\"nw\">2<sup>32 - k</sup></code> and <code class=\"nw\">(x1 - x2)<sup>2</sup></code>");
    expect(renderMarkdown("```\nx = a^b\n```")).toContain("x = a^b");
    expect(renderMarkdown("the `queries[i]^th` and `⌊n / 2⌋^th` node")).toContain("<code class=\"nw\">queries[i]<sup>th</sup></code> and <code class=\"nw\">⌊n / 2⌋<sup>th</sup></code>");
    expect(renderMarkdown("`a ^ b` is XOR")).toContain("a ^ b");
  });

  it("writes LeetCode's token*\\_i* as a subscript", () => {
    const html = renderMarkdown("each `tokens[i]` denotes the value of token*\\_i*.");
    expect(html).toContain("token<sub>i</sub>.");
    expect(html).not.toContain("*");
    expect(renderMarkdown("1.  Play token*\\_0* (`100`) face-up")).toContain("Play token<sub>0</sub> (<code class=\"nw\">100</code>)");
  });

  it("turns an example LeetCode wrote as a pre block into one card, code lines kept apart", () => {
    const src = [
      "**Example 1:**",
      "",
      "**Input**",
      '["TimeMap", "set", "get"]',
      '[[], ["foo", "bar", 1], ["foo", 1]]',
      "**Output**",
      '[null, null, "bar"]',
      "",
      "**Explanation**",
      'timeMap.set("foo", "bar", 1);  // store the key "foo" at timestamp = 1.',
      'timeMap.get("foo", 1);         // return "bar" with 1 <= t <= 10^7',
      "",
      "**Constraints:**",
    ].join("\n");
    const html = renderMarkdown(src);
    expect(html.match(/class="stmt-example"/g)).toHaveLength(1);
    expect(html).toContain('<div class="stmt-example"><p class="ex-h">Example 1</p><div class="ex-row"><span class="ex-k">Input</span><div class="ex-code"><span class="ln">[&quot;TimeMap&quot;, &quot;set&quot;, &quot;get&quot;]</span><span class="ln">[[], [&quot;foo&quot;, &quot;bar&quot;, 1], [&quot;foo&quot;, 1]]</span></div></div>');
    expect(html).toContain('<span class="ex-k">Output</span><div class="ex-code"><span class="ln">[null, null, &quot;bar&quot;]</span>');
    // The spaces that line the comments up go, so a wrapped line can't strand a lone "//".
    expect(html).toContain('<span class="ex-k">Explanation</span><div class="ex-code"><span class="ln">timeMap.set(&quot;foo&quot;, &quot;bar&quot;, 1); // store');
    expect(html).toContain('<span class="ln">timeMap.get(&quot;foo&quot;, 1); // return');
    expect(html).toContain("10<sup>7</sup>");
    expect(html).toContain('<p class="stmt-label"><strong>Constraints:</strong></p>');
  });

  it("groups Bag of Tokens' one-paragraph-per-label example, and the prose after it, into the same card", () => {
    const src = [
      "**Example 2:**",
      "",
      "**Input:** tokens = \\[200,100\\], power = 150",
      "",
      "**Output:** 1",
      "",
      "**Explanation:** Play token*\\_1* (`100`) face-up.",
      "",
      "There is no need to play token*\\_0*.",
      "",
      "1.  Play token*\\_0* (`100`) face-up.",
      "",
      "**Constraints:**",
    ].join("\n");
    const html = renderMarkdown(src);
    expect(html.match(/class="stmt-example"/g)).toHaveLength(1);
    expect(html).toContain('<p class="ex-h">Example 2</p><div class="ex-row"><span class="ex-k">Input</span><div class="ex-code"><span class="ln">tokens = [200,100], power = 150</span></div></div>');
    expect(html).toContain('<span class="ex-k">Output</span><div class="ex-code"><span class="ln">1</span>');
    expect(html).toContain('<span class="ex-k">Explanation</span><div class="ex-v">Play token<sub>1</sub> (<code class="nw">100</code>) face-up.</div>');
    expect(html).toContain("<p>There is no need to play token<sub>0</sub>.</p>\n<ol>\n<li>Play token<sub>0</sub>");
    expect(html.indexOf("</ol>")).toBeLessThan(html.indexOf("Constraints"));
    expect(html).not.toMatch(/<p><strong>(Input|Output|Explanation)/);
  });

  it("reads Kth Largest's label-alone example, with hard breaks and code spans across lines, the same way", () => {
    const src = [
      "**Example 1:**",
      "",
      "**Input:**  ",
      ' `["KthLargest", "add"]',
      "[[3, [4, 5, 8, 2]], [3]]`",
      "",
      "**Output:** `[null, 4]`",
      "",
      "**Explanation:**",
      "",
      "KthLargest kthLargest = new KthLargest(3, \\[4, 5, 8, 2\\]);  ",
      " kthLargest.add(3); // return 4",
      "",
      "**Example 2:**",
    ].join("\n");
    const html = renderMarkdown(src);
    expect(html).toContain('<span class="ex-k">Input</span><div class="ex-code"><span class="ln">[&quot;KthLargest&quot;, &quot;add&quot;]</span><span class="ln">[[3, [4, 5, 8, 2]], [3]]</span></div>');
    expect(html).toContain('<span class="ex-k">Output</span><div class="ex-code"><span class="ln">[null, 4]</span>');
    expect(html).toContain('<span class="ex-k">Explanation</span><div class="ex-code"><span class="ln">KthLargest kthLargest = new KthLargest(3, [4, 5, 8, 2]);</span><span class="ln">kthLargest.add(3); // return 4</span>');
    expect(html).toContain('<p class="stmt-label"><strong>Example 2:</strong></p>');
  });

  it("gives a label-only example with no Example heading a card too, and keeps a one-line prose explanation as prose", () => {
    const html = renderMarkdown("**Input:** nums = \\[2,7\\], target = 9\n**Output:** \\[0,1\\]\n**Explanation:** Because nums\\[0\\] + nums\\[1\\] == 9, we return \\[0, 1\\].");
    expect(html).toContain('<div class="stmt-example"><div class="ex-row"><span class="ex-k">Input</span><div class="ex-code"><span class="ln">nums = [2,7], target = 9</span>');
    expect(html).toContain('<span class="ex-k">Explanation</span><div class="ex-v">Because nums[0] + nums[1] == 9, we return [0, 1].</div>');
  });

  it("keeps the lines of a worked explanation apart", () => {
    const html = renderMarkdown(["**Input:** arr = [1,1,2], target = 4", "**Output:** 20", "**Explanation:**", "Enumerating by the values:", "(1, 2, 5) occurs 8 times;", "(1, 3, 4) occurs 8 times."].join("\n"));
    expect(html).toContain('<span class="ex-k">Explanation</span><div class="ex-v">Enumerating by the values:<br>(1, 2, 5) occurs 8 times;<br>(1, 3, 4) occurs 8 times.</div>');
  });

  it("marks a bold-only paragraph as a label and leaves bold inside a sentence alone", () => {
    expect(renderMarkdown("**Example 1:**")).toContain('<p class="stmt-label"><strong>Example 1:</strong></p>');
    const html = renderMarkdown("Return the **fewest** number of coins.");
    expect(html).toContain("<p>Return the <strong>fewest</strong> number of coins.</p>");
    expect(renderMarkdown("**Explanation:** 11 = 5 + 5 + 1")).not.toContain("stmt-label");
  });
});
