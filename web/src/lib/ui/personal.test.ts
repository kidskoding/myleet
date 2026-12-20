import { describe, expect, it } from "vitest";
import type { AttemptFeedback } from "../types";
import { whatThisChanges } from "./personal";

const fb = (o: Partial<AttemptFeedback>): AttemptFeedback => ({
  module: "m", technique: "t", technique_title: "Sliding window", before: "strong", after: "strong",
  trend: "flat", text: "", cleared: false, weak_spot: false, ...o,
});

describe("whatThisChanges", () => {
  it("keeps the trend label in step with a level move", () => {
    expect(whatThisChanges(fb({ after: "solid" })).value).toContain("Slipping");
    expect(whatThisChanges(fb({ before: "solid", trend: "slipping" })).value).toContain("Improving");
    expect(whatThisChanges(fb({})).value).toContain("Holding steady");
    expect(whatThisChanges(fb({ before: "new", after: "solid", trend: null })).value).toContain("Too early to tell");
  });
});
