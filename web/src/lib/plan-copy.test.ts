import { beforeEach, describe, expect, it } from "vitest";
import { memoryStorage } from "./memory-storage";
import { catchUp, checkinDay, drawerLede, headCopy, masteringReviews, masteringStep, milestonesLine, onTrackLine, paceLine, proseMinutes, weekRecap, weeklyCheckin, withHourAdvice } from "./plan-copy";
import { recordPlanned, standing, unplannedDay } from "./plan-progress";
import type { Availability, Plan } from "./types";

beforeEach(() => {
  globalThis.localStorage = memoryStorage();
});

const day = (date: string, minutes: number, sessions = 1) => ({
  date,
  weekday: "mon",
  off: false,
  minutes,
  windows: [],
  sessions: Array.from({ length: sessions }, (_, i) => ({ id: `${date}-${i}`, start_ms: 0, end_ms: 0, minutes, title: "", items: [] })),
});

function plan(o: Partial<Plan> = {}): Plan {
  return {
    version: 1,
    generated_ms: 0,
    tz: "UTC",
    start: "2026-11-15",
    end: "2026-12-14",
    interview_date: "2026-12-15",
    pace: { median_secs: {}, speed: { easy: 1, medium: 1, hard: 1 }, new_minutes: { easy: 15, medium: 25, hard: 40 }, best_hour: null },
    days: Array.from({ length: 30 }, (_, i) => day(`2026-11-${String(15 + i).padStart(2, "0")}`, 112)) as unknown as Plan["days"],
    summary: { days_left: 30, sessions: 30, minutes: 3360, reviews: 0, new: 0, drills: 0, mocks: 7, checkpoints: 0, headline: "" },
    ...o,
  };
}

const evenings: Availability[] = [{ days: ["mon", "tue", "wed", "thu", "fri"], start: "19:00", end: "21:00" }];

describe("Plan copy", () => {
  it("writes a personal header from the plan", () => {
    const h = headCopy({ plan: plan(), company: "Meta", name: "Anirudh", windows: evenings, weekday: 60, weekend: 90, today: "2026-11-15" });
    expect(h.title).toBe("Your road to Meta, Anirudh");
    expect(h.lede).toBe(
      "30 days until your Meta interview on Dec 15. You'll practice about an hour on weekday evenings and a bit more on weekends, with mock interviews getting closer together toward the end, and the plan adjusts after every solve",
    );
    const none = headCopy({ plan: plan({ interview_date: null }), company: null, name: null, windows: [], today: "2026-11-15" });
    expect(none.title).toBe("Your next four weeks");
    expect(none.lede).toContain("and the plan adjusts after every solve. Keep building a steady practice routine, with reviews that help what you learn stick");
  });

  it("supports working toward a company without an interview date", () => {
    const h = headCopy({ plan: plan({ interview_date: null }), company: "Google", name: "Alex", windows: evenings, weekday: 60, today: "2026-11-15" });
    expect(h.title).toBe("Your road to Google, Alex");
    expect(h.lede).toContain("Your plan works toward Google through its practice set");
    expect(h.lede).not.toContain("days until");
  });

  it("names the mix of companies and focus topics", () => {
    const both = headCopy({ plan: plan({ interview_date: null }), company: "Stripe", companies: ["Stripe", "Ramp"], topics: ["graphs"], name: null, windows: evenings, weekday: 60, today: "2026-11-15" });
    expect(both.title).toBe("Your road to Stripe and Ramp");
    expect(both.lede).toMatch(/Your plan works through your Stripe and Ramp sets and puts extra time on graphs$/);
    const topics = headCopy({ plan: plan({ interview_date: null }), company: null, topics: ["graphs", "trees"], name: null, windows: evenings, weekday: 60, today: "2026-11-15" });
    expect(topics.title).toBe("Your next four weeks");
    expect(topics.lede).toMatch(/Your plan puts extra time on graphs and trees, with reviews that keep the rest fresh$/);
    const dated = headCopy({ plan: plan(), company: "Meta", topics: ["graphs"], name: null, windows: evenings, weekday: 60, today: "2026-11-15" });
    expect(dated.lede).toMatch(/^30 days until your Meta interview on Dec 15\. .* Extra time goes to graphs$/);
  });

  it("joins milestones with an Oxford comma", () => {
    const m = (module_title: string, date: string) => ({ module_title, date, focus: true });
    expect(milestonesLine([m("Graphs", "2027-02-09"), m("Dynamic Programming", "2027-03-20")])).toBe("At your pace, graphs is mastered around Feb 9 and dynamic programming around Mar 20");
    expect(milestonesLine([m("Graphs", "2027-02-09"), m("Trees", "2027-03-01"), m("Dynamic Programming", "2027-03-20")])).toBe(
      "At your pace, graphs is mastered around Feb 9, trees around Mar 1, and dynamic programming around Mar 20",
    );
    expect(milestonesLine([])).toBeNull();
    expect(milestonesLine(undefined)).toBeNull();
  });

  it("says what moves the current technique to its next step", () => {
    const p = (state: "unseen" | "learning") => ({ id: "x", title: "X", state });
    expect(masteringStep({ stage: "learning", problems: [p("unseen")] })).toBe("A few clean solves on its first problems will make it Solid");
    expect(masteringStep({ stage: "learning", problems: [p("learning"), p("unseen")] })).toBe("A few more clean solves will make it Solid");
    expect(masteringStep({ stage: "solid", problems: [] })).toBe("It's Solid now, and a few more clean solves will make it Strong");
    expect(masteringStep({ stage: "gate", problems: [] })).toMatch(/haven't seen yet confirms/);
  });

  it("counts the reviews waiting in the technique", () => {
    expect(masteringReviews(0)).toBeNull();
    expect(masteringReviews(1)).toBe("One of its problems is due for a review");
    expect(masteringReviews(3)).toBe("Three of its problems are due for a review");
    expect(masteringReviews(12)).toBe("12 of its problems are due for a review");
  });

  it("says the sessions kept and the pace", () => {
    const s = { kept: 4, of: 4, run: 0, slipped: [], days: [] } as never;
    expect(onTrackLine(s, null)).toBe("You've kept all four of your last sessions, and you're on pace for the next four weeks");
    expect(onTrackLine(s, "2026-12-15", "Meta")).toBe("You've kept all four of your last sessions, and you're right on pace for Meta on Dec 15");
  });

  it("talks about pace only once there's enough data", () => {
    const p = plan().pace;
    const targets = { easy: 15, medium: 25, hard: 40 };
    expect(paceLine({ ...p, sample: 2 }, targets)).toMatch(/^After a few more solves we'll size sessions to your own speed/);
    expect(paceLine({ ...p, sample: 8, median_secs: { medium: 22 * 60 } }, targets)).toBe("You solve mediums in about 22 minutes, a bit faster than the 25-minute target");
  });

  it("names the evenings you usually practice", () => {
    const cells: [number, number][] = [0, 1, 2, 3, 4].map((d) => [d, 40]);
    expect(drawerLede({ sessions: 5, cells, suggestion: null })).toBe("You've been solving weekday evenings around 8 pm, so we started there. Change anything and your plan reshapes as you go");
  });

  it("records planned days and tells kept from missed", () => {
    recordPlanned(plan({ start: "2026-11-13", days: [day("2026-11-13", 60)] as never }));
    recordPlanned(plan({ start: "2026-11-14", days: [day("2026-11-14", 60)] as never }));
    // Solved on the 13th for 70 minutes; nothing on the 14th.
    const t = (h: number, m = 0) => new Date(2026, 10, 13, h, m).toISOString();
    const events = [
      { t: t(19), kind: "started", problem: "a", attempt: "x", mode: "practice" },
      { t: t(20, 10), kind: "passed", problem: "a", attempt: "x", mode: "practice" },
    ]
      .map((e) => JSON.stringify(e))
      .join("\n");
    const s = standing(events, new Date("2026-11-15T12:00:00"));
    expect(s.days.map((d) => d.status)).toEqual(["done", "missed"]);
    expect([s.kept, s.of]).toEqual([1, 2]);
    expect(onTrackLine(s, "2026-12-15")).toBe("You've kept one of your last two sessions, and you're right on pace for Dec 15");
    expect(onTrackLine(s, "2026-12-15", "Meta")).toBe("You've kept one of your last two sessions, and you're right on pace for Meta on Dec 15");
    expect(catchUp(s)?.title).toBe("Saturday's session didn't happen.");
  });

  it("reads a past day with no plan record from the event log", () => {
    const t = (h: number, m = 0) => new Date(2026, 10, 13, h, m).toISOString();
    const events = [
      { t: t(19), kind: "started", problem: "a", attempt: "x", mode: "practice" },
      { t: t(20, 10), kind: "passed", problem: "a", attempt: "x", mode: "practice" },
    ]
      .map((e) => JSON.stringify(e))
      .join("\n");
    expect(unplannedDay(events, "2026-11-13")).toBe("Practiced 1 h 10 min");
    expect(unplannedDay(events, "2026-11-14")).toBe("No practice");
    const at = (h: number, m: number) => new Date(2026, 10, 16, h, m).toISOString();
    const day = (end: [number, number]) =>
      [
        { t: at(19, 0), kind: "started", problem: "b", attempt: "y", mode: "practice" },
        { t: at(...end), kind: "passed", problem: "b", attempt: "y", mode: "practice" },
      ]
        .map((e) => JSON.stringify(e))
        .join("\n");
    expect(unplannedDay(day([20, 0]), "2026-11-16")).toBe("Practiced 1 h");
    expect(unplannedDay(day([19, 40]), "2026-11-16")).toBe("Practiced 40 min");
  });

  it("never counts a slipped day as kept, so the check-in and catch-up agree", () => {
    localStorage.setItem("myleet:plan-ledger", JSON.stringify({ "2026-11-12": { minutes: 60, sessions: 1 }, "2026-11-13": { minutes: 60, sessions: 1 } }));
    // Ten minutes on the 13th: under half the hour, so slipped and not kept.
    const t = (d: number, h: number, m = 0) => new Date(2026, 10, d, h, m).toISOString();
    const events = [
      { t: t(12, 19), kind: "opened", problem: "a", attempt: "x", mode: "practice" },
      { t: t(12, 19, 50), kind: "passed", problem: "a", attempt: "x", mode: "practice" },
      { t: t(13, 19), kind: "opened", problem: "b", attempt: "y", mode: "practice" },
      { t: t(13, 19, 5), kind: "gave_up", problem: "b", attempt: "y", mode: "practice" },
    ]
      .map((e) => JSON.stringify(e))
      .join("\n");
    const s = standing(events, new Date("2026-11-15T12:00:00"));
    expect([s.kept, s.of, s.slipped.length]).toEqual([1, 2, 1]);
    expect(onTrackLine(s, null)).toBe("You've kept one of your last two sessions, and you're on pace for the next four weeks");
    expect(weeklyCheckin({ standing: s, today: "2026-11-15", windows: [], topics: ["Opposite-End Pointers"], date: "2026-11-27", focus: "Stack Fundamentals" })?.body).toBe(
      "This week you kept one of two sessions. You moved forward on opposite-end pointers. You're on pace for Nov 27. Next week stays on stack fundamentals, the technique you're mastering now. Keep this pace, add a little time, or shift the date if your interview moved",
    );
    expect(catchUp(s)?.body).toContain("spread those 50 minutes");
  });

  it("recaps the week with solves, clean passes and the best comeback", () => {
    const t = (d: number, h: number) => new Date(2026, 10, d, h).getTime();
    const line = (ms: number, kind: string, problem: string, attempt: string) => JSON.stringify({ t: new Date(ms).toISOString(), kind, problem, attempt, mode: "practice" });
    const events = [
      line(t(10, 19), "opened", "lswr", "a1"),
      line(t(10, 20), "gave_up", "lswr", "a1"),
      line(t(12, 19), "opened", "two", "a2"),
      line(t(12, 19) + 600_000, "passed", "two", "a2"),
      line(t(13, 19), "opened", "lswr", "a3"),
      line(t(13, 19) + 1_200_000, "passed", "lswr", "a3"),
    ].join("\n");
    const titles: Record<string, string> = { lswr: "Longest Substring", two: "Two Sum" };
    const r = weekRecap(events, "2026-11-15", (id) => titles[id] ?? null);
    expect(r).toEqual({ solved: 2, clean: 2, best: { title: "Longest Substring", days: 3 } });
    const s = { kept: 3, of: 4, run: 0, slipped: [], days: [{ date: "2026-11-13", status: "done", planned: 60, practised: 60, sessions: 4, kept: 3 }] } as never;
    expect(weeklyCheckin({ standing: s, today: "2026-11-15", windows: [], topics: [], date: null, recap: r })?.body).toBe(
      "This week you kept three of four sessions and solved two problems, all of them clean. You solved Longest Substring cleanly three days after it got the better of you! You're on pace. Keep this pace, add a little time, or adjust your practice schedule",
    );
    expect(proseMinutes(1)).toBe("1 minute");
    expect(proseMinutes(150)).toBe("about 3 hours");
  });

  it("checks in on Sunday unless you never practice then", () => {
    expect(checkinDay([])).toBe(0);
    expect(checkinDay([{ days: ["mon", "wed"], start: "19:00", end: "20:00" }])).toBe(1);
  });
});

describe("withHourAdvice", () => {
  const ins = { kind: "clean_hour", icon: "clock-3", text: "Your cleanest hour is **11 am to 12 pm**", hour: 11 };
  const days = (start: string, end: string, off = false) => [{ off, windows: [{ start, end }] }] as unknown as Plan["days"];

  it("recommends the hour against the windows the plan practices in", () => {
    expect(withHourAdvice(ins, days("18:00", "21:00")).text).toBe(
      "Your cleanest hour is **11 am to 12 pm**. 11 am isn't one of your practice times yet, so if your week has room, a session then is the best slot for new problems",
    );
    expect(withHourAdvice(ins, days("10:00", "12:00")).text).toContain("11 am is already one of your practice times");
    expect(withHourAdvice(ins, days("10:00", "12:00", true)).text).toContain("isn't one of your practice times");
  });

  it("leaves other insights alone", () => {
    const vol = { kind: "volume", icon: "calendar-check", text: "You made **38 attempts** this week" };
    expect(withHourAdvice(vol, days("18:00", "21:00"))).toBe(vol);
  });
});
