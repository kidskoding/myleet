// The learner's JavaScript (or TypeScript, once its types are stripped), loaded in the runner
// worker and called by the Python tests through `bridge.py`. Arguments arrive as JSON with a
// flat node table; the answer and the arguments (which the code may have changed) go back
// the same way, with each node the tests sent keeping its index.

import { camel, type NodeClass, type Spec } from "../../langs/spec";
import type { Target } from "./target";

const JS_DEFAULTS: Record<string, string> = { None: "null", True: "true", False: "false" };

/** A node class as JavaScript, shared by the runner and the starter's comment. */
export function jsNodeClass(n: NodeClass, indent = ""): string {
  const params = n.fields.map((f) => f.name).join(", ");
  const body = n.fields.map((f) => `${indent}    this.${f.name} = ${f.name} === undefined ? ${jsDefault(f)} : ${f.name};`);
  return [`${indent}class ${n.name} {`, `${indent}  constructor(${params}) {`, ...body, `${indent}  }`, `${indent}}`].join("\n");
}

function jsDefault(f: NodeClass["fields"][number]): string {
  const ty = f.ty.k === "opt" ? f.ty.of : f.ty;
  if (ty.k === "list") return "[]";
  if (f.def !== null) return JS_DEFAULTS[f.def] ?? f.def;
  return ty.k === "int" || ty.k === "float" ? "0" : ty.k === "bool" ? "false" : "null";
}

interface Payload {
  n: { t: string; f: Record<string, unknown> }[];
  v: unknown[];
}

type Ref = { "@": number };
const isRef = (x: unknown): x is Ref => typeof x === "object" && x !== null && "@" in x;

/** Lines the wrapper adds before the learner's first line (two for `new Function`, then ours). */
function prelude(spec: Spec): { src: string; lines: number } {
  const src = spec.nodes.map((n) => jsNodeClass(n)).join("\n");
  return { src, lines: src ? src.split("\n").length : 0 };
}

export interface JsLoad {
  target: Target | null;
  /** A syntax error, as the learner should read it. */
  error: string | null;
}

/** `(line N)` for the first frame inside the learner's code. */
function where(e: unknown, offset: number): string {
  const stack = e instanceof Error ? (e.stack ?? "") : "";
  const m = /<anonymous>:(\d+):\d+/.exec(stack) ?? /eval at .*?:(\d+):\d+\)/.exec(stack);
  if (!m) return "";
  const line = Number(m[1]) - offset;
  return line > 0 ? ` (line ${line})` : "";
}

type Kind = "call" | "new" | "method";

export function loadJs(code: string, spec: Spec): JsLoad {
  const { src, lines } = prelude(spec);
  const names = [...spec.functions.map((f) => camel(f.name)), ...spec.designs.map((d) => d.name)];
  const nodeNames = spec.nodes.map((n) => n.name);
  const body = [
    ...(src ? [src] : []),
    `const __nodes = { ${nodeNames.join(", ")} };`,
    "{",
    code,
    `;return { __nodes, ${names.map((n) => `${n}: typeof ${n} === "undefined" ? undefined : ${n}`).join(", ")} };`,
    "}",
  ].join("\n");
  // new Function puts two lines before the body; then the prelude, the node map and "{".
  const offset = 2 + lines + 2;
  const out: string[] = [];
  const show = (...a: unknown[]) => out.push(a.map((x) => (typeof x === "string" ? x : safeString(x))).join(" ") + "\n");
  const sandboxConsole = { log: show, info: show, warn: show, error: show, debug: show };
  let exports: Record<string, unknown>;
  try {
    // eslint-disable-next-line @typescript-eslint/no-implied-eval
    exports = new Function("console", body)(sandboxConsole) as Record<string, unknown>;
  } catch (e) {
    const err = e instanceof Error ? e : new Error(String(e));
    return { target: null, error: `${err.name}: ${err.message}${where(e, offset)}` };
  }
  const classes = exports.__nodes as Record<string, (new () => object) | undefined>;
  const handles: unknown[] = [];

  function decode(p: Payload): unknown[] {
    const made = p.n.map((e) => {
      const C = classes[e.t];
      return (C ? Object.create(C.prototype) : {}) as Record<string, unknown>;
    });
    const origin = new WeakMap<object, number>();
    made.forEach((o, i) => origin.set(o, i));
    const val = (x: unknown): unknown => (Array.isArray(x) ? (x.every((e) => typeof e !== "object" || e === null) ? x : x.map(val)) : isRef(x) ? made[x["@"]] : x);
    p.n.forEach((e, i) => {
      for (const [k, v] of Object.entries(e.f)) made[i]![k] = val(v);
    });
    originOf = origin;
    return p.v.map(val);
  }

  let originOf = new WeakMap<object, number>();

  function encode(values: Record<string, unknown>): string {
    const table: { t: string | null; o?: number; f: Record<string, unknown> }[] = [];
    const ids = new Map<object, number>();
    const queue: object[] = [];
    const val = (x: unknown): unknown => {
      if (x === undefined || x === null) return null;
      switch (typeof x) {
        case "number":
          return Number.isFinite(x) ? x : null;
        case "string":
        case "boolean":
          return x;
        case "bigint":
          return { big: x.toString() };
        case "function":
        case "symbol":
          return null;
      }
      if (Array.isArray(x)) return x.every((e) => typeof e === "number" || typeof e === "string" || typeof e === "boolean") ? x : x.map(val);
      if (ArrayBuffer.isView(x)) return Array.from(x as unknown as ArrayLike<number>, (n) => val(n));
      if (x instanceof Set) return [...x].map(val);
      const o = x as object;
      let k = ids.get(o);
      if (k === undefined) {
        k = queue.length;
        ids.set(o, k);
        queue.push(o);
      }
      return { "@": k };
    };
    const v = Object.fromEntries(Object.entries(values).map(([k, x]) => [k, val(x)]));
    for (let i = 0; i < queue.length; i++) {
      const o = queue[i]!;
      const f: Record<string, unknown> = {};
      for (const [k, x] of Object.entries(o)) f[k] = val(x);
      const name = o.constructor && o.constructor !== Object ? o.constructor.name : null;
      const at = originOf.get(o);
      table.push(at === undefined ? { t: name, f } : { t: name, o: at, f });
    }
    return JSON.stringify({ n: table, v });
  }

  let used = 0;
  let budget: number | null = null;
  const MARK = Object.freeze({});
  const reply = (r: Record<string, unknown>) => JSON.stringify({ ...r, out: out.join("") });

  // Runs one call. The reply carries everything but the answer, which it returns beside it.
  function run(kind: Kind, name: string, handle: number, args: unknown[]): { reply: Record<string, unknown> | null; value: unknown } {
    out.length = 0;
    let fn: unknown;
    let self: unknown;
    if (kind === "method") {
      self = handles[handle];
      fn = (self as Record<string, unknown>)[camel(name)];
    } else fn = exports[kind === "new" ? name : camel(name)];
    if (typeof fn !== "function") {
      const shown = kind === "new" ? name : camel(name);
      return { reply: { error: { name: "NameError", message: `${shown} is not defined. Keep the name from the starter code` } }, value: null };
    }
    let value: unknown;
    const t0 = performance.now();
    try {
      value = kind === "new" ? new (fn as new (...a: unknown[]) => unknown)(...args) : (fn as (...a: unknown[]) => unknown).apply(self, args);
    } catch (e) {
      const err = e instanceof Error ? e : null;
      return { reply: { error: { name: err?.name ?? "Error", message: `${err ? err.message : safeString(e)}${where(e, offset)}` } }, value: null };
    }
    used += performance.now() - t0;
    if (kind === "new") {
      handles.push(value);
      value = handles.length - 1;
    }
    if (budget !== null && used > budget) return { reply: { slow: Math.round(used), budget: Math.round(budget) }, value };
    return { reply: out.length ? {} : null, value };
  }

  const target: Target = {
    last: "",
    startTest(name, budgetMs) {
      used = 0;
      budget = name.startsWith("test_large_") ? (budgetMs ?? null) : null;
    },
    fast(kind, name, handle, ...args) {
      // Python's None arrives as undefined; JavaScript answers compare against null.
      for (let i = 0; i < args.length; i++) if (args[i] === undefined) args[i] = null;
      const { reply: r, value } = run(kind, name, handle, args);
      const prim = value === null || value === undefined || typeof value !== "object";
      if (!r && prim && typeof value !== "bigint" && typeof value !== "function") return value ?? undefined;
      if (r && (r.error || r.slow)) {
        target.last = reply(r);
        return MARK;
      }
      target.last = `{"out":${JSON.stringify(out.join(""))},${encode(kind === "new" ? { h: value } : { r: value }).slice(1)}`;
      return MARK;
    },
    invoke(kind, name, handle, payload) {
      const args = decode(JSON.parse(payload) as Payload);
      const { reply: r, value } = run(kind, name, handle, args);
      if (r && (r.error || r.slow)) return reply(r);
      const back: Record<string, unknown> = args.some((a) => typeof a === "object" && a !== null) ? { a: args } : {};
      if (kind === "new") back.h = value;
      else back.r = value;
      return `{"out":${JSON.stringify(out.join(""))},${encode(back).slice(1)}`;
    },
  };
  return { target, error: null };
}

function safeString(x: unknown): string {
  try {
    return typeof x === "object" ? JSON.stringify(x) : String(x);
  } catch {
    return String(x);
  }
}

/** Strips TypeScript's types, keeping line numbers. */
export async function stripTypes(code: string): Promise<{ code: string; error: string | null }> {
  const { transform } = await import("sucrase");
  try {
    return { code: transform(code, { transforms: ["typescript"], disableESTransforms: true }).code, error: null };
  } catch (e) {
    return { code: "", error: `SyntaxError: ${e instanceof Error ? e.message : String(e)}` };
  }
}
