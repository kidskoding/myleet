import { describe, expect, it } from "vitest";
import { firstDate, targetOf, targetPatch } from "./target";

const TODAY = "2026-12-15";
const none = { companies: [] as string[], interviews: [] as { date: string; company: string | null; time?: string }[] };

describe("targetOf", () => {
  it("is empty with no goals", () => {
    expect(targetOf(none, TODAY)).toEqual({ company: null, date: null });
  });
  it("is the next interview after today", () => {
    const p = { companies: ["meta"], interviews: [{ date: "2026-12-01", company: "uber" }, { date: "2027-01-20", company: "google" }, { date: "2027-03-01", company: "stripe" }] };
    expect(targetOf(p, TODAY)).toEqual({ company: "google", date: "2027-01-20" });
  });
  it("falls back to the first dream company when no interview is ahead", () => {
    expect(targetOf({ companies: ["meta", "stripe"], interviews: [{ date: "2026-12-01", company: "uber" }] }, TODAY)).toEqual({ company: "meta", date: null });
  });
});

describe("targetPatch", () => {
  it("saves an undated company as the first dream company", () => {
    expect(targetPatch(none, { company: "google", date: null }, TODAY)).toEqual({ companies: ["google"], interviews: [] });
  });
  it("replaces the old undated target instead of stacking companies", () => {
    expect(targetPatch({ companies: ["meta", "stripe"], interviews: [] }, { company: "google", date: null }, TODAY)).toEqual({ companies: ["google", "stripe"], interviews: [] });
  });
  it("turns the dream company into an interview once it has a date", () => {
    expect(targetPatch({ companies: ["google", "stripe"], interviews: [] }, { company: "google", date: "2027-01-20" }, TODAY)).toEqual({
      companies: ["stripe"],
      interviews: [{ date: "2027-01-20", company: "google" }],
    });
  });
  it("moves the next interview and keeps its start time and every other interview", () => {
    const p = { companies: ["meta"], interviews: [{ date: "2026-12-01", company: "uber" }, { date: "2027-01-20", company: "google", time: "10:00" }] };
    expect(targetPatch(p, { company: "google", date: "2027-02-02" }, TODAY)).toEqual({
      companies: ["meta"],
      interviews: [{ date: "2026-12-01", company: "uber" }, { date: "2027-02-02", company: "google", time: "10:00" }],
    });
  });
  it("keeps the company as a dream company when the date is cleared", () => {
    const p = { companies: ["meta"], interviews: [{ date: "2027-01-20", company: "google" }] };
    expect(targetPatch(p, { company: "google", date: null }, TODAY)).toEqual({ companies: ["google", "meta"], interviews: [] });
  });
  it("ignores a date that isn't after today", () => {
    expect(targetPatch(none, { company: "google", date: TODAY }, TODAY)).toEqual({ companies: ["google"], interviews: [] });
  });
  it("round-trips through targetOf", () => {
    const t = { company: "stripe", date: "2027-02-10" };
    expect(targetOf(targetPatch({ companies: ["meta"], interviews: [] }, t, TODAY), TODAY)).toEqual(t);
  });
});

describe("firstDate", () => {
  it("is tomorrow", () => expect(firstDate(TODAY)).toBe("2026-12-16"));
});
