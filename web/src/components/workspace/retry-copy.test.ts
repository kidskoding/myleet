import { describe, expect, it } from "vitest";
import { forRetry, retryResult, sameDay } from "./retry-copy";

describe("retryResult", () => {
  it("names a same-day retry as a retry, never a clean pass, with the whole clock", () => {
    const r = retryResult({ clock: "14:05", level: 1, back: "tomorrow" });
    expect(r.title).toBe("Passed on a retry in 14:05");
    expect(r.title).not.toMatch(/clean/i);
    expect(r.body).toBe("Nice recovery! You missed it earlier today, so it stays on level 1 and comes back tomorrow. A clean pass on a later day moves it up");
    expect(r.body.endsWith(".")).toBe(false);
  });

  it("tells a guest what an account would schedule instead of a level", () => {
    const r = retryResult({ clock: "9:12", level: 1, back: "tomorrow", guest: true });
    expect(r.body).toBe("Nice recovery! You missed it earlier today, so this pass doesn't count as clean yet. With an account, it would come back for review tomorrow");
  });

  it("leaves the time out when the clock never started", () => {
    expect(retryResult({ clock: null, level: 2, back: "tomorrow" }).title).toBe("Passed on a retry");
  });

  it("never names a level below 1", () => {
    expect(retryResult({ clock: "3:00", level: 0, back: "tomorrow" }).body).toContain("level 1");
  });
});

describe("forRetry", () => {
  const extras = { note: "A clean pass in 9 minutes. Nice work", next: null };

  it("keeps the clean-pass note and the skill change off a retry's sheet", () => {
    const kept = forRetry(true, extras);
    expect(kept.changes).toBe(false);
    expect(kept.extras?.note).toBeNull();
    expect(kept.extras?.next).toBeNull();
    expect(forRetry(true, null)).toEqual({ extras: null, changes: false });
  });

  it("leaves every other pass alone", () => {
    expect(forRetry(false, extras)).toEqual({ extras, changes: true });
  });
});

describe("sameDay", () => {
  it("tells today from yesterday in local time", () => {
    const noon = new Date(2026, 11, 17, 12).getTime();
    expect(sameDay(noon, new Date(2026, 11, 17, 23, 59).getTime())).toBe(true);
    expect(sameDay(noon, new Date(2026, 11, 18, 0, 1).getTime())).toBe(false);
  });
});
