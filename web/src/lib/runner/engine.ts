// The Python half of the runner, independent of the Web Worker so Node tests can drive it.
import type { PyodideAPI } from "pyodide";
import BRIDGE from "./bridge.py?raw";
import SPEED from "./speed.py?raw";
import TRACE from "./trace.py?raw";
import type { SpeedRaw } from "./speed";
import type { Target } from "./targets/target";
import type { Completion, Position, RunResult, Signature, TestResult, Trace } from "./types";

export const LIB_DIR = "/lib";
const RUN_DIR = "/run";

const SETUP = String.raw`
import contextlib, importlib, io, json, os, sys
import xml.etree.ElementTree as ET

sys.dont_write_bytecode = True
if ${JSON.stringify(LIB_DIR)} not in sys.path:
    sys.path.insert(0, ${JSON.stringify(LIB_DIR)})
import _myleet_bridge

def _myleet_first_line(s):
    return s.strip().split("\n")[0]

def _myleet_cases(suite, out):
    for case in suite.findall("testcase"):
        tr = {"name": case.get("name", ""), "outcome": "passed", "message": "", "detail": ""}
        for tag, outcome in (("failure", "failed"), ("error", "error"), ("skipped", "skipped")):
            found = case.findall(tag)
            if found:
                node = found[-1]
                tr["outcome"] = outcome
                tr["message"] = _myleet_first_line(node.get("message", ""))
                if tag != "skipped":
                    tr["detail"] = (node.text or "").strip()
                break
        out.append(tr)
    for child in suite.findall("testsuite"):
        _myleet_cases(child, out)

_myleet_on_test = None

class _MyleetPlugin:
    def pytest_runtest_logstart(self, nodeid, location):
        name = nodeid.removeprefix("test_problem.py::")
        _myleet_bridge.start_test(name)
        if _myleet_on_test is not None:
            _myleet_on_test(name)

_myleet_plugin = _MyleetPlugin()

def _myleet_stage(test_src, code_src):
    d = ${JSON.stringify(RUN_DIR)}
    os.makedirs(d, exist_ok=True)
    for f in os.listdir(d):
        p = os.path.join(d, f)
        if os.path.isfile(p):
            os.remove(p)
    with open(os.path.join(d, "solution.py"), "w") as f:
        f.write(code_src)
    with open(os.path.join(d, "test_problem.py"), "w") as f:
        f.write(test_src)
    # Drop the last run's modules so edits are re-imported.
    for name, mod in list(sys.modules.items()):
        if (getattr(mod, "__file__", None) or "").startswith(d + "/"):
            del sys.modules[name]
    importlib.invalidate_caches()
    os.chdir(d)
    return d

def _myleet_run(test_src, code_src):
    import pytest
    d = _myleet_stage(test_src, code_src)
    report = os.path.join(d, "r.xml")
    out = io.StringIO()
    with contextlib.redirect_stdout(out), contextlib.redirect_stderr(out):
        try:
            pytest.main(["-q", "-p", "no:cacheprovider", "-p", "no:unraisableexception", "-p", "no:threadexception", "--disable-plugin-autoload", "--capture=sys", "--junitxml=" + report, "test_problem.py"], plugins=[_myleet_plugin])
        except BaseException as e:
            print(repr(e))
    res = {"output": out.getvalue(), "tests": None, "error": None}
    if not os.path.exists(report):
        res["error"] = "pytest did not produce results: " + res["output"].strip().split("\n")[0]
        return json.dumps(res)
    try:
        tests = []
        _myleet_cases(ET.parse(report).getroot(), tests)
        res["tests"] = tests
    except ET.ParseError as e:
        res["error"] = "read pytest results: " + str(e)
    return json.dumps(res)

def _myleet_speed_run(test_src, code_src):
    import _myleet_speed
    d = _myleet_stage(test_src, code_src)
    if d not in sys.path:
        sys.path.insert(0, d)
    out = io.StringIO()
    with contextlib.redirect_stdout(out), contextlib.redirect_stderr(out):
        try:
            res = _myleet_speed.check(importlib.import_module("test_problem"))
        except Exception as e:
            res = {"spec": None, "points": [], "error": repr(e)[:200]}
    return json.dumps(res)

def _myleet_trace_test(test_src, code_src, name):
    import _myleet_trace
    d = _myleet_stage(test_src, code_src)
    if d not in sys.path:
        sys.path.insert(0, d)

    def run():
        test = getattr(importlib.import_module("test_problem"), name, None)
        if test is None:
            raise LookupError(f"no test named {name}")
        test()

    return _myleet_trace.trace_call(os.path.join(d, "solution.py"), code_src, run)

def _myleet_script(code, line, col):
    import jedi
    return jedi.Script(code, path=${JSON.stringify(RUN_DIR + "/solution.py")}), line, col

def _myleet_complete(code, line, col):
    s, line, col = _myleet_script(code, line, col)
    out = []
    for c in s.complete(line, col)[:200]:
        sig = c.get_signatures()
        out.append({"name": c.name, "type": c.type, "complete": c.complete or "", "signature": sig[0].to_string() if sig else ""})
    return json.dumps(out)

def _myleet_hover(code, line, col):
    s, line, col = _myleet_script(code, line, col)
    names = s.help(line, col) or s.infer(line, col)
    return json.dumps("\n\n".join(n.docstring() for n in names if n.docstring()))

def _myleet_signatures(code, line, col):
    s, line, col = _myleet_script(code, line, col)
    return json.dumps([
        {"name": g.name, "params": [p.to_string() for p in g.params], "index": g.index, "doc": g.docstring(raw=True)}
        for g in s.get_signatures(line, col)
    ])
`;

/** Loads pytest, writes the shared helpers (`lib/*.py`) and defines the run functions. */
export async function bootPython(py: PyodideAPI, lib: Record<string, string>): Promise<void> {
  await py.loadPackage("pytest", { messageCallback: () => {} });
  py.FS.mkdirTree(LIB_DIR);
  py.FS.writeFile(`${LIB_DIR}/_myleet_bridge.py`, BRIDGE);
  py.FS.writeFile(`${LIB_DIR}/_myleet_speed.py`, SPEED);
  py.FS.writeFile(`${LIB_DIR}/_myleet_trace.py`, TRACE);
  for (const [name, src] of Object.entries(lib)) {
    if (!/^[\w.-]+\.py$/.test(name)) throw new Error(`bad lib file name: ${name}`);
    py.FS.writeFile(`${LIB_DIR}/${name}`, src);
  }
  await py.runPythonAsync(SETUP);
}

function call(py: PyodideAPI, fn: string, ...args: (string | number)[]): string {
  const f = py.globals.get(fn) as { (...a: (string | number)[]): string; destroy(): void };
  try {
    return f(...args);
  } finally {
    f.destroy();
  }
}

/** A solution in another language, loaded and ready for the Python tests to call. */
export interface Foreign {
  /** The learner's code, loaded; null when it didn't compile. */
  target: Target | null;
  /** The compile or syntax error, shown where Python shows a SyntaxError. */
  error: string | null;
  /** The Python starter, for the node classes and the signatures the tests call. */
  pyStarter: string;
  /** JSON of the starter's `Spec`. */
  spec: string;
  /** The language's own starter: running it untouched reads as not started. */
  starter: string;
  code: string;
  /** Milliseconds a `test_large_*` test may spend in the learner's code; null for no limit. */
  budgetMs: number | null;
}

const SHIM = "__tracebackhide__ = True\nimport _myleet_bridge\nglobals().update(_myleet_bridge.namespace())\n";

/** Runs pytest on the staged files. `timedOut` is decided by the caller, which owns the clock. */
export function runTests(py: PyodideAPI, test: string, code: string, onTest?: (name: string) => void, foreign?: Foreign): RunResult {
  const start = performance.now();
  if (onTest) py.globals.set("_myleet_on_test", onTest);
  (globalThis as { _myleetTarget?: Target | null })._myleetTarget = foreign?.target ?? null;
  const bridge = py.pyimport("_myleet_bridge") as unknown as { configure(...a: unknown[]): void; destroy(): void };
  try {
    if (foreign) bridge.configure(foreign.pyStarter, foreign.spec, foreign.budgetMs, foreign.error);
    else bridge.configure("", "null", null, null);
  } finally {
    bridge.destroy();
  }
  let out: string;
  try {
    out = call(py, "_myleet_run", test, foreign ? SHIM : code);
  } finally {
    if (onTest) py.globals.set("_myleet_on_test", null);
  }
  const raw = JSON.parse(out) as {
    output: string;
    tests: TestResult[] | null;
    error: string | null;
  };
  const tests = raw.tests ?? [];
  const passed = tests.filter((t) => t.outcome === "passed").length;
  const failing = tests.filter((t) => t.outcome !== "passed");
  const notImplemented = failing.filter(
    (t) => t.message.includes("NotImplementedError") || t.detail.includes("NotImplementedError"),
  ).length;
  const slow = foreign ? tests.find((t) => t.message.includes("MyleetTooSlow")) : undefined;
  if (slow) {
    const budget = Number(/over a (\d+) ms budget/.exec(slow.message + slow.detail)?.[1] ?? 0);
    return {
      tests: [],
      passed: 0,
      total: 0,
      notStarted: false,
      timedOut: true,
      stoppedIn: slow.name,
      error: null,
      output: "",
      durationMs: performance.now() - start,
      ...(budget ? { budgetMs: budget } : {}),
    };
  }
  const untouched = foreign ? foreign.code.trim() === foreign.starter.trim() : notImplemented === failing.length;
  return {
    tests,
    passed,
    total: tests.length,
    notStarted: failing.length > 0 && untouched,
    timedOut: false,
    stoppedIn: null,
    error: raw.error,
    output: raw.output,
    durationMs: performance.now() - start,
  };
}

/**
 * Times the learner's code on the problem's growing inputs (`speed.py`). Called only after the
 * tests pass; the caller owns the clock and restarts Python if this never returns.
 */
export function speedCheck(py: PyodideAPI, test: string, code: string, foreign?: Foreign): SpeedRaw {
  (globalThis as { _myleetTarget?: Target | null })._myleetTarget = foreign?.target ?? null;
  const bridge = py.pyimport("_myleet_bridge") as unknown as {
    configure(...a: unknown[]): void;
    start_test(name: string): void;
    destroy(): void;
  };
  try {
    if (foreign) bridge.configure(foreign.pyStarter, foreign.spec, null, foreign.error);
    else bridge.configure("", "null", null, null);
    bridge.start_test("speed_check");
  } finally {
    bridge.destroy();
  }
  return JSON.parse(call(py, "_myleet_speed_run", test, foreign ? SHIM : code)) as SpeedRaw;
}

type RawTrace = Omit<Trace, "steps"> & { steps: (Omit<Trace["steps"][number], "f"> & { f: number[] })[] };

/** trace.py interns each frame in the object table; steps name them by index. */
export function expandFrames(t: RawTrace): Trace {
  return { ...t, steps: t.steps.map((s) => ({ ...s, f: s.f.map((i) => t.objects[i] as Trace["steps"][number]["f"][number]) })) };
}

/**
 * Records `code` one line at a time (`trace.py`). The blocks in `before` run first, untraced,
 * the way a note's later examples build on its earlier ones. The caller owns the clock.
 */
export function traceBlock(py: PyodideAPI, code: string, before: string[] = []): Trace {
  const mod = py.pyimport("_myleet_trace") as unknown as { trace_block(code: string, before: string): string; destroy(): void };
  try {
    return expandFrames(JSON.parse(mod.trace_block(code, JSON.stringify(before))) as RawTrace);
  } finally {
    mod.destroy();
  }
}

/**
 * Records the learner's `solution.py` while the test `name` from `test` runs. The test is a plain
 * function, called directly rather than through pytest. Python solutions only.
 */
export function traceTest(py: PyodideAPI, test: string, code: string, name: string): Trace {
  const bridge = py.pyimport("_myleet_bridge") as unknown as { configure(...a: unknown[]): void; destroy(): void };
  try {
    bridge.configure("", "null", null, null);
  } finally {
    bridge.destroy();
  }
  return expandFrames(JSON.parse(call(py, "_myleet_trace_test", test, code, name)) as RawTrace);
}

const jediLoaded = new WeakMap<PyodideAPI, Promise<unknown>>();

async function jedi(py: PyodideAPI): Promise<void> {
  let p = jediLoaded.get(py);
  if (!p) jediLoaded.set(py, (p = py.loadPackage("jedi", { messageCallback: () => {} })));
  await p;
}

export async function complete(py: PyodideAPI, p: Position): Promise<Completion[]> {
  await jedi(py);
  return JSON.parse(call(py, "_myleet_complete", p.code, p.line, p.col)) as Completion[];
}

export async function hover(py: PyodideAPI, p: Position): Promise<string> {
  await jedi(py);
  return JSON.parse(call(py, "_myleet_hover", p.code, p.line, p.col)) as string;
}

export async function signatures(py: PyodideAPI, p: Position): Promise<Signature[]> {
  await jedi(py);
  return JSON.parse(call(py, "_myleet_signatures", p.code, p.line, p.col)) as Signature[];
}
