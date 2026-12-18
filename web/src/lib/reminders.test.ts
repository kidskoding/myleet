import { describe, expect, it } from "vitest";
import { inQuiet, reminderSchedule, toPlanned, type RemindPlan, type ScheduleOptions } from "./reminders";
import { localDay } from "./streak";

const at = (d: number, h: number, m = 0) => new Date(2026, 10, d, h, m).getTime();
const day = (d: number) => localDay(new Date(at(d, 12)));
const o: ScheduleOptions = { lead: 15, time: "19:00", quietFrom: "23:00", quietTo: "08:00", solvedToday: false, today: null };
const session = (d: number, h: number, extra: object = {}) => ({ start_ms: at(d, h), title: "3 reviews, 1 new", minutes: 60, reviews: 3, fresh: 1, focus: "two pointers", ...extra });
/** The session reminders, without the daily ones that fill days with nothing planned. */
const sessions = (r: ReturnType<typeof reminderSchedule>) => r.filter((i) => i.title !== "Your next problem is ready");
const plan = (days: RemindPlan["days"], interviews: RemindPlan["interviews"] = []): RemindPlan => ({ days, interviews });

describe("planned reminders", () => {
  it("come lead minutes before each session and say what it holds", () => {
    const r = sessions(reminderSchedule(new Date(at(14, 12)), plan([{ date: day(14), sessions: [session(14, 21)] }, { date: day(15), sessions: [session(15, 9)] }]), o));
    expect(r.map((i) => i.at_ms)).toEqual([at(14, 20, 45), at(15, 8, 45)]);
    expect(r[0]).toMatchObject({ title: "Two pointers at 9 pm", body: "3 reviews and 1 new problem, about 1 h", url: "/app" });
  });
  it("name an interview coming up, counted from the session's day", () => {
    const r = sessions(reminderSchedule(new Date(at(14, 12)), plan([{ date: day(16), sessions: [session(16, 21)] }], [{ date: day(25), name: "Google" }]), o));
    expect(r[0]?.body).toBe("3 reviews and 1 new problem, about 1 h. Your Google interview is in 9 days");
    const tomorrow = sessions(reminderSchedule(new Date(at(14, 12)), plan([{ date: day(14), sessions: [session(14, 21)] }], [{ date: day(15), name: null }]), o));
    expect(tomorrow[0]?.body).toMatch(/Your interview is tomorrow$/);
  });
  it("name a weak spot when no interview is near", () => {
    const r = sessions(reminderSchedule(new Date(at(14, 12)), plan([{ date: day(14), sessions: [session(14, 21, { weak: "sliding window" })] }]), o));
    expect(r[0]?.body).toBe("3 reviews and 1 new problem, about 1 h. Sliding window is one of your weak spots");
  });
  it("give a mock its own lead and title", () => {
    const s = toPlanned({ start_ms: at(14, 21), title: "Mock interview", minutes: 45, items: [{ kind: "mock", technique: null }] as never }, 30);
    const r = sessions(reminderSchedule(new Date(at(14, 12)), plan([{ date: day(14), sessions: [s] }]), o));
    expect(r[0]).toMatchObject({ at_ms: at(14, 20, 30), title: "Mock interview at 9 pm", body: "Mock interview, about 45 min" });
  });
  it("skip past and quiet-hour sessions, and today once today's work is done", () => {
    const days = [{ date: day(14), sessions: [session(14, 11), session(14, 23, { start_ms: at(14, 23, 30), minutes: 30 }), session(14, 21)] }, { date: day(15), sessions: [session(15, 21)] }];
    expect(sessions(reminderSchedule(new Date(at(14, 12)), plan(days), o)).map((i) => i.at_ms)).toEqual([at(14, 20, 45), at(15, 20, 45)]);
    const done = { ...o, solvedToday: true, today: { day: day(14), due: 0, mins: 0, left: 0 } };
    expect(sessions(reminderSchedule(new Date(at(14, 12)), plan(days), done)).map((i) => i.at_ms)).toEqual([at(15, 20, 45)]);
  });
  it("fill days with nothing planned at the daily time, and skip days off", () => {
    const r = reminderSchedule(new Date(at(14, 12)), plan([{ date: day(14), sessions: [session(14, 21)] }, { date: day(15), sessions: [] }, { date: day(16), off: true, sessions: [] }]), o);
    expect(r.slice(0, 3).map((i) => i.at_ms)).toEqual([at(14, 20, 45), at(15, 19), at(17, 19)]);
    expect(r[1]).toMatchObject({ title: "Your next problem is ready" });
    expect(r).toHaveLength(6);
  });
});

describe("daily reminders without a plan", () => {
  it("come at the daily time for a week, with today's reviews in today's", () => {
    const r = reminderSchedule(new Date(at(14, 12)), null, { ...o, today: { day: day(14), due: 3, mins: 25 } });
    expect(r).toHaveLength(7);
    expect(r[0]).toMatchObject({ at_ms: at(14, 19), title: "3 reviews are waiting for you today", body: "They take about 25 min" });
    expect(r[1]).toMatchObject({ at_ms: at(15, 19), title: "Your next problem is ready" });
  });
  it("skip today once something is solved, and a time already past", () => {
    expect(reminderSchedule(new Date(at(14, 12)), null, { ...o, solvedToday: true })[0]?.at_ms).toBe(at(15, 19));
    expect(reminderSchedule(new Date(at(14, 20)), null, o)[0]?.at_ms).toBe(at(15, 19));
  });
});

describe("quiet hours", () => {
  it("wrap midnight", () => {
    expect(inQuiet(new Date(at(14, 23, 30)), "23:00", "08:00")).toBe(true);
    expect(inQuiet(new Date(at(14, 7)), "23:00", "08:00")).toBe(true);
    expect(inQuiet(new Date(at(14, 12)), "23:00", "08:00")).toBe(false);
    expect(inQuiet(new Date(at(14, 13)), "12:00", "14:00")).toBe(true);
  });
});
