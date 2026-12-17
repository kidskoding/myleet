// Runs the speed check outside the browser, to tune a problem's `speed_case` and `SPEED`:
//   bun scripts/speed-check.ts <problem-dir> [solution.py ...]
// With no solution files it times the problem's own solution.py. Each file prints its timings,
// the fitted power and the verdict the app would show. Pyodide comes from node_modules.
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { loadPyodide } from "pyodide";
import { speedVerdict, type SpeedRaw } from "../src/lib/runner/speed";

const [dirArg, ...files] = process.argv.slice(2);
if (!dirArg) {
  console.error("usage: bun scripts/speed-check.ts <problem-dir> [solution.py ...]");
  process.exit(2);
}
const dir = resolve(dirArg);
const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "../..");
const lib = join(root, "curriculum/_lib");
const py = await loadPyodide();
py.FS.mkdirTree("/lib");
py.FS.mkdirTree("/run");
for (const f of readdirSync(lib)) if (f.endsWith(".py")) py.FS.writeFile(`/lib/${f}`, readFileSync(join(lib, f), "utf8"));
py.FS.writeFile("/lib/_myleet_speed.py", readFileSync(join(here, "../src/lib/runner/speed.py"), "utf8"));
py.runPython(`import sys; sys.path[:0] = ["/run", "/lib"]`);

const sols = files.length ? files : [join(dir, "solution.py")];
const test = readFileSync(join(dir, "test_problem.py"), "utf8");
for (const f of sols) {
  if (!existsSync(f)) {
    console.log(`${f}: missing`);
    continue;
  }
  py.FS.writeFile("/run/solution.py", readFileSync(f, "utf8"));
  py.FS.writeFile("/run/test_problem.py", test);
  const began = performance.now();
  const out = py.runPython(`
import importlib, json, sys
for m in ("solution", "test_problem"):
    sys.modules.pop(m, None)
importlib.invalidate_caches()
import _myleet_speed
json.dumps(_myleet_speed.check(importlib.import_module("test_problem")))
`) as string;
  const raw = JSON.parse(out) as SpeedRaw | null;
  if (!raw) {
    console.log(`${f}: no SPEED / speed_case`);
    continue;
  }
  const v = speedVerdict(raw);
  const pts = raw.points.map(([n, t]) => `${n}:${(t * 1000).toFixed(2)}`).join(" ");
  console.log(`${v.slow ? "SLOW" : "ok  "} slope=${v.slope?.toFixed(2) ?? "-"} measured=${v.measured ?? "-"} expected=${v.expected} ${raw.error ? `error=${raw.error} ` : ""}${f}`);
  console.log(`     ${pts}  (${Math.round(performance.now() - began)} ms)`);
}
