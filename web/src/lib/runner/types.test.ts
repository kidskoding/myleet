import { describe, expect, it } from "vitest";
import { stoppedOnLargeInput } from "./types";

describe("stoppedOnLargeInput", () => {
  it("matches only the test_large_ prefix on a timed-out run", () => {
    expect(stoppedOnLargeInput({ timedOut: true, stoppedIn: "test_large_pair_at_the_end" })).toBe(true);
    expect(stoppedOnLargeInput({ timedOut: true, stoppedIn: "test_largest_rectangle_area_normal_case" })).toBe(false);
    expect(stoppedOnLargeInput({ timedOut: true, stoppedIn: null })).toBe(false);
    expect(stoppedOnLargeInput({ timedOut: false, stoppedIn: "test_large_pair_at_the_end" })).toBe(false);
  });
});
