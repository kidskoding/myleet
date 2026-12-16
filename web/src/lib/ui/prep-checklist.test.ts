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

  it("puts what your results show under a topic that isn't ready", () => {
    expect(text(pc)).toContain("2 of your tries there failed on edge cases");
    expect(String(prepChecklist(pc, [], true))).not.toContain("pg-why");
  });
});
