import { describe, expect, it } from "vitest";
import { topicOf } from "../diagnostic";
import { featureGate, firstProblemCopy, guestMode, resultsLine, todayResults } from "./guest-gate";
import { html } from "./html";

const name = (t: string) => ({ a: "Arrays and hashing", w: "Sliding window", p: "Two pointers" })[t] ?? t;

describe("guest Today branch", () => {
  it("invites a guest who has not taken the diagnostic, including one who skipped it", () => {
    expect(guestMode(false, false)).toBe("invite");
  });
  it("shows results to a guest who finished it", () => {
    expect(guestMode(false, true)).toBe("results");
  });
  it("leaves a signed-in learner on the personal Today", () => {
    expect(guestMode(true, false)).toBe("member");
    expect(guestMode(true, true)).toBe("member");
  });
});

describe("resultsLine", () => {
  it("names the strongest, the fastest gain and what is next", () => {
    const items = [{ topic: "a", level: "strong" as const }, { topic: "w", level: "shaky" as const }, { topic: "p", level: "start here" as const }];
    expect(resultsLine(items, name)).toBe("You're solid on arrays and hashing, and sliding window is where you'll grow fastest. Two pointers is next");
  });
  it("copes with no strong or no weak topics", () => {
    expect(resultsLine([{ topic: "w", level: "start here" }], name)).toContain("sliding window is where we'll begin");
    expect(resultsLine([{ topic: "a", level: "strong" }], name)).toContain("most often in interviews");
  });
  it("names spotted topics when nothing is strong yet", () => {
    const spotted = [{ topic: "a", level: "spotted" as const }, { topic: "w", level: "spotted" as const }];
    expect(resultsLine(spotted, name)).toBe("You recognized arrays and hashing and sliding window right away, so your plan starts by having you code them");
    expect(resultsLine([...spotted, { topic: "p", level: "start here" }], name)).toBe("You recognized arrays and hashing and sliding window right away, and two pointers is where we'll begin");
  });
  it("keeps acronyms upper case for stored placement keys", () => {
    const items = [{ topic: "stack", level: "strong" as const }, { topic: "sliding window", level: "shaky" as const }, { topic: "tree dfs or bfs", level: "start here" as const }];
    expect(resultsLine(items, (t) => topicOf(t)?.label ?? t)).toBe("You're solid on stack, and sliding window is where you'll grow fastest. Tree DFS or BFS is next");
  });
});

describe("guest Progress gate", () => {
  it("offers an account and the modules, never the diagnostic", () => {
    for (const done of [false, true]) {
      const out = String(featureGate("progress", done));
      expect(out).toContain("Create your free account");
      expect(out).toContain("Browse the modules");
      expect(out).not.toContain("/diagnostic");
    }
  });
});

describe("guest results", () => {
  const row = html`<li><a class="qrow" href="/p/valid-anagram">Valid Anagram</a></li>`;
  it("opens the first planned problem and keeps sign-up as the main action", () => {
    const out = String(todayResults("Good evening", "You're solid on arrays", { title: "Valid Anagram", row, started: false }));
    expect(out).toContain('href="/p/valid-anagram"');
    expect(out.indexOf("/p/valid-anagram")).toBeLessThan(out.indexOf("btn-primary"));
    expect(out).toContain("Create your free account to start your plan");
  });
  it("says solves carry over, and calls it next once they've practiced", () => {
    expect(String(firstProblemCopy({ title: "Valid Anagram", started: false }))).toContain("First up is <strong>Valid Anagram</strong>, and you can try it right now");
    expect(String(firstProblemCopy({ title: "Two Sum", started: true }))).toContain("Next in your plan is <strong>Two Sum</strong>");
    expect(String(firstProblemCopy({ title: "Two Sum", started: true }))).toContain("moves to your account when you sign up");
  });
  it("leaves the row out when no problem could be picked", () => {
    expect(String(todayResults("Hi", "Line"))).not.toContain("gate-first");
  });
});
