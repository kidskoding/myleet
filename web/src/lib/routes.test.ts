import { describe, expect, it } from "vitest";
import { planItemHref } from "./routes";

describe("planItemHref", () => {
  it("opens a check item with the topic hidden", () => {
    expect(planItemHref({ problem: "two-sum", check: true }, "2026-12-21")).toBe("/p/two-sum?session=2026-12-21&check=1");
  });
  it("opens any other item as a plain session link", () => {
    expect(planItemHref({ problem: "two-sum" }, "2026-12-21")).toBe("/p/two-sum?session=2026-12-21");
  });
});
