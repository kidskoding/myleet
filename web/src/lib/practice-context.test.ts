import { describe, expect, it } from "vitest";
import { companyPracticeContext, companyProblemHref, topicHidden } from "./practice-context";
import type { Catalog } from "./types";

const catalog = {
  problems: [{ id: "a", title: "First" }, { id: "b", title: "Second" }, { id: "c", title: "Third" }],
  playlists: [{ id: "001_google", title: "Google", entries: [{ problem: 0 }, { problem: null }, { problem: 1 }, { problem: 1 }, { problem: 2 }] }],
} as unknown as Catalog;

describe("company practice navigation", () => {
  it("keeps the company in both directions and skips external and duplicate entries", () => {
    const context = companyPracticeContext(catalog, "b", "google");
    expect(context).toMatchObject({ position: 2, total: 3, backHref: "/companies/google", exitHref: "/companies" });
    expect(context?.previous?.href).toBe(companyProblemHref("a", "google"));
    expect(context?.next?.href).toBe(companyProblemHref("c", "google"));
  });
  it("does not wrap at the start or end", () => {
    expect(companyPracticeContext(catalog, "a", "google")?.previous).toBeNull();
    expect(companyPracticeContext(catalog, "c", "google")?.next).toBeNull();
  });
  it("rejects unknown companies and problems outside the set", () => {
    expect(companyPracticeContext(catalog, "a", "unknown")).toBeNull();
    expect(companyPracticeContext(catalog, "outside", "google")).toBeNull();
    expect(companyPracticeContext(catalog, "a", null)).toBeNull();
  });
});

describe("topic visibility", () => {
  const q = (s: string) => new URLSearchParams(s);
  it("hides the topic for a check item and for an unfiltered company set", () => {
    expect(topicHidden(q("check=1"), false)).toBe(true);
    expect(topicHidden(q("company=google"), true)).toBe(true);
  });
  it("shows it for ordinary practice and a set filtered to one technique", () => {
    expect(topicHidden(q(""), false)).toBe(false);
    expect(topicHidden(q("company=google&topic=1"), true)).toBe(false);
  });
});
