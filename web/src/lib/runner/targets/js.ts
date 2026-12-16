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

/** What bridge.py sends beside a payload when the kept lists change. */
interface Keep {
  /** JSON of each list to keep under its key, which payloads then name as `{"#": key}`, or
   * of each tree or linked list (`{"n": table}`), whose nodes payloads name as `{"#": key, "i": index}`. */
  c?: Record<string, string>;
  /** Keys to forget once the arguments are read. */
  x?: number[];
}

type Ref = { "@": number };
const isRef = (x: unknown): x is Ref => typeof x === "object" && x !== null && "@" in x;
type KeptRefJson = { "#": number; i?: number };
const keptRef = (x: unknown): KeptRefJson | undefined => (typeof x === "object" && x !== null && !Array.isArray(x) && "#" in x ? (x as KeptRefJson) : undefined);

// A kept list holds only primitives and lists. Its shape (null for a list of primitives, else
// one shape per item, undefined for a primitive) lets the copy and the comparison below run
// as tight loops, since they run on every call.
type Shape = (Shape | undefined)[] | null;
interface Kept {
  list: unknown[];
  shape: Shape;
}

class KeptRef {
  constructor(readonly kept: Kept) {}
}

function shapeOf(a: unknown[]): Shape {
  let inner: (Shape | undefined)[] | null = null;
  for (let i = 0; i < a.length; i++) {
    const e = a[i];
    if (Array.isArray(e)) (inner ??= new Array<Shape | undefined>(a.length))[i] = shapeOf(e);
  }
  return inner;
}

function copyKept(a: unknown[], shape: Shape): unknown[] {
  if (shape === null) return a.slice();
  const out = a.slice();
  for (let i = 0; i < out.length; i++) {
    const s = shape[i];
    if (s !== undefined) out[i] = copyKept(a[i] as unknown[], s);
  }
  return out;
}

function sameKept(x: unknown, a: unknown[], shape: Shape): boolean {
  if (!Array.isArray(x) || x.length !== a.length) return false;
  if (shape === null) {
    for (let i = 0; i < a.length; i++) if (x[i] !== a[i]) return false;
    return true;
  }
  for (let i = 0; i < a.length; i++) {
    const s = shape[i];
    if (s === undefined ? x[i] !== a[i] : !sameKept(x[i], a[i] as unknown[], s)) return false;
  }
  return true;
}

type Node = Record<string, unknown>;

/** Copies a kept tree's fields out, and tells whether they still match. */
interface GraphCheck {
  take(nodes: Node[]): unknown[];
  same(nodes: Node[], snap: unknown[]): boolean;
}

/** A tree or linked list the tests keep passing. The learner gets these very nodes, so each
 * call checks their fields against `snap` to see whether the code changed them. */
interface Graph {
  key: number;
  json: string;
  nodes: Node[];
  check: GraphCheck;
  snap: unknown[];
  alive: boolean;
  /** The call after which the fields last matched `snap`. */
  checked: number;
}

const checks = new Map<string, GraphCheck>();

/** A check for nodes that all have `fields`, as code that reads each field by name, since it
 * runs over every node on every call. */
function fieldCheck(fields: string[]): GraphCheck {
  const id = JSON.stringify(fields);
  let c = checks.get(id);
  if (!c) {
    const k = fields.length;
    const reads = fields.map((f) => `n[${JSON.stringify(f)}]`);
    const loop = `for (let i = 0, j = 0; i < nodes.length; i++, j += ${k}) { const n = nodes[i];`;
    const take = new Function("nodes", `const s = new Array(nodes.length * ${k}); ${loop} ${reads.map((r, x) => `s[j + ${x}] = ${r};`).join(" ")} } return s;`);
    const same = new Function("nodes", "s", `${loop} if (${reads.map((r, x) => `${r} !== s[j + ${x}]`).join(" || ") || "false"}) return false; } return true;`);
    c = { take: take as GraphCheck["take"], same: same as GraphCheck["same"] };
    checks.set(id, c);
  }
  return c;
}

/** A check for nodes whose fields differ from node to node. */
function mixedCheck(fields: string[][]): GraphCheck {
  return {
    take: (nodes) => nodes.flatMap((n, i) => fields[i]!.map((f) => n[f])),
    same(nodes, snap) {
      let j = 0;
      for (let i = 0; i < nodes.length; i++) for (const f of fields[i]!) if (nodes[i]![f] !== snap[j++]) return false;
      return true;
    },
  };
}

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
  const kept = new Map<number, Kept>();
  // The kept list behind each argument of the current call; the learner gets a copy.
  let keptArgs: (Kept | undefined)[] = [];
  const graphs = new Map<number, Graph>();
  // Calls run so far, to tell whether code ran since a kept tree was checked.
  let calls = 0;
  const keptNode = new WeakMap<object, { g: Graph; i: number }>();
  // The kept trees the current call was handed, and the one behind each argument.
  let callGraphs = new Set<Graph>();
  let graphArgs: (Graph | undefined)[] = [];

  function makeNodes(table: Payload["n"]): Node[] {
    return table.map((e) => {
      const C = classes[e.t];
      return (C ? Object.create(C.prototype) : {}) as Node;
    });
  }

  function buildGraph(key: number, json: string, table: Payload["n"]): Graph {
    const nodes = makeNodes(table);
    const fields = table.map((e) => Object.keys(e.f));
    table.forEach((e, i) => {
      for (const [k, v] of Object.entries(e.f)) nodes[i]![k] = isRef(v) ? nodes[v["@"]] : v;
    });
    const first = fields[0] ?? [];
    const uniform = table.every((e, i) => e.t === table[0]!.t && fields[i]!.length === first.length && fields[i]!.every((f, j) => f === first[j]));
    const check = uniform ? fieldCheck(first) : mixedCheck(fields);
    const g: Graph = { key, json, nodes, check, snap: check.take(nodes), alive: true, checked: calls };
    nodes.forEach((n, i) => keptNode.set(n, { g, i }));
    return g;
  }

  /** The kept node a payload names. If other calls ran since its tree was last checked, code
   * from one of them may have held on to the tree and changed it, so it is checked again. */
  function graphNode(r: KeptRefJson): Node {
    let g = graphs.get(r["#"]);
    if (!g) throw new Error("the runner lost a tree it was keeping");
    if (!callGraphs.has(g)) {
      if (g.checked !== calls && !g.check.same(g.nodes, g.snap)) {
        g = buildGraph(g.key, g.json, (JSON.parse(g.json) as Pick<Payload, "n">).n);
        graphs.set(g.key, g);
      }
      callGraphs.add(g);
    }
    return g.nodes[r.i ?? 0]!;
  }

  function decode(p: Payload, keep: Keep): unknown[] {
    for (const [k, json] of Object.entries(keep.c ?? {})) {
      const parsed = JSON.parse(json) as unknown[] | Pick<Payload, "n">;
      if (Array.isArray(parsed)) kept.set(Number(k), { list: parsed, shape: shapeOf(parsed) });
      else graphs.set(Number(k), buildGraph(Number(k), json, parsed.n));
    }
    callGraphs = new Set();
    keptArgs = p.v.map((x) => {
      const r = keptRef(x);
      return r === undefined || r.i !== undefined ? undefined : kept.get(r["#"]);
    });
    const made = makeNodes(p.n);
    const origin = new WeakMap<object, number>();
    made.forEach((o, i) => origin.set(o, i));
    const val = (x: unknown): unknown => {
      if (Array.isArray(x)) return x.every((e) => typeof e !== "object" || e === null) ? x : x.map(val);
      if (isRef(x)) return made[x["@"]];
      const r = keptRef(x);
      return r ? graphNode(r) : x;
    };
    p.n.forEach((e, i) => {
      for (const [k, v] of Object.entries(e.f)) made[i]![k] = val(v);
    });
    originOf = origin;
    const args = p.v.map((x, i) => {
      const k = keptArgs[i];
      return k ? copyKept(k.list, k.shape) : val(x);
    });
    graphArgs = args.map((x, i) => (keptRef(p.v[i])?.i === undefined ? undefined : keptNode.get(x as object)?.g));
    for (const k of keep.x ?? []) {
      kept.delete(k);
      graphs.delete(k);
    }
    return args;
  }

  /** The keys of the trees the call changed, which the tests take back and forget. */
  function changedGraphs(): number[] {
    const out: number[] = [];
    for (const g of callGraphs) {
      if (g.check.same(g.nodes, g.snap)) {
        g.checked = calls;
        continue;
      }
      g.alive = false;
      graphs.delete(g.key);
      out.push(g.key);
    }
    return out;
  }

  let originOf = new WeakMap<object, number>();

  function encode(values: Record<string, unknown>): string {
    const table: { t: string | null; o?: number; k?: [number, number]; f: Record<string, unknown> }[] = [];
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
      const kn = keptNode.get(o);
      if (kn?.g.alive && callGraphs.has(kn.g)) return { "#": kn.g.key, i: kn.i };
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
      const kn = keptNode.get(o);
      const at = originOf.get(o);
      // A node of a tree the call changed goes back to the tests' own node.
      if (kn && callGraphs.has(kn.g)) table.push({ t: name, k: [kn.g.key, kn.i], f });
      else table.push(at === undefined ? { t: name, f } : { t: name, o: at, f });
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
    calls++;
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
    keepsTrees: true,
    startTest(name, budgetMs) {
      used = 0;
      budget = name.startsWith("test_large_") ? (budgetMs ?? null) : null;
    },
    ref(key) {
      const k = kept.get(key);
      return k ? new KeptRef(k) : null;
    },
    fast(kind, name, handle, ...args) {
      // Nodes from an earlier call go back as new nodes, as nothing in this call names them.
      callGraphs = new Set();
      originOf = new WeakMap();
      let refs: (Kept | undefined)[] | null = null;
      for (let i = 0; i < args.length; i++) {
        const x = args[i];
        // Python's None arrives as undefined; JavaScript answers compare against null.
        if (x === undefined) args[i] = null;
        else if (x instanceof KeptRef) {
          (refs ??= new Array<Kept | undefined>(args.length))[i] = x.kept;
          args[i] = copyKept(x.kept.list, x.kept.shape);
        }
      }
      const { reply: r, value } = run(kind, name, handle, args);
      let changed: unknown[] | null = null;
      if (refs) {
        const a = args.map((x, i) => {
          const k = refs[i];
          return k && !sameKept(x, k.list, k.shape) ? x : null;
        });
        if (a.some((x) => x !== null)) changed = a;
      }
      const prim = value === null || value === undefined || typeof value !== "object";
      if (!r && !changed && prim && typeof value !== "bigint" && typeof value !== "function") return value ?? undefined;
      if (r && (r.error || r.slow)) {
        target.last = reply(r);
        return MARK;
      }
      const back: Record<string, unknown> = changed ? { a: changed } : {};
      if (kind === "new") back.h = value;
      else back.r = value;
      target.last = `{"out":${JSON.stringify(out.join(""))},${encode(back).slice(1)}`;
      return MARK;
    },
    invoke(kind, name, handle, payload, keep) {
      const args = decode(JSON.parse(payload) as Payload, keep ? (JSON.parse(keep) as Keep) : {});
      const { reply: r, value } = run(kind, name, handle, args);
      if (r && (r.error || r.slow)) return reply(r);
      const changed = changedGraphs();
      // An unchanged kept list or tree goes back as null, so the tests skip copying it.
      const a = args.map((x, i) => {
        const k = keptArgs[i];
        const g = graphArgs[i];
        return (k && sameKept(x, k.list, k.shape)) || g?.alive ? null : x;
      });
      const back: Record<string, unknown> = a.some((x) => typeof x === "object" && x !== null) ? { a } : {};
      if (kind === "new") back.h = value;
      else back.r = value;
      const body = encode(back).slice(1);
      for (const g of callGraphs) if (!g.alive) for (const n of g.nodes) keptNode.delete(n);
      const x = changed.length ? `"x":${JSON.stringify(changed)},` : "";
      return `{"out":${JSON.stringify(out.join(""))},${x}${body}`;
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
