import { describe, expect, it } from "vitest";
import type { AttemptFeedback, PlanTag } from "../types";
import { reasonTag, whatThisChanges } from "./personal";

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
  it("reports a mastery instead of a steady level", () => {
    const v = whatThisChanges(fb({ text: "Sliding window stays at strong" }), { mastered: true }).value;
    expect(v).toContain("Mastered");
    expect(v).not.toContain("Holding steady");
    expect(v).not.toContain("Same level as before");
    expect(v).not.toContain("stays at strong");
  });
});

describe("reasonTag", () => {
  it("renders a tag it doesn't know as a neutral one instead of throwing", () => {
    expect(reasonTag("later" as PlanTag).value).toContain("Practice");
    expect(reasonTag("check").value).toContain("Check-in");
  });
});
