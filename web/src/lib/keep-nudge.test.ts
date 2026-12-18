import { describe, expect, it } from "vitest";
import type { Ev } from "./attempts";
import { keepNudge, solvedBefore } from "./keep-nudge";

const at = (day: string, hour = 12) => new Date(`${day}T${String(hour).padStart(2, "0")}:00:00`).getTime();
const ev = (attempt: string, problem: string, kind: string, t: number): Ev => ({ t, kind, problem, attempt, mode: "practice", data: {} });
const solve = (attempt: string, problem: string, day: string): Ev[] => [ev(attempt, problem, "attempt_started", at(day, 10)), ev(attempt, problem, "passed", at(day, 11))];

const TODAY = "2026-12-15";

describe("solvedBefore", () => {
  it("counts each problem passed before today once", () => {
    const evs = [...solve("a", "two-sum", "2026-12-13"), ...solve("b", "two-sum", "2026-12-14"), ...solve("c", "valid-anagram", "2026-12-14")];
    expect(solvedBefore(evs, TODAY)).toBe(2);
  });
  it("leaves out today's solves, gave-ups and unfinished attempts", () => {
    const evs = [...solve("a", "two-sum", TODAY), ev("b", "jump-game", "attempt_started", at("2026-12-14")), ev("b", "jump-game", "gave_up", at("2026-12-14", 13)), ev("c", "lru-cache", "attempt_started", at("2026-12-14"))];
    expect(solvedBefore(evs, TODAY)).toBe(0);
  });
});

describe("keepNudge", () => {
  const evs = [...solve("a", "two-sum", "2026-12-13"), ...solve("b", "valid-anagram", "2026-12-14")];
  it("says how many problems would be lost", () => {
    expect(keepNudge(evs, TODAY, null)).toBe("Welcome back! The 2 problems you've solved are saved only in this browser. Make a free account to keep them, and we'll bring each one back when it's due for review");
  });
  it("speaks of one problem in the singular", () => {
    expect(keepNudge(solve("a", "two-sum", "2026-12-14"), TODAY, "2026-12-14")).toMatch(/^Welcome back! The problem you solved on an earlier visit is saved only in this browser\. .* keep it, and we'll bring it back when it's due/);
  });
  it("shows at most once a day", () => {
    expect(keepNudge(evs, TODAY, TODAY)).toBeNull();
  });
  it("stays quiet with nothing solved before today", () => {
    expect(keepNudge(solve("a", "two-sum", TODAY), TODAY, null)).toBeNull();
    expect(keepNudge([], TODAY, null)).toBeNull();
  });
  it("never ends on a period", () => {
    expect(keepNudge(evs, TODAY, null)).not.toMatch(/\.$/);
  });
});
