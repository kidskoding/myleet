import { describe, expect, it } from "vitest";
import type { Catalog, PlaylistEntry } from "../../lib/types";
import { setRow } from "./rows";

const catalog = {
  problems: [{ id: "two-sum", title: "Two Sum", difficulty: "easy", time_target_secs: 1500, leetcode: 1 }],
} as unknown as Catalog;
const entry = { title: "Two Sum", url: "https://leetcode.com/problems/two-sum/", problem: 0 } as PlaylistEntry;
const href = (row: string) => /class="qrow" href="([^"]+)"/.exec(row)?.[1];

describe("company set rows", () => {
  it("a filtered set links with topic=1", () => {
    expect(href(setRow(catalog, entry, 1, undefined, null, 0, "google", true).value)).toBe("/p/two-sum?company=google&amp;topic=1");
  });
  it("an unfiltered set links without it", () => {
    expect(href(setRow(catalog, entry, 1, undefined, null, 0, "google").value)).toBe("/p/two-sum?company=google");
  });
});
