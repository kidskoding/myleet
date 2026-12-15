import { describe, expect, it } from "vitest";
import { renderMarkdown } from "./markdown";

describe("renderMarkdown", () => {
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

  it("writes 10^4 as a superscript outside code only", () => {
    expect(renderMarkdown("1 <= n <= 10^4")).toContain("10<sup>4</sup>");
    expect(renderMarkdown("`10^4`")).toContain("<code>10^4</code>");
  });

  it("marks a bold-only paragraph as a label and leaves bold inside a sentence alone", () => {
    expect(renderMarkdown("**Example 1:**")).toContain('<p class="stmt-label"><strong>Example 1:</strong></p>');
    const html = renderMarkdown("Return the **fewest** number of coins.");
    expect(html).toContain("<p>Return the <strong>fewest</strong> number of coins.</p>");
    expect(renderMarkdown("**Explanation:** 11 = 5 + 5 + 1")).not.toContain("stmt-label");
  });
});
