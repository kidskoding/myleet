import { describe, expect, it } from "vitest";
import { opensAbove } from "./ui";

describe("opensAbove", () => {
  it("keeps a popover under a toolbar at the top of the screen", () => {
    expect(opensAbove({ top: 8, bottom: 52 }, 180, 844)).toBe(false);
  });

  it("opens above the phone's bottom Submit bar instead of running off the screen", () => {
    expect(opensAbove({ top: 788, bottom: 836 }, 180, 844)).toBe(true);
  });

  it("stays below when it fits, even low on the screen", () => {
    expect(opensAbove({ top: 500, bottom: 540 }, 180, 844)).toBe(false);
  });

  it("stays below when there is even less room above", () => {
    expect(opensAbove({ top: 60, bottom: 100 }, 900, 844)).toBe(false);
  });
});
