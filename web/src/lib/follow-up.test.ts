import { describe, expect, it } from "vitest";
import { missedNote, shuffled, verdict } from "./follow-up";
import type { FollowUp } from "./types";

const F: FollowUp = {
  id: "sorted",
  ask: "What if the array is already sorted?",
  choices: ["Two pointers from both ends", "Keep the hash map", "Sort it again first", "Binary search every pair"],
  why: "Sorted input lets two pointers meet in the middle with no extra space.",
};

describe("shuffled", () => {
  it("keeps every choice, marks only the first as right, and is stable per seed", () => {
    const a = shuffled(F, "a1b2c3");
    expect(a.map((c) => c.text).sort()).toEqual([...F.choices].sort());
    expect(a.filter((c) => c.right).map((c) => c.text)).toEqual([F.choices[0]]);
    expect(shuffled(F, "a1b2c3")).toEqual(a);
  });

  it("moves the right answer around across attempts", () => {
    const spots = new Set(Array.from({ length: 40 }, (_, i) => shuffled(F, `attempt-${i}`).findIndex((c) => c.right)));
    expect(spots.size).toBe(F.choices.length);
  });
});

describe("copy", () => {
  it("says right or not, then why, with no trailing period", () => {
    expect(verdict(F, true)).toBe("That's right. Sorted input lets two pointers meet in the middle with no extra space");
    expect(verdict(F, false)).toMatch(/^Not quite\. Sorted input/);
  });

  it("names the review date after a miss when there is one", () => {
    expect(missedNote("Dec 20")).toBe("This problem comes back for review on Dec 20, and you'll get this question again after a clean pass");
    expect(missedNote(null)).toBe("You'll get this question again after your next clean pass");
  });
});
