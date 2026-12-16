import { describe, expect, it } from "vitest";
import { drillLine, drillNextHref, drillNoteHref, justStuck, isRunning, streakSentence, streakText } from "./pattern-drill";
import type { PatternDrill } from "./types";

const p = (id: string) => ({ id, title: id, difficulty: "easy" as const });

function drill(over: Partial<PatternDrill> = {}): PatternDrill {
  return {
    module: "two_pointers",
    module_title: "Two pointers",
    technique: "opposite_ends",
    technique_title: "Opposite ends",
    started_ms: 0,
    need: 3,
    streak: 0,
    stuck_ms: null,
    problems: 9,
    steps: [],
    next: { problem: p("valid-palindrome"), mode: "practice", reason: "You haven't tried this one yet", note: null },
    ...over,
  };
}

describe("pattern drill links", () => {
  it("keeps the drill on the problem link in either mode", () => {
    expect(drillNextHref(drill())).toBe("/p/valid-palindrome?pattern=two_pointers%2Fopposite_ends");
    const sharp = drill({ next: { problem: p("two-sum-ii"), mode: "drill", reason: "", note: null } });
    expect(drillNextHref(sharp)).toBe("/p/two-sum-ii?mode=drill&pattern=two_pointers%2Fopposite_ends");
  });

  it("has no next link or note once it stuck", () => {
    const done = drill({ next: null, stuck_ms: 5, streak: 3 });
    expect(drillNextHref(done)).toBeNull();
    expect(drillNoteHref(done)).toBeNull();
    expect(isRunning(done)).toBe(false);
  });

  it("links the note after misses", () => {
    const d = drill({ next: { problem: p("x"), mode: "practice", reason: "", note: "curriculum/02_two_pointers/notes/01_opposite_ends.md" } });
    expect(drillNoteHref(d)).toBe("/notes/curriculum/02_two_pointers/notes/01_opposite_ends");
  });
});

describe("pattern drill copy", () => {
  const miss = { problem: p("a"), end_ms: 1, passed: false, clean: false };
  const clean = { problem: p("b"), end_ms: 2, passed: true, clean: true };

  it("says how it ends before the first try", () => {
    expect(drillLine(drill())).toBe("Pass 3 problems clean in a row and the drill ends. It starts easy and steps up as you go");
  });

  it("counts down clean passes and restarts after a miss", () => {
    expect(drillLine(drill({ steps: [clean], streak: 1 }))).toBe("2 more clean passes end the drill");
    expect(drillLine(drill({ steps: [clean, clean], streak: 2 }))).toBe("1 more clean pass ends the drill");
    expect(drillLine(drill({ steps: [clean, miss], streak: 0 }))).toBe("The last try wasn't clean, so the streak starts over. 3 clean passes end it");
    expect(streakText(drill({ streak: 2 }))).toBe("2 of 3 clean in a row");
    expect(streakSentence(drill({ streak: 2 }))).toBe("You have 2 of 3 clean passes in a row");
  });

  it("says when it stuck, for a day", () => {
    const done = drill({ next: null, stuck_ms: 1_000, streak: 3, steps: [clean, clean, clean] });
    expect(drillLine(done)).toBe("You passed 3 problems clean in a row on opposite ends, so this pattern stuck");
    expect(justStuck(done, 2_000)).toBe(true);
    expect(justStuck(done, 1_000 + 86_400_000)).toBe(false);
    expect(justStuck(drill(), 2_000)).toBe(false);
  });
});
