import { describe, expect, it } from "vitest";
import { leadColumns } from "./wrap-indent";

describe("leadColumns", () => {
  it("counts spaces and expands tabs", () => {
    expect(leadColumns("    return n", 4)).toBe(4);
    expect(leadColumns("\t\tx = 1", 4)).toBe(8);
    expect(leadColumns("def f():", 4)).toBe(0);
  });
  it("leaves blank and whitespace-only lines alone", () => {
    expect(leadColumns("", 4)).toBe(0);
    expect(leadColumns("        ", 4)).toBe(0);
  });
});
