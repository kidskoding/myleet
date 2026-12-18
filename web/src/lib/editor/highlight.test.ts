import { describe, expect, it } from "vitest";
import { highlightLines, keepOps } from "./highlight";

describe("keepOps", () => {
  it("keeps -> and -= together on highlighted lines", () => {
    const [def, , dec] = highlightLines("def f(n: int) -> int:\n    x = n\n    x -= 1\n").map(keepOps);
    expect(def).toContain('<span class="stp-op">-&gt;</span>');
    expect(dec).toContain('<span class="stp-op">-=</span>');
  });

  it("leaves subtraction, negatives and class names alone", () => {
    const [line] = highlightLines("y = a - -1\n").map(keepOps);
    expect(line).not.toContain("stp-op");
  });
});
