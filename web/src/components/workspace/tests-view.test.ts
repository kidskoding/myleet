import { describe, expect, it } from "vitest";
import { loadNote, type LoadState } from "./tests-view";

const state = (over: Partial<LoadState> = {}): LoadState => ({ python: "now", pythonPct: 40, mbDone: 4.8, mbTotal: 12.1, smarts: "wait", lint: "now", error: null, cached: false, ...over });

describe("loadNote", () => {
  it("counts the download on the first visit", () => {
    const n = loadNote(state(), false);
    expect(n.title).toBe("Getting Python ready for the tests");
    expect(n.body).toContain("on your first visit: 4.8 of 12.1 MB so far");
  });

  it("says Python is starting once it's saved on this device, with no download count", () => {
    const n = loadNote(state({ cached: true, mbDone: 12.1 }), false);
    expect(n.title).toBe("Starting Python");
    expect(n.body).not.toMatch(/MB|first visit/);
  });

  it("asks for one online visit when offline and nothing is saved yet", () => {
    expect(loadNote(state(), true).title).toBe("Python needs one online visit");
  });
});
