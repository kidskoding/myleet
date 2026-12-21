import { describe, expect, it } from "vitest";
import { addDays, localDay } from "../streak";
import type { PrepCover, PrepTopic } from "../types";
import { prepChecklist } from "./prep-checklist";

const day = (n: number) => addDays(localDay(), n);
const topic = (title: string, over: Partial<PrepTopic> = {}): PrepTopic => ({ module: title.toLowerCase(), title, status: "new", ready_by: null, practiced_by: null, from_leetcode: false, ...over });
const text = (pc: PrepCover) => String(prepChecklist(pc, [{ slug: "meta", name: "Meta" }])).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").replace(/&#39;/g, "'");

describe("prepChecklist", () => {
  const pc: PrepCover = {
    company: "Meta",
    slug: "meta",
    date: day(40),
    left: 20,
    planned: 12,
    topics: [topic("Graphs", { ready_by: day(30) }), topic("Trees", { status: "started", practiced_by: day(25), why: "2 of your tries there failed on edge cases" }), topic("Arrays", { status: "ready" })],
    starts: day(19),
    early: false,
  };

  it("says when new work turns to an interview that's still weeks away", () => {
    expect(text(pc)).toContain("New work turns to these topics on");
    expect(text(pc)).not.toContain("earlier than usual");
  });

  it("says why prep starts early when three weeks aren't enough", () => {
    expect(text({ ...pc, early: true })).toContain("That's earlier than usual, because three weeks at your pace wouldn't get them all ready");
    expect(text({ ...pc, early: true, starts: day(-3) })).toContain("The plan started on them early");
  });

  it("doesn't call a started topic new in the dream headline", () => {
    const dream = (topics: PrepTopic[]) => String(prepChecklist({ ...pc, topics }, [], true)).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
    const fresh = topic("Heaps", { practiced_by: day(5) });
    const going = topic("Trees", { status: "started", practiced_by: day(5) });
    expect(dream([topic("Arrays", { status: "ready" }), fresh])).toContain("the plan starts practice on one more");
    expect(dream([topic("Arrays", { status: "ready" }), going])).toContain("the plan keeps practicing one more");
    expect(dream([topic("Arrays", { status: "ready" }), fresh, going])).toContain("the plan practices 2 more");
  });

  it("puts what your results show under a topic that isn't ready", () => {
    expect(text(pc)).toContain("2 of your tries there failed on edge cases");
    expect(String(prepChecklist(pc, [], true))).not.toContain("pg-why");
  });

  it("says once that practice on a started topic continues, and leaves the shown reason out of the tip", () => {
    const html = String(prepChecklist({ ...pc, topics: [topic("Trees", { status: "started", practiced_by: day(0), why: "2 of your tries there failed on edge cases" })] }, []));
    expect(html).toContain(">continues today<");
    expect(html).not.toContain("more from");
    expect(html).toMatch(/title="Practice continues today but won&#39;t be solid by [^"]*"/);
    expect(html.match(/failed on edge cases/g)).toHaveLength(2);
  });
});

describe("prepChecklist triage statuses", () => {
  const base: PrepCover = { company: "Google", slug: "google", date: day(18), left: 12, planned: 8, topics: [], starts: day(-3), early: false };
  const rows = (topics: PrepTopic[]) => text({ ...base, topics });

  it("counts a mastered topic as ready and says so on its row", () => {
    const t = rows([topic("Graphs", { status: "mastered" }), topic("Trees", { status: "depth", ready_by: day(10), practiced_by: day(1) })]);
    expect(t).toContain("1 of 2 topics ready");
    expect(t).toMatch(/Graphs Mastered/);
    expect(t).toContain("Solid by");
  });

  it("gives a warm-up topic a warm-up date, not a solid one", () => {
    const t = rows([topic("Heaps", { status: "warmup", ready_by: day(4), practiced_by: day(4) })]);
    expect(t).toContain("Warm-up by");
    expect(t).not.toContain("Solid by");
  });

  it("calls a topic ready from LeetCode history ready", () => {
    expect(rows([topic("Arrays", { status: "warmup", ready_by: day(0), from_leetcode: true })])).toContain("Ready, based on your LeetCode history");
  });

  it("still renders the statuses of plans made before topic mastery", () => {
    const t = rows([topic("Arrays", { status: "ready" }), topic("Trees", { status: "started", practiced_by: day(2) }), topic("Heaps", { status: "new" })]);
    expect(t).toContain("1 of 3 topics ready");
    expect(t).toMatch(/Arrays Ready/);
    expect(t).toContain("Practice continues");
  });
});
