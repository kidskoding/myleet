import { describe, expect, it } from "vitest";
import { askedOn, shuffled } from "./follow-up";
import { followUpMissNote, followUpVerdict } from "./sheet-note";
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

describe("askedOn", () => {
  it("finds a follow-up already recorded on this attempt and nothing else", () => {
    const events = [
      '{"t":"2026-12-16T10:00:00Z","kind":"passed","problem":"two-sum","attempt":"a1","mode":"practice"}',
      "not json",
      '{"t":"2026-12-16T10:01:00Z","kind":"follow_up","problem":"two-sum","attempt":"a1","mode":"practice","data":{"id":"sorted","result":"missed"}}',
    ].join("\n");
    expect(askedOn(events, "a1")).toBe(true);
    expect(askedOn(events, "a2")).toBe(false);
    expect(askedOn("", "a1")).toBe(false);
  });
});

describe("copy", () => {
  it("says right or not, then why, with no trailing period", () => {
    expect(followUpVerdict(F.why, true)).toBe("That's right. Sorted input lets two pointers meet in the middle with no extra space");
    expect(followUpVerdict(F.why, false)).toMatch(/^Not quite\. Sorted input/);
  });

  it("names the earlier review date after a miss when there is one", () => {
    expect(followUpMissNote("Dec 20")).toBe("Your next review moves up to Dec 20, and you'll get this question again after a clean pass");
    expect(followUpMissNote(null)).toBe("You'll get this question again after your next clean pass");
  });
});
