import { describe, expect, it } from "vitest";
import type { MockResult } from "./mock";
import { dayStart, eventsBefore, gains, lastSessionDay, lookbacks, mockTrend, shifts, sinceLine, snapshot, whenSaid } from "./since";
import type { SkillLevel } from "./types";

const now = new Date(2026, 11, 16, 9);
const at = (day: string, h = 12) => new Date(`${day}T${String(h).padStart(2, "0")}:00:00`).getTime();
const snap = (levels: Record<string, SkillLevel>, mastered: string[] = []) =>
  snapshot(
    Object.entries(levels).map(([technique, level]) => ({ technique, technique_title: technique, level })),
    Object.fromEntries(mastered.map((id) => [id, { status: "mastered" }])),
  );
const title = (id: string) => ({ va: "Valid Anagram", ts: "Two Sum", cd: "Contains Duplicate" })[id] ?? id;
const mock = (day: string, green: boolean[]): MockResult => ({ id: day, start: at(day, 10), end: at(day, 11), secs: 3600, source: "mixed" as never, company: null, timeUp: false, problems: green.map((g, i) => ({ id: `p${i}`, green: g }) as never) });

describe("eventsBefore", () => {
  it("keeps the lines before the cutoff and drops unreadable ones", () => {
    const text = ['{"t":"2026-12-14T10:00:00Z","kind":"passed"}', "not json", '{"t":"2026-12-15T10:00:00Z","kind":"passed"}'].join("\n");
    expect(eventsBefore(text, Date.parse("2026-12-15T00:00:00Z"))).toBe('{"t":"2026-12-14T10:00:00Z","kind":"passed"}');
  });
});

describe("lastSessionDay", () => {
  it("finds the latest finished practice day before today", () => {
    const atts = [
      { mode: "practice", end: at("2026-12-12") },
      { mode: "drill", end: at("2026-12-14") },
      { mode: "placement", end: at("2026-12-15") },
      { mode: "practice", end: null },
      { mode: "practice", end: at("2026-12-16") },
    ];
    expect(lastSessionDay(atts, "2026-12-16")).toBe("2026-12-14");
    expect(lastSessionDay([], "2026-12-16")).toBeNull();
  });
});

describe("gains", () => {
  it("lists topics that moved up, biggest move first, and newly mastered problems", () => {
    const g = gains(snap({ "Two Pointers": "shaky", Hashing: "building", Trees: "solid" }, ["ts"]), snap({ "Two Pointers": "building", Hashing: "strong", Trees: "building", Heaps: "shaky" }, ["ts", "va"]));
    expect(g.ups.map((u) => u.title)).toEqual(["Hashing", "Two Pointers", "Heaps"]);
    expect(g.ups[2]).toEqual({ title: "Heaps", from: "new", to: "shaky" });
    expect(g.mastered).toEqual(["va"]);
  });
});

describe("whenSaid", () => {
  it("says yesterday, a weekday within the week, then a date", () => {
    expect(whenSaid("2026-12-15", now)).toBe("Yesterday");
    expect(whenSaid("2026-12-14", now)).toBe("On Monday");
    expect(whenSaid("2026-12-01", now)).toBe("On Dec 1");
  });
});

describe("sinceLine", () => {
  const up = (title: string, from: SkillLevel, to: SkillLevel) => ({ title, from, to });
  it("names one topic's move and a mastered problem", () => {
    expect(sinceLine({ day: "2026-12-15", now, title, gains: { ups: [up("Two Pointers", "shaky", "building")], mastered: ["va"] } })).toEqual({
      text: "Yesterday you moved two pointers up from shaky to building and mastered Valid Anagram",
      topics: ["two pointers"],
    });
  });
  it("counts three or more topics and problems", () => {
    const ups = [up("Hashing", "building", "strong"), up("Two Pointers", "shaky", "building"), up("Trees", "building", "solid")];
    expect(sinceLine({ day: "2026-12-14", now, title, gains: { ups, mastered: ["va", "ts", "cd"] } })?.text).toBe("On Monday you moved three topics up a level, including hashing, and mastered three problems");
    expect(sinceLine({ day: "2026-12-15", now, title, gains: { ups: ups.slice(0, 2), mastered: [] } })?.text).toBe("Yesterday you moved hashing and two pointers up a level");
  });
  it("compares the day's mock with the round before it", () => {
    const mocks = [mock("2026-12-15", [true, true]), mock("2026-12-10", [true, false])];
    expect(sinceLine({ day: "2026-12-15", now, title, gains: { ups: [], mastered: [] }, mocks })?.text).toBe("In yesterday's mock you solved 2 of 2, up from 1 of 2 the time before");
    expect(sinceLine({ day: "2026-12-15", now, title, gains: { ups: [], mastered: ["va"] }, mocks })?.text).toBe("Yesterday you mastered Valid Anagram. In that mock you solved 2 of 2, up from 1 of 2 the time before");
    expect(sinceLine({ day: "2026-12-14", now, title, gains: { ups: [], mastered: [] }, mocks: [mock("2026-12-14", [true])] })?.text).toBe("In your mock on Monday you solved 1 of 1");
  });
  it("stays quiet when nothing moved up and a mock went worse", () => {
    expect(sinceLine({ day: "2026-12-15", now, title, gains: { ups: [], mastered: [] } })).toBeNull();
    const mocks = [mock("2026-12-15", [true, false]), mock("2026-12-10", [true, true])];
    expect(sinceLine({ day: "2026-12-15", now, title, gains: { ups: [], mastered: [] }, mocks })).toBeNull();
  });
  it("doesn't count a first try that lands on shaky as a move up", () => {
    expect(sinceLine({ day: "2026-12-15", now, title, gains: { ups: [up("Heaps", "new", "shaky")], mastered: [] } })).toBeNull();
    expect(sinceLine({ day: "2026-12-15", now, title, gains: { ups: [up("Heaps", "new", "building")], mastered: [] } })?.text).toBe("Yesterday you moved heaps up from new to building");
  });
  it("takes a lead in place of the day", () => {
    expect(sinceLine({ day: "2026-12-15", now, title, lead: "This past week", gains: { ups: [up("Trees", "building", "solid")], mastered: [] } })?.text).toBe("This past week you moved trees up from building to solid");
  });
});

describe("shifts", () => {
  it("lists ups first, then topics that slipped back", () => {
    const moved = shifts(snap({ Trees: "solid", Heaps: "shaky", Graphs: "building" }), snap({ Trees: "building", Heaps: "solid", Graphs: "building" }));
    expect(moved.map((m) => [m.title, m.from, m.to, m.up])).toEqual([
      ["Heaps", "shaky", "solid", true],
      ["Trees", "solid", "building", false],
    ]);
  });
});

describe("lookbacks", () => {
  it("keeps the weeks after the first practice, else a week, else none", () => {
    expect(lookbacks(at("2026-10-01"), "2026-12-16").map((r) => r.weeks)).toEqual([4, 8]);
    expect(lookbacks(at("2026-12-01"), "2026-12-16")).toEqual([{ weeks: 1, cutoff: dayStart("2026-12-09") }]);
    expect(lookbacks(at("2026-12-12"), "2026-12-16")).toEqual([]);
    expect(lookbacks(null, "2026-12-16")).toEqual([]);
  });
});

describe("mockTrend", () => {
  it("counts the rounds and compares the latest with the ones before", () => {
    expect(mockTrend([])).toBeNull();
    expect(mockTrend([mock("2026-12-15", [true, false])])).toBe("You've done one mock round and solved 1 of 2 problems");
    expect(mockTrend([mock("2026-12-15", [true, true]), mock("2026-12-10", [true, false])])).toBe(
      "You've done two mock rounds and solved 3 of 4 problems. In your latest round you solved 2 of 2, up from 1 of 2 in the round before",
    );
    const six = ["2026-12-15", "2026-12-14", "2026-12-13", "2026-12-10", "2026-12-09", "2026-12-08"].map((d, i) => mock(d, i < 3 ? [true, false] : [true, true]));
    expect(mockTrend(six)).toBe("You've done six mock rounds and solved 9 of 12 problems. In your last three rounds you solved 3 of 6, down from 6 of 6 in the three before");
  });
});
