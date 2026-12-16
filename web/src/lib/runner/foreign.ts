// Loads a solution in another language for the Python tests to call (engine.ts `Foreign`).
// Runs in the runner worker, and in Node for the tests.

import { LANGS, starterFor, type Lang } from "../langs";
import { parseSpec } from "../langs/spec";
import type { Foreign } from "./engine";
import type { BuildProgress } from "./types";
import { loadJs, stripTypes } from "./targets/js";

export async function loadForeign(lang: Exclude<Lang, "python">, code: string, pyStarter: string, indent = 4, onBuild?: (p: BuildProgress) => void): Promise<Foreign> {
  const spec = parseSpec(pyStarter);
  const base = { pyStarter, spec: JSON.stringify(spec), starter: starterFor(lang, pyStarter, indent), code, budgetMs: scaled(LANGS[lang].budgetMs) };
  if (lang === "cpp") {
    const { compileCpp, loadCpp } = await import("./targets/cpp");
    const c = await compileCpp(code, spec, onBuild);
    return c.error === null ? { ...base, target: loadCpp(c.module), error: null } : { ...base, target: null, error: c.error };
  }
  if (lang === "java") {
    const { compileJava, loadJava } = await import("./targets/java");
    const c = await compileJava(code, spec, onBuild);
    return c.error === null ? { ...base, target: loadJava(c), error: null } : { ...base, target: null, error: c.error };
  }
  let js = code;
  if (lang === "typescript") {
    const stripped = await stripTypes(code);
    if (stripped.error) return { ...base, target: null, error: stripped.error };
    js = stripped.code;
  }
  const { target, error } = loadJs(js, spec);
  return { ...base, target, error };
}

// The budgets were set where the probe takes REFERENCE_PROBE_MS, so a slower device gets
// proportionally more time and a good answer never reads as too slow on an old phone.
const REFERENCE_PROBE_MS = 16;
let probeMs: number | undefined;

function probe(): number {
  const t0 = performance.now();
  const m = new Map<number, number>();
  let x = 0;
  for (let i = 0; i < 75_000; i++) {
    m.set((i * 7919) % 1_000_003, i);
    x += m.get((i * 31) % 1_000_003) ?? 0;
  }
  for (let i = 0; i < 750_000; i++) x = (x + i * i) % 1_000_007;
  return x < 0 ? 0 : performance.now() - t0;
}

function scaled(budget: number | null): number | null {
  if (budget === null) return null;
  probeMs ??= Math.min(...[0, 1, 2].map(probe));
  return budget * Math.min(8, Math.max(1, probeMs / REFERENCE_PROBE_MS));
}
