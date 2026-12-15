// Checks that every problem's starter loads in JavaScript or TypeScript and fails cleanly. The
// problems are split into STARTER_SHARDS slices, one per `starters-N.test.ts` file, because vitest
// runs test files in parallel: every core takes slices as it frees up, instead of one core running
// all 1,600+ pytest runs in a row.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { loadPyodide, type PyodideAPI } from "pyodide";
import { beforeAll, expect, it } from "vitest";
import { starterFor, type Lang } from "../langs";
import { ROOT } from "../test-util";
import type { ProblemFiles } from "../types";
import { bootPython, runTests } from "./engine";
import { loadForeign } from "./foreign";

export const STARTER_SHARDS = 8;

/** Each problem is checked in one of these, taking turns, so every language sees every kind of signature. */
export const STARTER_LANGS: Exclude<Lang, "python">[] = ["javascript", "typescript"];

const PROBLEMS = join(ROOT, "public/data/problems");

/** Every problem id with the language it is checked in, sorted so the slices never depend on the file system's order. */
export function starterChecks(): { id: string; lang: Exclude<Lang, "python"> }[] {
  return readdirSync(PROBLEMS)
    .map((f) => f.replace(/\.json$/, ""))
    .sort()
    .map((id, i) => ({ id, lang: STARTER_LANGS[i % STARTER_LANGS.length]! }));
}

/** The checks in one slice; consecutive problems go to different slices so each gets every language. */
export function starterShard(shard: number): { id: string; lang: Exclude<Lang, "python"> }[] {
  return starterChecks().filter((_, i) => Math.floor(i / STARTER_LANGS.length) % STARTER_SHARDS === shard - 1);
}

export function checkStarters(shard: number): void {
  let py: PyodideAPI;

  beforeAll(async () => {
    const libDir = join(ROOT, "public/data/lib");
    const lib = Object.fromEntries(readdirSync(libDir).map((f) => [f, readFileSync(join(libDir, f), "utf8")]));
    py = await loadPyodide({ packageCacheDir: join(ROOT, "node_modules/.cache/pyodide") });
    await bootPython(py, lib);
  }, 180_000);

  it(`loads every starter in slice ${shard} of ${STARTER_SHARDS} and fails cleanly`, async () => {
    const broken: string[] = [];
    const checks = starterShard(shard);
    expect(checks.length).toBeGreaterThan(0);
    for (const { id, lang } of checks) {
      const p = JSON.parse(readFileSync(join(PROBLEMS, `${id}.json`), "utf8")) as ProblemFiles;
      const starter = starterFor(lang, p.starter);
      if (starter === p.starter) continue;
      const r = runTests(py, p.test, starter, undefined, await loadForeign(lang, starter, p.starter));
      if (r.error || !r.total || !r.notStarted) broken.push(`${id} (${lang}): ${r.error ?? r.output.split("\n").find((l) => /Error/.test(l)) ?? "no tests"}`);
    }
    expect(broken).toEqual([]);
  }, 600_000);
}
