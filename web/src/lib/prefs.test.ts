import { beforeEach, describe, expect, it } from "vitest";
import { fromServer, isDefaultServer, toServer, type ServerSettings } from "./account";
import { FAMILIES } from "./flavors";
import { memoryStorage } from "./memory-storage";
import {
  adoptAppearance,
  DEFAULT_PREFS,
  planSettings,
  readPrefs,
  readTheme,
  resolvedTheme,
  readAppearance,
  setFamily,
  setMode,
  setTheme,
  DARK_KEY,
  MODE_KEY,
  dropPastInterviews,
  updatePrefs,
} from "./prefs";

beforeEach(() => {
  globalThis.localStorage = memoryStorage();
});

describe("theme", () => {
  it("defaults to Macchiato in dark mode and Latte in light, ignoring unknown values", () => {
    expect(readTheme()).toBe("macchiato");
    localStorage.setItem(DARK_KEY, "latte");
    expect(readTheme()).toBe("macchiato");
    localStorage.setItem(DARK_KEY, "neon");
    expect(readTheme()).toBe("macchiato");
    localStorage.setItem(MODE_KEY, "light");
    expect(readTheme()).toBe("latte");
  });
  it("picks a family per mode and keeps each mode's variant", () => {
    setTheme("tokyo-night-storm");
    expect(readAppearance()).toEqual({ mode: "dark", dark: "tokyo-night-storm", light: "tokyo-night-day" });
    setMode("light");
    expect(readTheme()).toBe("tokyo-night-day");
    expect(resolvedTheme()).toBe("light");
    setMode("dark");
    expect(readTheme()).toBe("tokyo-night-storm");
    setFamily(FAMILIES[0]);
    expect(readTheme()).toBe("macchiato");
    expect(localStorage.getItem(DARK_KEY)).toBeNull();
    setTheme("mocha");
    setFamily(FAMILIES[0]);
    expect(readTheme()).toBe("mocha");
  });
  it("adopts the account's theme and ignores anything unknown", () => {
    adoptAppearance({ theme: "rose-pine-dawn", dark_theme: "rose-pine-moon" });
    expect(readAppearance()).toEqual({ mode: "light", dark: "rose-pine-moon", light: "rose-pine-dawn" });
    adoptAppearance({ theme: "gruvbox-dark" });
    expect(readAppearance()).toEqual({ mode: "dark", dark: "gruvbox-dark", light: "gruvbox-light" });
    adoptAppearance({ theme: "system" });
    expect(readTheme()).toBe("macchiato");
    adoptAppearance({ theme: 3 });
    expect(readTheme()).toBe("macchiato");
  });
});

describe("prefs", () => {
  it("deep-merges patches over defaults", () => {
    updatePrefs({ editor: { keymap: "vim" }, plan: { companies: ["google"] } });
    const p = readPrefs();
    expect(p.editor.keymap).toBe("vim");
    expect(p.editor.fontSize).toBe(DEFAULT_PREFS.editor.fontSize);
    expect(p.plan.companies).toEqual(["google"]);
    expect(p.plan.sessionMinutes).toBe(45);
  });

  it("survives corrupt storage", () => {
    localStorage.setItem("myleet-prefs", "{nope");
    expect(readPrefs()).toEqual(DEFAULT_PREFS);
  });

  it("round-trips the account settings and drops invalid windows", () => {
    updatePrefs({
      newPerDay: 4,
      setupHidden: ["leetcode"],
      language: "typescript",
      plan: {
        goal: "coop",
        interviewDate: "2026-12-07",
        dailyMinutes: 90,
        aims: ["companies", "sharp"],
        availability: [
          { days: ["mon"], start: "19:00", end: "20:00" },
          { days: [], start: "08:00", end: "09:00" },
          { days: ["sat"], start: "22:00", end: "21:00" },
        ],
      },
    });
    const server = { ...toServer(readPrefs()), theme: "system" } as ServerSettings;
    expect(server.availability).toEqual([{ days: ["mon"], start: "19:00", end: "20:00" }]);
    expect(planSettings().daily_minutes).toBe(90);
    globalThis.localStorage = memoryStorage();
    updatePrefs(fromServer(server));
    expect(readPrefs().plan.interviewDate).toBe("2026-12-07");
    expect(readPrefs().newPerDay).toBe(4);
    // The goals picked follow the account to a new device.
    expect(readPrefs().plan.aims).toEqual(["companies", "sharp"]);
    // So do the role and what was hidden from "Finish setting up".
    expect(readPrefs().plan.goal).toBe("coop");
    expect(readPrefs().setupHidden).toEqual(["leetcode"]);
    // And the language they solve in.
    expect(readPrefs().language).toBe("typescript");
    // A Worker that predates languages, or one that sends a language this build doesn't know, leaves the device's own.
    const { language: _, ...older } = server;
    expect(fromServer(older).language).toBe("typescript");
    expect(fromServer({ ...server, language: "cobol" as never }).language).toBe("typescript");
    expect(isDefaultServer(server)).toBe(false);
    expect(isDefaultServer({ ...toServer(DEFAULT_PREFS), theme: "system" } as ServerSettings)).toBe(true);
    // A language picked on another device makes the account not fresh, so this device adopts it.
    expect(isDefaultServer({ ...toServer(DEFAULT_PREFS), language: "typescript" } as ServerSettings)).toBe(false);
  });
});

describe("interviews", () => {
  it("migrates a single saved date to one interview with no company", () => {
    localStorage.setItem("myleet-prefs", JSON.stringify({ plan: { interviewDate: "2099-02-13" } }));
    expect(readPrefs().plan.interviews).toEqual([{ date: "2099-02-13", company: null }]);
  });

  it("keeps the next date and the list in step", () => {
    updatePrefs({ plan: { interviews: [{ date: "2099-03-02", company: "stripe" }, { date: "2099-02-13", company: "meta" }] } });
    expect(readPrefs().plan.interviewDate).toBe("2099-02-13");
    expect(planSettings().interviews?.map((i) => i.company)).toEqual(["meta", "stripe"]);
    // A preset moves the next interview and keeps its company.
    updatePrefs({ plan: { interviewDate: "2099-02-20" } });
    expect(readPrefs().plan.interviews[0]).toEqual({ date: "2099-02-20", company: "meta" });
    // "No date" drops only the next one.
    updatePrefs({ plan: { interviewDate: null } });
    expect(readPrefs().plan.interviews).toEqual([{ date: "2099-03-02", company: "stripe" }]);
    expect(readPrefs().plan.interviewDate).toBe("2099-03-02");
  });

  it("moves on to the next interview once the first one passes", () => {
    updatePrefs({ plan: { interviews: [{ date: "2000-01-10", company: "meta" }, { date: "2099-02-13", company: "stripe" }] } });
    // Saved as the list's next date when written; reading it again finds the one still ahead.
    localStorage.setItem("myleet-prefs", JSON.stringify({ ...readPrefs(), plan: { ...readPrefs().plan, interviewDate: "2000-01-10" } }));
    expect(readPrefs().plan.interviewDate).toBe("2099-02-13");
  });

  it("keeps the latest date once every interview has passed", () => {
    updatePrefs({ plan: { interviews: [{ date: "2000-01-10", company: "meta" }, { date: "2000-02-01", company: "stripe" }] } });
    expect(readPrefs().plan.interviewDate).toBe("2000-02-01");
  });

  it("drops only the interviews that have passed when you keep practicing without a date", () => {
    updatePrefs({ plan: { interviews: [{ date: "2000-01-10", company: "meta" }, { date: "2000-02-01", company: "google" }, { date: "2099-02-13", company: "stripe" }] } });
    dropPastInterviews();
    expect(readPrefs().plan.interviews).toEqual([{ date: "2099-02-13", company: "stripe" }]);
    updatePrefs({ plan: { interviews: [{ date: "2000-01-10", company: "meta" }, { date: "2000-02-01", company: "google" }] } });
    dropPastInterviews();
    expect(readPrefs().plan.interviews).toEqual([]);
    expect(readPrefs().plan.interviewDate).toBeNull();
  });
});

describe("plan history and day records", () => {
  const server = (extra: Partial<ServerSettings>) => ({ ...toServer(readPrefs()), theme: "system", ...extra }) as ServerSettings;

  it("unions history by entry and keeps the newest record per day", () => {
    const a = { date: "2099-01-01", kind: "date" as const, text: "Set the interview for Feb 13" };
    const b = { date: "2099-01-05", kind: "time" as const, text: "Daily time from 1 hour to 2 hours on weekdays" };
    updatePrefs({ plan: { history: [a] } });
    localStorage.setItem("myleet:plan-ledger", JSON.stringify({ "2099-01-02": { minutes: 60, sessions: 2, at: 100 }, "2099-01-03": { minutes: 30, sessions: 1, at: 50 } }));
    updatePrefs(fromServer(server({ plan_history: [b, a], plan_ledger: { "2099-01-02": { minutes: 45, sessions: 1, at: 200 }, "2099-01-04": { minutes: 20, sessions: 1, at: 10 } } })));
    expect(readPrefs().plan.history).toEqual([a, b]);
    expect(JSON.parse(localStorage.getItem("myleet:plan-ledger") ?? "{}")).toEqual({
      "2099-01-02": { minutes: 45, sessions: 1, at: 200 },
      "2099-01-03": { minutes: 30, sessions: 1, at: 50 },
      "2099-01-04": { minutes: 20, sessions: 1, at: 10 },
    });
    expect(toServer(readPrefs()).plan_history).toEqual([a, b]);
  });
});

describe("nextInterview and pacingInterview", () => {
  const ivs = [
    { date: "2026-12-07", company: "google" },
    { date: "2026-11-18", company: "meta" },
  ];
  it("on interview day, today's is next but the plan paces to the one after", async () => {
    const { nextInterview, pacingInterview } = await import("./prefs");
    expect(nextInterview(ivs, "2026-11-18")?.company).toBe("meta");
    expect(pacingInterview(ivs, "2026-11-18")?.company).toBe("google");
    expect(pacingInterview([ivs[1]!], "2026-11-18")?.company).toBe("meta");
    expect(pacingInterview(ivs, "2026-12-20")?.company).toBe("google");
  });
});

describe("interview times", () => {
  it("survive saving the interview list", async () => {
    const { readPrefs, updatePrefs } = await import("./prefs");
    updatePrefs({ plan: { interviews: [{ date: "2099-12-07", company: "google", time: "14:00" }, { date: "2099-12-21", company: "meta" }] } });
    expect(readPrefs().plan.interviews).toEqual([
      { date: "2099-12-07", company: "google", time: "14:00" },
      { date: "2099-12-21", company: "meta" },
    ]);
  });
});
