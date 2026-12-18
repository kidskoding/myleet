import type { Replies, Request, Response } from "./protocol";
import { LANGS } from "../langs";
import { speedSpec, speedVerdict, type SpeedVerdict } from "./speed";
import type { BuildProgress, Completion, LoadProgress, Position, RunInput, RunResult, Signature, Trace, TraceInput } from "./types";

export * from "./types";
export { speedSpec, speedVerdict, type SpeedRaw, type SpeedVerdict } from "./speed";
export { format, lint, type Diagnostic } from "./ruff";

export const PYODIDE_VERSION = "314.0.7";
export const PYODIDE_URL = `https://cdn.jsdelivr.net/pyodide/v${PYODIDE_VERSION}/full/`;
/** The CLI's default (`src/config.rs`). */
export const DEFAULT_TIMEOUT_MS = 10_000;
/**
 * Another language's run gets twice as long: every call crosses from the Python tests into the
 * learner's code, and that crossing isn't theirs to pay for. Its large tests have their own
 * budget (`LANGS`), so this limit only stops code that never returns.
 */
const FOREIGN_TIMEOUT_FACTOR = 2;
/** `speed.py` stops itself after about 3 seconds; this only catches code that never returns. */
const SPEED_TIMEOUT_MS = 8_000;

export interface RunHooks {
  /** A compiled language's build, which happens before the time limit starts. */
  onBuild?: (p: BuildProgress) => void;
  /** The build is done and the tests are starting. */
  onBuilt?: () => void;
}

export interface RunnerOptions {
  timeoutMs?: number;
  /** Called through the first load (and again after a timeout restarts Python). */
  onProgress?: (p: LoadProgress) => void;
  indexURL?: string;
}

type Pending = { resolve(v: unknown): void; reject(e: Error): void };
type Body = Request extends infer R ? (R extends { id: number } ? Omit<R, "id"> : never) : never;

let libPromise: Promise<Record<string, string>> | undefined;

function loadLib(): Promise<Record<string, string>> {
  libPromise ??= fetch(`${import.meta.env.BASE_URL.replace(/\/$/, "")}/runner-lib.json`).then((r) => {
    if (!r.ok) throw new Error(`runner-lib.json: ${r.status}`);
    return r.json() as Promise<Record<string, string>>;
  });
  libPromise.catch(() => (libPromise = undefined));
  return libPromise;
}

/**
 * Pyodide + pytest in a Web Worker. A run past the timeout terminates the worker
 * (the only way to stop a busy Python loop without SharedArrayBuffer) and starts a fresh one.
 */
export class TestRunner {
  private worker: Worker | undefined;
  private ready: Promise<void> | undefined;
  private pending = new Map<number, Pending>();
  /** The test each run is in, so a timeout can name it. */
  private running = new Map<number, string>();
  private building = new Map<number, (p: BuildProgress) => void>();
  private nextId = 0;
  private bootStart = 0;
  private readonly timeoutMs: number;
  private readonly indexURL: string;

  constructor(private readonly opts: RunnerOptions = {}) {
    this.timeoutMs = opts.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    this.indexURL = opts.indexURL ?? PYODIDE_URL;
  }

  /** Starts loading Python now; every call awaits this anyway. */
  load(): Promise<void> {
    this.ready ??= (async () => {
      const lib = await loadLib();
      this.bootStart = performance.now();
      await this.send({ type: "init", indexURL: this.indexURL, lib });
    })();
    this.ready.catch(() => this.restart());
    return this.ready;
  }

  async run(input: RunInput, hooks: RunHooks = {}): Promise<RunResult> {
    await this.load();
    if (input.foreign && LANGS[input.foreign.lang].compiled) {
      const id = this.nextId++;
      this.building.set(id, hooks.onBuild ?? (() => {}));
      try {
        await this.send({ type: "build", input }, id);
      } finally {
        this.building.delete(id);
      }
      hooks.onBuilt?.();
    }
    const start = performance.now();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const limit = input.foreign ? this.timeoutMs * FOREIGN_TIMEOUT_FACTOR : this.timeoutMs;
    const timedOut = new Promise<"timeout">((res) => (timer = setTimeout(() => res("timeout"), limit)));
    const id = this.nextId++;
    let result: RunResult | "timeout";
    let stoppedIn: string | null;
    try {
      result = await Promise.race([this.send({ type: "run", input }, id), timedOut]);
    } finally {
      clearTimeout(timer);
      stoppedIn = this.running.get(id) ?? null;
      this.running.delete(id);
    }
    if (result === "timeout") {
      this.restart();
      void this.load();
      return {
        tests: [],
        passed: 0,
        total: 0,
        notStarted: false,
        timedOut: true,
        stoppedIn,
        error: null,
        output: "",
        durationMs: performance.now() - start,
      };
    }
    return { ...result, durationMs: performance.now() - start };
  }

  /**
   * Times passing code on growing inputs. Null when the problem has no speed check, when another
   * language's bridge would hide the growth (it copies the input on every call), or when the check
   * failed. A check that runs out of time restarts Python like a timed-out run and counts as slow.
   */
  async speed(input: RunInput): Promise<SpeedVerdict | null> {
    await this.load();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timedOut = new Promise<"timeout">((res) => (timer = setTimeout(() => res("timeout"), SPEED_TIMEOUT_MS)));
    let raw;
    try {
      raw = await Promise.race([this.send({ type: "speed", input }), timedOut]);
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
    if (raw === "timeout") {
      this.restart();
      void this.load();
      // The check stops itself long before this unless one call takes seconds, so that is slow.
      const spec = speedSpec(input.test);
      return spec && (!input.foreign || spec.growth >= 1) ? { slow: true, expected: spec.expected, measured: null, slope: null } : null;
    }
    if (!raw || raw.error || !raw.spec) return null;
    if (input.foreign && !(raw.spec.growth >= 1)) return null;
    return speedVerdict(raw);
  }

  /**
   * Records a run line by line for the step-through viewer. Null when it runs out of time,
   * which restarts Python like a timed-out test run.
   */
  async trace(input: TraceInput): Promise<Trace | null> {
    await this.load();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timedOut = new Promise<"timeout">((res) => (timer = setTimeout(() => res("timeout"), this.timeoutMs)));
    let result: Trace | "timeout";
    try {
      result = await Promise.race([this.send({ type: "trace", input }), timedOut]);
    } finally {
      clearTimeout(timer);
    }
    if (result === "timeout") {
      this.restart();
      void this.load();
      return null;
    }
    return result;
  }

  async complete(pos: Position): Promise<Completion[]> {
    await this.load();
    return this.send({ type: "complete", pos });
  }

  async hover(pos: Position): Promise<string> {
    await this.load();
    return this.send({ type: "hover", pos });
  }

  async signatures(pos: Position): Promise<Signature[]> {
    await this.load();
    return this.send({ type: "signatures", pos });
  }

  dispose(): void {
    this.restart();
  }

  private restart(): void {
    this.worker?.terminate();
    this.worker = undefined;
    this.ready = undefined;
    for (const p of this.pending.values()) p.reject(new Error("runner restarted"));
    this.pending.clear();
  }

  private spawn(): Worker {
    const w = new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
    w.onmessage = (e: MessageEvent<Response>) => {
      const m = e.data;
      if ("progress" in m) {
        this.opts.onProgress?.({ stage: m.progress, elapsedMs: performance.now() - this.bootStart });
        return;
      }
      if ("building" in m) {
        this.building.get(m.id)?.(m.building);
        return;
      }
      if ("running" in m) {
        this.running.set(m.id, m.running);
        return;
      }
      const p = this.pending.get(m.id);
      this.pending.delete(m.id);
      if (m.ok) p?.resolve(m.value);
      else p?.reject(new Error(m.error));
    };
    w.onerror = (e) => {
      for (const p of this.pending.values()) p.reject(new Error(e.message || "runner worker crashed"));
      this.pending.clear();
    };
    return w;
  }

  private send<K extends Request["type"]>(body: Extract<Body, { type: K }>, id = this.nextId++): Promise<Replies[K]> {
    this.worker ??= this.spawn();
    const worker = this.worker;
    return new Promise<Replies[K]>((resolve, reject) => {
      this.pending.set(id, { resolve: resolve as (v: unknown) => void, reject });
      worker.postMessage({ ...body, id } as Request);
    });
  }
}

let shared: TestRunner | undefined;

/** One runner per page, so Python loads once. */
export function getRunner(opts?: RunnerOptions): TestRunner {
  shared ??= new TestRunner(opts);
  return shared;
}
