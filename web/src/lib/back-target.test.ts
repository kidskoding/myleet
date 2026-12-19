import { describe, expect, it } from "vitest";
import { backTarget } from "./back-target";

const at = (path: string) => `https://myleet.dev${path}`;

describe("workspace back target", () => {
  it("returns to the page the learner came from", () => {
    expect(backTarget(at("/learn/04-sliding-window"), null)).toEqual({ href: "/learn/04-sliding-window", label: "Back to Learn", history: true });
    expect(backTarget(at("/progress/skills#arrays/hashing"), null)).toMatchObject({ label: "Back to Skills", history: true });
    expect(backTarget(at("/progress"), null).label).toBe("Back to Progress");
    expect(backTarget(at("/plan"), null).label).toBe("Back to Plan");
    expect(backTarget(at("/notes/curriculum/04_sliding_window/notes/01_fixed"), null).label).toBe("Back to the note");
    expect(backTarget(at("/app"), null).label).toBe("Back to Today");
  });

  it("falls back to the from param, then Today", () => {
    expect(backTarget(null, "skills")).toEqual({ href: "/progress/skills", label: "Back to Skills", history: false });
    expect(backTarget(at("/p/two-sum"), "skills").label).toBe("Back to Skills");
    expect(backTarget(at("/p/two-sum"), null)).toEqual({ href: "/app", label: "Back to Today", history: false });
    expect(backTarget(null, "toString")).toEqual({ href: "/app", label: "Back to Today", history: false });
    expect(backTarget(null, "settings").label).toBe("Back to Today");
  });
});
