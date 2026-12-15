import { readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { STARTER_SHARDS, starterChecks, starterShard } from "./starters";

describe("starter check slices", () => {
  it("has one test file per slice", () => {
    const files = readdirSync(import.meta.dirname).filter((f) => /^starters-\d+\.test\.ts$/.test(f)).sort();
    expect(files).toEqual(Array.from({ length: STARTER_SHARDS }, (_, i) => `starters-${i + 1}.test.ts`).sort());
  });

  it("covers every problem exactly once, in every language", () => {
    const all = starterChecks();
    const sliced = Array.from({ length: STARTER_SHARDS }, (_, i) => starterShard(i + 1)).flat();
    expect(sliced.map((c) => c.id).sort()).toEqual(all.map((c) => c.id).sort());
    for (let s = 1; s <= STARTER_SHARDS; s++) {
      expect(new Set(starterShard(s).map((c) => c.lang)).size).toBe(new Set(all.map((c) => c.lang)).size);
    }
  });
});
