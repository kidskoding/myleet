/// <reference lib="webworker" />
import type { PyodideAPI } from "pyodide";
import { bootPython, complete, hover, runTests, signatures, speedCheck, traceBlock, traceTest } from "./engine";
import { loadForeign } from "./foreign";
import type { Request, Response } from "./protocol";

declare const self: DedicatedWorkerGlobalScope;

let py: Promise<PyodideAPI> | undefined;

const post = (r: Response) => self.postMessage(r);

async function boot(indexURL: string, lib: Record<string, string>): Promise<PyodideAPI> {
  post({ id: -1, progress: "pyodide" });
  const { loadPyodide } = (await import(/* @vite-ignore */ `${indexURL}pyodide.mjs`)) as typeof import("pyodide");
  const p = await loadPyodide({ indexURL });
  post({ id: -1, progress: "pytest" });
  await bootPython(p, lib);
  post({ id: -1, progress: "ready" });
  return p;
}

async function handle(m: Request): Promise<unknown> {
  if (m.type === "init") {
    py ??= boot(m.indexURL, m.lib);
    py.catch(() => (py = undefined));
    await py;
    return null;
  }
  if (!py) throw new Error("runner not initialized");
  const p = await py;
  switch (m.type) {
    case "run": {
      const { test, code, foreign } = m.input;
      const target = foreign ? await loadForeign(foreign.lang, code, foreign.pyStarter, foreign.indent) : undefined;
      return runTests(p, test, code, (name) => post({ id: m.id, running: name }), target);
    }
    case "speed": {
      const { test, code, foreign } = m.input;
      const target = foreign ? await loadForeign(foreign.lang, code, foreign.pyStarter, foreign.indent) : undefined;
      return speedCheck(p, test, code, target);
    }
    case "build": {
      const { code, foreign } = m.input;
      // The run that follows finds this build in the compiler's cache.
      if (foreign) await loadForeign(foreign.lang, code, foreign.pyStarter, foreign.indent, (p) => post({ id: m.id, building: p }));
      return null;
    }
    case "trace":
      return m.input.test ? traceTest(p, m.input.test.src, m.input.code, m.input.test.name) : traceBlock(p, m.input.code, m.input.before);
    case "complete":
      return complete(p, m.pos);
    case "hover":
      return hover(p, m.pos);
    case "signatures":
      return signatures(p, m.pos);
  }
}

self.onmessage = async (e: MessageEvent<Request>) => {
  const m = e.data;
  try {
    post({ id: m.id, ok: true, value: await handle(m) });
  } catch (err) {
    post({ id: m.id, ok: false, error: err instanceof Error ? err.message : String(err) });
  }
};
