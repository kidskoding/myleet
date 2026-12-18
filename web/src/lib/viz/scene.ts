// The step-through viewer's model: one step of a trace (runner/trace.py) turned into what to
// draw. Pure, so it runs in tests. The view (components/viz) only lays out what this says.
//
// Structures are chosen from the values and from the code: a list the code indexes with
// `nums[left]` becomes an array with a `left` pointer, a list of lists indexed `grid[r][c]` a
// grid, objects with `next` a linked list, objects with `left`/`right` or `children` a tree.
// Everything is compared with the step before, so the view can mark what just changed.
import type { Trace, TraceFrame, TraceObject, TraceStep, TraceValue } from "../runner/types";

export interface Cell {
  key: string;
  text: string;
  changed: boolean;
  /** Grid cells only: the set or map that has visited this cell, and the queue waiting on it. */
  seen?: string;
  queued?: string;
}

export interface Pointer {
  name: string;
  /** What to print when the code reads the cell beside it: "i-1" for `text[i - 1]`, kept short to fit one cell. */
  label?: string;
  /** A cell index; `length` means one past the end. */
  at: number;
  changed: boolean;
}

export interface ArrayStruct {
  kind: "array";
  key: string;
  label: string;
  cells: Cell[];
  /** The full length, when `cells` is cut short. */
  total: number;
  pointers: Pointer[];
  /** Cells between a pair like left and right, inclusive. */
  window: [number, number] | null;
  /** A string drawn as its characters. */
  chars: boolean;
}

export interface GridStruct {
  kind: "grid";
  key: string;
  label: string;
  rows: Cell[][];
  cols: number;
  /** The cell the code is reading, from `grid[r][c]`. */
  focus: [number, number] | null;
  row: Pointer | null;
  col: Pointer | null;
}

export interface MapEntry {
  key: string;
  k: string;
  v: string;
  changed: boolean;
  added: boolean;
}

export interface MapStruct {
  kind: "map";
  key: string;
  label: string;
  cls: string;
  entries: MapEntry[];
  total: number;
}

export interface ItemsStruct {
  /** A set, a stack (top last) or a queue (front first). */
  kind: "set" | "stack" | "queue";
  key: string;
  label: string;
  items: Cell[];
  total: number;
  /** Items that left since the step before, for a pop or popleft. */
  gone: string[];
}

export interface TreeNode {
  key: string;
  text: string;
  /** A trie node that ends a word. */
  end: boolean;
  x: number;
  y: number;
  changed: boolean;
  /** A caller up the stack is still working on this node. */
  onStack: boolean;
}

export interface TreeEdge {
  key: string;
  from: string;
  to: string;
  /** A trie's letter, or null. */
  label: string | null;
}

export interface NodePointer {
  name: string;
  node: string;
  changed: boolean;
}

export interface TreeStruct {
  kind: "tree";
  key: string;
  label: string;
  nodes: TreeNode[];
  edges: TreeEdge[];
  pointers: NodePointer[];
  width: number;
  depth: number;
  /** A heap drawn as the tree its list stands for. */
  heap: boolean;
  more: boolean;
}

export interface Chain {
  key: string;
  /** `to` is the text of the node a relinked node now points at, or "None". */
  nodes: { key: string; text: string; changed: boolean; to?: string }[];
  /** Index of the node the last one points back to, for a cycle. */
  cycleTo: number | null;
  /** The chain runs into a node another chain already drew. */
  joins: string | null;
}

export interface LinkedStruct {
  kind: "linked";
  key: string;
  label: string;
  chains: Chain[];
  pointers: NodePointer[];
}

export interface ObjectStruct {
  kind: "object";
  key: string;
  label: string;
  cls: string;
  fields: { key: string; name: string; text: string; changed: boolean }[];
}

export type Struct = ArrayStruct | GridStruct | MapStruct | ItemsStruct | TreeStruct | LinkedStruct | ObjectStruct;

export interface VarView {
  name: string;
  text: string;
  changed: boolean;
  /** First step this frame has it. */
  added: boolean;
}

export interface FrameView {
  key: string;
  name: string;
  /** `two_sum(nums=[2, 7], target=9)`'s argument text. */
  args: string;
  line: number;
  current: boolean;
}

export interface Scene {
  index: number;
  total: number;
  /** The line that runs next. */
  line: number;
  /** The line that just ran in this frame, when the step before was in it too. */
  prevLine: number | null;
  event: TraceStep["e"];
  frames: FrameView[];
  vars: VarView[];
  structs: Struct[];
  output: string;
  /** What the current function hands back, on a return step. */
  returns: string | null;
  /** An exception raised on this step. */
  raised: { type: string; message: string } | null;
  /** One or two sentences on what this step did, for the caption and screen readers. */
  caption: string;
}

const MAX_TREE = 63;
const MAX_STRUCTS = 8;
const WINDOW_PAIRS: [string, string][] = [
  ["left", "right"],
  ["l", "r"],
  ["lo", "hi"],
  ["low", "high"],
  ["start", "end"],
  ["i", "j"],
];

type Obj = TraceObject;
type Pair = [string, TraceValue];

const isRef = (v: TraceValue): v is ["r", number] => Array.isArray(v) && v[0] === "r";
const isStr = (v: TraceValue): v is ["s", string, string?] => Array.isArray(v) && v[0] === "s";
const isPrim = (v: TraceValue) => !isRef(v);

/** How the code subscripts each name: `nums[left]` gives nums -> {left}. */
export interface CodeUse {
  one: Map<string, Set<string>>;
  two: Map<string, [Set<string>, Set<string>]>;
  heaps: Set<string>;
  /** `for i, x in enumerate(nums)`: nums -> {i}. Kept apart, so it doesn't count as indexing. */
  walk: Map<string, Set<string>>;
  /** When every `text[i ...]` reads `text[i - 1]`: text -> i -> -1. Mixed offsets leave no entry. */
  shift: Map<string, Map<string, number>>;
}

const IDENT = /[A-Za-z_]\w*/g;

export function codeUse(code: string): CodeUse {
  const one = new Map<string, Set<string>>();
  const two = new Map<string, [Set<string>, Set<string>]>();
  const heaps = new Set<string>();
  const walk = new Map<string, Set<string>>();
  // name -> var -> the one offset seen, or null once two different ones are.
  const offs = new Map<string, Map<string, number | null>>();
  const add = (m: Map<string, Set<string>>, k: string, inner: string) => {
    const s = m.get(k) ?? new Set<string>();
    for (const id of inner.match(IDENT) ?? []) s.add(id);
    m.set(k, s);
  };
  for (const m of code.matchAll(/([A-Za-z_]\w*)\s*\[([^[\]]*)\]\s*\[([^[\]]*)\]/g)) {
    const [, name, a, b] = m as unknown as [string, string, string, string];
    const cur = two.get(name) ?? [new Set<string>(), new Set<string>()];
    for (const id of a.match(IDENT) ?? []) cur[0].add(id);
    for (const id of b.match(IDENT) ?? []) cur[1].add(id);
    two.set(name, cur);
  }
  for (const m of code.matchAll(/([A-Za-z_]\w*)\s*\[([^[\]]*)\]/g)) {
    const [, name, inner] = m as unknown as [string, string, string];
    add(one, name, inner);
    const o = /^\s*([A-Za-z_]\w*)\s*(?:([+-])\s*(\d+))?\s*$/.exec(inner);
    if (!o) continue;
    const k = o[2] ? (o[2] === "-" ? -1 : 1) * Number(o[3]) : 0;
    const per = offs.get(name) ?? new Map<string, number | null>();
    const seen = per.get(o[1] as string);
    per.set(o[1] as string, seen === undefined || seen === k ? k : null);
    offs.set(name, per);
  }
  const shift = new Map<string, Map<string, number>>();
  for (const [name, per] of offs) for (const [v, k] of per) if (k) shift.set(name, (shift.get(name) ?? new Map<string, number>()).set(v, k));
  for (const m of code.matchAll(/heapq\.\w+\(\s*(?:self\.)?([A-Za-z_]\w*)/g)) heaps.add(m[1] as string);
  // `for i, x in enumerate(nums)` walks `i` along `nums`. Not with a start or a slice, where `i`
  // would sit off by some cells.
  for (const m of code.matchAll(/for\s+([A-Za-z_]\w*)\s*,\s*[A-Za-z_]\w*\s+in\s+enumerate\(\s*([A-Za-z_]\w*)\s*\)/g)) add(walk, m[2] as string, m[1] as string);
  return { one, two, heaps, walk, shift };
}

/** One step's objects by id. */
class Heap {
  private map = new Map<number, number>();
  constructor(
    private trace: Trace,
    step: TraceStep | undefined,
  ) {
    for (const [id, i] of step?.h ?? []) this.map.set(id, i);
  }
  get(id: number): Obj | undefined {
    const i = this.map.get(id);
    return i === undefined ? undefined : (this.trace.objects[i] as Obj);
  }
  version(id: number): number | undefined {
    return this.map.get(id);
  }
}

const vars = (trace: Trace, f: TraceFrame): Pair[] => (trace.objects[f.v] as Pair[] | undefined) ?? [];

function num(n: number): string {
  if (Number.isInteger(n)) return String(n);
  const s = String(Math.round(n * 1e4) / 1e4);
  return s;
}

const field = (o: Obj, name: string): TraceValue | undefined =>
  o.t === "obj" ? o.v.find(([k]) => k === name)?.[1] : undefined;

/** Python-ish text for a value, short enough for a cell or a chip. */
export function show(v: TraceValue | undefined, heap: Heap, depth = 0): string {
  if (v === undefined) return "";
  if (v === null) return "None";
  if (v === true) return "True";
  if (v === false) return "False";
  if (typeof v === "number") return num(v);
  if (isStr(v)) return v[2] ? v[1] : `'${v[1]}'`;
  const o = heap.get(v[1]);
  if (!o) return "…";
  if (o.t === "repr") return o.v;
  if (o.t === "obj") {
    const val = field(o, "val") ?? field(o, "value") ?? field(o, "key");
    return val !== undefined && depth < 2 ? `${o.c}(${show(val, heap, depth + 1)})` : o.c;
  }
  if (depth >= 2) return o.t === "map" ? "{…}" : o.t === "set" ? "{…}" : "[…]";
  const more = (n: number, shown: number) => (n > shown ? ", …" : "");
  const cap = 6;
  if (o.t === "map") {
    const items = o.v.slice(0, cap).map(([k, x]) => `${show(k, heap, depth + 1)}: ${show(x, heap, depth + 1)}`);
    return `{${items.join(", ")}${more(o.n, Math.min(cap, o.v.length))}}`;
  }
  const items = o.v.slice(0, cap).map((x) => show(x, heap, depth + 1));
  const body = items.join(", ") + more(o.n, Math.min(cap, o.v.length));
  if (o.t === "set") return o.n ? `{${body}}` : "set()";
  if (o.c === "tuple") return o.n === 1 ? `(${body},)` : `(${body})`;
  if (o.c === "deque") return `deque([${body}])`;
  return `[${body}]`;
}

const nodeKind = (o: Obj | undefined): "tree" | "linked" | null => {
  if (!o || o.t !== "obj") return null;
  const names = new Set(o.v.map(([k]) => k));
  if (names.has("left") || names.has("right") || names.has("children")) return "tree";
  if (names.has("next")) return "linked";
  return null;
};

function nodeText(o: Obj, heap: Heap): string {
  for (const f of ["val", "value", "key", "data"]) {
    const v = field(o, f);
    if (v !== undefined && isPrim(v)) return show(v, heap);
  }
  return "";
}

const endsWord = (o: Obj): boolean => ["is_end", "is_word", "end", "terminal", "is_terminal"].some((f) => field(o, f) === true) || isStrField(field(o, "word"));
const isStrField = (v: TraceValue | undefined) => v !== undefined && isStr(v) && !v[2];

/** A node's children in a tree: binary slots, a `children` list, or a trie's `children` map. */
function treeChildren(o: Obj, heap: Heap): { id: number | null; label: string | null }[] {
  if (o.t !== "obj") return [];
  const kids = field(o, "children");
  if (kids !== undefined && isRef(kids)) {
    const c = heap.get(kids[1]);
    if (c?.t === "map") return c.v.filter(([, v]) => isRef(v)).map(([k, v]) => ({ id: (v as ["r", number])[1], label: show(k, heap).replace(/^'(.*)'$/, "$1") }));
    if (c?.t === "seq") return c.v.filter(isRef).map((v) => ({ id: v[1], label: null }));
    return [];
  }
  const side = (name: string) => {
    const v = field(o, name);
    return { id: v !== undefined && isRef(v) && nodeKind(heap.get(v[1])) === "tree" ? v[1] : null, label: null };
  };
  return [side("left"), side("right")];
}

interface Named {
  id: number;
  names: string[];
  /** Named in the current frame, not only in a caller. */
  here: boolean;
}

interface Ctx {
  trace: Trace;
  step: TraceStep;
  heap: Heap;
  prev: Heap;
  prevStep: TraceStep | undefined;
  use: CodeUse;
  /** The current frame's ints, which can be indices. */
  ints: Map<string, number>;
  prevInts: Map<string, number>;
  refs: Map<string, number>;
  prevRefs: Map<string, number>;
  /** Node ids that callers' variables point at. */
  callerNodes: Set<number>;
}

function pointersFor(ctx: Ctx, names: string[], length: number): Pointer[] {
  const idx = new Set<string>();
  for (const n of names) for (const x of ctx.use.one.get(n) ?? []) idx.add(x);
  // Binary search reads only nums[mid], but left and right bound it: once the code indexes
  // this list, the usual bound names count too.
  // Not a name the code only uses on another sequence: in LCS, `j` reads `text2`, never `text1`.
  const elsewhere = (x: string) => [...ctx.use.one].some(([n, ids]) => !names.includes(n) && ids.has(x));
  if (idx.size) for (const pair of WINDOW_PAIRS) for (const x of pair) if (ctx.ints.has(x) && (idx.has(x) || !elsewhere(x))) idx.add(x);
  for (const n of names) for (const x of ctx.use.walk.get(n) ?? []) idx.add(x);
  const out: Pointer[] = [];
  for (const name of idx) {
    const k = names.map((n) => ctx.use.shift.get(n)?.get(name)).find((x) => x !== undefined) ?? 0;
    const raw = ctx.ints.get(name);
    if (raw === undefined) continue;
    const at = raw + k;
    if (at < 0 || at > length) continue;
    const before = ctx.prevInts.get(name);
    const label = k ? `${name}${k < 0 ? "-" : "+"}${Math.abs(k)}` : undefined;
    out.push({ name, at, changed: before !== undefined && before !== raw, ...(label ? { label } : {}) });
  }
  return out.sort((a, b) => a.at - b.at || a.name.localeCompare(b.name));
}

function windowOf(ptrs: Pointer[], length: number): [number, number] | null {
  for (const [a, b] of WINDOW_PAIRS) {
    const pa = ptrs.find((p) => p.name === a);
    const pb = ptrs.find((p) => p.name === b);
    if (pa && pb && pa.at < length && pb.at < length && pa.at <= pb.at) return [pa.at, pb.at];
  }
  return null;
}

function seqCells(key: string, o: Obj & { t: "seq" | "set" }, prev: Obj | undefined, heap: Heap, prevHeap: Heap): Cell[] {
  const before = prev && (prev.t === "seq" || prev.t === "set") ? prev.v.map((x) => show(x, prevHeap)) : null;
  return o.v.map((v, i) => {
    const text = show(v, heap);
    return { key: `${key}:${i}`, text, changed: before !== null && before[i] !== text };
  });
}

function arrayStruct(ctx: Ctx, n: Named, o: Obj & { t: "seq" }): ArrayStruct {
  const key = `o${n.id}`;
  const cells = seqCells(key, o, ctx.prev.get(n.id), ctx.heap, ctx.prev);
  const pointers = n.here ? pointersFor(ctx, n.names, o.n) : [];
  return { kind: "array", key, label: n.names.join(" = "), cells, total: o.n, pointers, window: windowOf(pointers, o.n), chars: false };
}

function stringStruct(ctx: Ctx, name: string, text: string): ArrayStruct | null {
  if (text.length > 64 || text.length === 0) return null;
  const pointers = pointersFor(ctx, [name], text.length);
  if (!pointers.length) return null;
  const prev = ctx.prevStep ? strVar(ctx, name, true) : null;
  const cells = [...text].map((ch, i) => ({ key: `s${name}:${i}`, text: ch, changed: prev !== null && prev[i] !== ch }));
  return { kind: "array", key: `s:${name}`, label: name, cells, total: text.length, pointers, window: windowOf(pointers, text.length), chars: true };
}

function strVar(ctx: Ctx, name: string, prev: boolean): string | null {
  const step = prev ? ctx.prevStep : ctx.step;
  const f = step?.f.at(-1);
  if (!f) return null;
  const v = vars(ctx.trace, f).find(([k]) => k === name)?.[1];
  return v !== undefined && isStr(v) && !v[2] ? v[1] : null;
}

function gridStruct(ctx: Ctx, n: Named, o: Obj & { t: "seq" }): GridStruct | null {
  const rowsObj = o.v.map((v) => (isRef(v) ? ctx.heap.get(v[1]) : undefined));
  if (o.v.length < 1 || rowsObj.some((r) => !r || r.t !== "seq" || r.v.some((x) => !isPrim(x)))) return null;
  const use2 = n.names.map((x) => ctx.use.two.get(x)).filter((x) => x !== undefined);
  if (o.v.length < 2 && !use2.length) return null;
  const key = `o${n.id}`;
  const rows = rowsObj.map((r, ri) => {
    const id = (o.v[ri] as ["r", number])[1];
    return seqCells(`${key}:${ri}`, r as Obj & { t: "seq" }, ctx.prev.get(id), ctx.heap, ctx.prev);
  });
  const cols = Math.max(...rows.map((r) => r.length), 0);
  let row: Pointer | null = null;
  let col: Pointer | null = null;
  const pick = (names: Set<string>, limit: number): Pointer | null => {
    for (const name of names) {
      const at = ctx.ints.get(name);
      if (at === undefined || at < 0 || at >= limit) continue;
      const before = ctx.prevInts.get(name);
      return { name, at, changed: before !== undefined && before !== at };
    }
    return null;
  };
  if (n.here) {
    const r = new Set<string>();
    const c = new Set<string>();
    for (const u of use2) {
      u[0].forEach((x) => r.add(x));
      u[1].forEach((x) => c.add(x));
    }
    for (const name of n.names) for (const x of [...(ctx.use.one.get(name) ?? []), ...(ctx.use.walk.get(name) ?? [])]) r.add(x);
    row = pick(r, rows.length);
    col = pick(c, cols);
  }
  return { kind: "grid", key, label: n.names.join(" = "), rows, cols, focus: row && col ? [row.at, col.at] : null, row, col };
}

function mapStruct(ctx: Ctx, n: Named, o: Obj & { t: "map" }): MapStruct {
  const prev = ctx.prev.get(n.id);
  const before = new Map<string, string>();
  if (prev?.t === "map") for (const [k, v] of prev.v) before.set(show(k, ctx.prev), show(v, ctx.prev));
  const key = `o${n.id}`;
  const entries = o.v.map(([k, v]) => {
    const kt = show(k, ctx.heap);
    const vt = show(v, ctx.heap);
    const was = before.get(kt);
    return { key: `${key}:${kt}`, k: kt, v: vt, added: prev !== undefined && was === undefined, changed: was !== undefined && was !== vt };
  });
  return { kind: "map", key, label: n.names.join(" = "), cls: o.c, entries, total: o.n };
}

function itemsStruct(ctx: Ctx, n: Named, o: Obj & { t: "seq" | "set" }, kind: ItemsStruct["kind"]): ItemsStruct {
  const key = `o${n.id}`;
  const prev = ctx.prev.get(n.id);
  const now = o.v.map((v) => show(v, ctx.heap));
  const was = prev && (prev.t === "seq" || prev.t === "set") ? prev.v.map((v) => show(v, ctx.prev)) : null;
  let items: Cell[];
  let gone: string[] = [];
  if (kind === "set") {
    const had = new Set(was ?? []);
    items = now.map((t) => ({ key: `${key}:${t}`, text: t, changed: was !== null && !had.has(t) }));
    const has = new Set(now);
    gone = (was ?? []).filter((t) => !has.has(t));
  } else if (kind === "stack") {
    // Same bottom, so items keep their keys; anything past the old top is new.
    let same = 0;
    while (was && same < now.length && same < was.length && now[same] === was[same]) same++;
    items = now.map((t, i) => ({ key: `${key}:${i}`, text: t, changed: was !== null && i >= same }));
    gone = was ? was.slice(same) : [];
  } else {
    // A queue loses items at the front: line up the old tail with the new head.
    let shift = 0;
    if (was) {
      for (let s = 0; s <= was.length; s++) {
        const rest = was.slice(s);
        if (rest.every((t, i) => now[i] === t)) {
          shift = s;
          break;
        }
      }
    }
    gone = was ? was.slice(0, shift) : [];
    const kept = was ? was.length - shift : 0;
    items = now.map((t, i) => ({ key: `${key}:${i}`, text: t, changed: was !== null && i >= kept }));
  }
  return { kind, key, label: n.names.join(" = "), items, total: o.n, gone };
}

function objectStruct(ctx: Ctx, n: Named, o: Obj & { t: "obj" }): ObjectStruct {
  const prev = ctx.prev.get(n.id);
  const before = new Map<string, string>();
  if (prev?.t === "obj") for (const [k, v] of prev.v) before.set(k, show(v, ctx.prev));
  const key = `o${n.id}`;
  return {
    kind: "object",
    key,
    label: n.names.join(" = "),
    cls: o.c,
    fields: o.v.map(([k, v]) => {
      const text = show(v, ctx.heap);
      const was = before.get(k);
      return { key: `${key}:${k}`, name: k, text, changed: prev !== undefined && was !== text };
    }),
  };
}

function nodePointers(ctx: Ctx, ids: Set<number>, skip: Set<string>): NodePointer[] {
  const out: NodePointer[] = [];
  for (const [name, id] of ctx.refs) {
    if (!ids.has(id) || skip.has(name)) continue;
    const before = ctx.prevRefs.get(name);
    out.push({ name, node: `n${id}`, changed: before !== undefined && before !== id });
  }
  return out;
}

/** Lays out a tree: binary trees by in-order position, others with parents over their children. */
function layoutTree(ctx: Ctx, root: number, seen: Set<number>, heapList?: number[]): TreeStruct | null {
  const nodes: TreeNode[] = [];
  const edges: TreeEdge[] = [];
  let next = 0;
  let depth = 0;
  let more = false;
  const binary = (() => {
    const o = ctx.heap.get(root);
    return !!o && o.t === "obj" && field(o, "children") === undefined;
  })();
  const visit = (id: number, d: number, parent: string | null, label: string | null): number | null => {
    if (seen.has(id) || nodes.length >= MAX_TREE) {
      if (nodes.length >= MAX_TREE) more = true;
      return null;
    }
    const o = ctx.heap.get(id);
    if (!o) return null;
    seen.add(id);
    depth = Math.max(depth, d);
    const key = `n${id}`;
    const node: TreeNode = { key, text: nodeText(o, ctx.heap), end: endsWord(o), x: 0, y: d, changed: false, onStack: ctx.callerNodes.has(id) };
    const prev = ctx.prev.get(id);
    node.changed = prev !== undefined && nodeText(prev, ctx.prev) !== node.text;
    if (parent) edges.push({ key: `${parent}-${key}`, from: parent, to: key, label });
    const kids = treeChildren(o, ctx.heap);
    if (binary) {
      const [l, r] = kids;
      if (l?.id != null) visit(l.id, d + 1, key, null);
      node.x = next++;
      nodes.push(node);
      if (r?.id != null) visit(r.id, d + 1, key, null);
    } else {
      nodes.push(node);
      const xs: number[] = [];
      for (const k of kids) {
        if (k.id === null) continue;
        const x = visit(k.id, d + 1, key, k.label);
        if (x !== null) xs.push(x);
      }
      node.x = xs.length ? ((xs[0] as number) + (xs.at(-1) as number)) / 2 : next++;
    }
    return node.x;
  };
  if (heapList) {
    // A heap is a list: i's children are 2i+1 and 2i+2.
    const o = ctx.heap.get(root) as Obj & { t: "seq" };
    const prev = ctx.prev.get(root);
    const before = prev?.t === "seq" ? prev.v.map((v) => show(v, ctx.prev)) : null;
    const place = (i: number, d: number) => {
      if (i >= o.v.length || nodes.length >= MAX_TREE) return;
      depth = Math.max(depth, d);
      place(2 * i + 1, d + 1);
      const text = show(o.v[i], ctx.heap);
      nodes.push({ key: `h${root}:${i}`, text, end: false, x: next++, y: d, changed: before !== null && before[i] !== text, onStack: false });
      place(2 * i + 2, d + 1);
      if (i > 0) edges.push({ key: `h${root}:${(i - 1) >> 1}-${i}`, from: `h${root}:${(i - 1) >> 1}`, to: `h${root}:${i}`, label: null });
    };
    place(0, 0);
    if (o.n > o.v.length) more = true;
  } else visit(root, 0, null, null);
  if (!nodes.length) return null;
  return { kind: "tree", key: `t${root}`, label: "", nodes, edges, pointers: [], width: next, depth, heap: !!heapList, more };
}

function linkedStruct(ctx: Ctx, ids: number[], seen: Set<number>): LinkedStruct | null {
  // Heads are nodes no other collected node points at.
  const all = new Set<number>();
  const nextOf = new Map<number, number | null>();
  const walk = (id: number) => {
    let cur: number | null = id;
    while (cur !== null && !all.has(cur) && all.size < 200) {
      all.add(cur);
      const o = ctx.heap.get(cur);
      const nx = o ? field(o, "next") : undefined;
      const n = nx !== undefined && isRef(nx) && nodeKind(ctx.heap.get(nx[1])) ? nx[1] : null;
      nextOf.set(cur, n);
      cur = n;
    }
  };
  for (const id of ids) walk(id);
  const pointed = new Set([...nextOf.values()].filter((x): x is number => x !== null));
  const heads = [...all].filter((id) => !pointed.has(id));
  if (!heads.length && ids[0] !== undefined) heads.push(ids[0]);
  // Draw the longest chains first so a shared tail sits on the chain that reached it first.
  const length = (h: number) => {
    let n = 0;
    const s = new Set<number>();
    for (let c: number | null | undefined = h; c != null && !s.has(c); c = nextOf.get(c)) s.add(c), n++;
    return n;
  };
  heads.sort((a, b) => length(b) - length(a));
  const drawn = new Map<number, string>();
  const chains: Chain[] = [];
  for (const h of heads) {
    const nodes: Chain["nodes"] = [];
    const pos = new Map<number, number>();
    let cur: number | null | undefined = h;
    let cycleTo: number | null = null;
    let joins: string | null = null;
    while (cur != null) {
      if (pos.has(cur)) {
        cycleTo = pos.get(cur) as number;
        break;
      }
      if (drawn.has(cur)) {
        joins = `n${cur}`;
        break;
      }
      const o = ctx.heap.get(cur);
      if (!o) break;
      const prev = ctx.prev.get(cur);
      const text = nodeText(o, ctx.heap);
      pos.set(cur, nodes.length);
      drawn.set(cur, `n${cur}`);
      seen.add(cur);
      const prevNext = prev ? field(prev, "next") : undefined;
      const nowNext = field(o, "next");
      const relinked = prev !== undefined && JSON.stringify(prevNext) !== JSON.stringify(nowNext);
      const to = nowNext !== undefined && isRef(nowNext) ? nodeText(ctx.heap.get(nowNext[1]) as Obj, ctx.heap) : "None";
      nodes.push({ key: `n${cur}`, text, changed: (prev !== undefined && nodeText(prev, ctx.prev) !== text) || relinked, ...(relinked ? { to } : {}) });
      cur = nextOf.get(cur);
      if (nodes.length >= 40) break;
    }
    if (nodes.length) chains.push({ key: `c${h}`, nodes, cycleTo, joins });
  }
  if (!chains.length) return null;
  return { kind: "linked", key: `l${heads[0]}`, label: "", chains, pointers: [] };
}

function frameVarMap(trace: Trace, step: TraceStep | undefined) {
  const ints = new Map<string, number>();
  const refs = new Map<string, number>();
  const f = step?.f.at(-1);
  if (f) {
    const outer = step?.f[0];
    // A function's own names, plus the module's when the function is called from the top level.
    const pairs = f.n === "<module>" ? vars(trace, f) : vars(trace, f);
    for (const [k, v] of pairs) {
      if (typeof v === "number" && Number.isInteger(v)) ints.set(k, v);
      else if (isRef(v)) refs.set(k, v[1]);
    }
    if (outer && outer !== f) for (const [k, v] of vars(trace, outer)) if (isRef(v) && !refs.has(k)) refs.set(k, v[1]);
  }
  return { ints, refs };
}

/** Function parameters by frame id: the names a frame had on its call step. */
export function paramsOf(trace: Trace): Map<number, string[]> {
  const out = new Map<number, string[]>();
  for (const s of trace.steps)
    for (const f of s.f) if (f.p !== undefined && !out.has(f.id)) out.set(f.id, (trace.objects[f.p] as string[] | undefined) ?? []);
  return out;
}

/** Joins caption sentences. Code is wrapped in backticks and never capitalized. */
function sentence(parts: string[]): string {
  return parts
    .filter(Boolean)
    .map((p) => (/^[a-z]/.test(p) ? p.charAt(0).toUpperCase() + p.slice(1) : p))
    .join(". ");
}

const c = (t: string) => `\`${t}\``;

export interface SceneInput {
  trace: Trace;
  index: number;
  code: string;
  use?: CodeUse;
  params?: Map<number, string[]>;
}

export function buildScene({ trace, index, code, use = codeUse(code), params = paramsOf(trace) }: SceneInput): Scene {
  const step = trace.steps[index] as TraceStep;
  const prevStep = index > 0 ? trace.steps[index - 1] : undefined;
  const heap = new Heap(trace, step);
  const prev = new Heap(trace, prevStep);
  const cur = step.f.at(-1) as TraceFrame;
  const prevCur = prevStep?.f.at(-1);
  const sameFrame = prevCur?.id === cur.id;
  const now = frameVarMap(trace, step);
  const before = sameFrame ? frameVarMap(trace, prevStep) : { ints: new Map<string, number>(), refs: new Map<string, number>() };

  // Tree and list nodes held by callers: the path a recursion has taken.
  const callerNodes = new Set<number>();
  for (const f of step.f.slice(0, -1))
    if (f.n === cur.n) for (const [, v] of vars(trace, f)) if (isRef(v) && nodeKind(heap.get(v[1]))) callerNodes.add(v[1]);

  const ctx: Ctx = { trace, step, heap, prev, prevStep: sameFrame ? prevStep : undefined, use, ints: now.ints, prevInts: before.ints, refs: now.refs, prevRefs: before.refs, callerNodes };

  // Variables of the current frame.
  const prevPairs = sameFrame && prevCur ? new Map(vars(trace, prevCur).map(([k, v]) => [k, show(v, prev)])) : null;
  const curPairs = vars(trace, cur);
  // A name moved to a different object, even when both print the same (two `TrieNode`s).
  const prevRefs = sameFrame && prevCur ? new Map(vars(trace, prevCur).map(([k, v]) => [k, isRef(v) ? v[1] : null])) : null;
  const rebound = new Set<string>();
  const varViews: VarView[] = curPairs.map(([name, v]) => {
    const text = show(v, heap);
    const was = prevPairs?.get(name);
    const ref = prevRefs?.get(name);
    if (isRef(v) && ref != null && ref !== v[1]) rebound.add(name);
    return { name, text, changed: (was !== undefined && was !== text) || rebound.has(name), added: prevPairs !== null && was === undefined };
  });

  // Objects worth drawing. A name in the current frame (or the top level) labels an object;
  // callers' names only label what the current frame can't see.
  const named = new Map<number, Named>();
  const order: number[] = [];
  const own = new Map<number, string[]>();
  const add = (id: number, name: string, here: boolean) => {
    const n = named.get(id);
    if (!n) {
      named.set(id, { id, names: [name], here });
      order.push(id);
      return;
    }
    if (here && !n.here) {
      n.names = [name];
      n.here = true;
    } else if (here === n.here && !n.names.includes(name)) n.names.push(name);
  };
  const top = step.f[0];
  for (const f of [...step.f].reverse()) {
    const here = f === cur || f === top;
    for (const [name, v] of vars(trace, f)) {
      if (!isRef(v) || /^[A-Z][A-Z0-9_]+$/.test(name)) continue;
      add(v[1], name, here);
    }
  }
  // An object that isn't a node, like a Trie or `self`, opens up: its fields that hold
  // objects are drawn as `t.root` or `self.stack`.
  for (const id of [...order]) {
    const o = heap.get(id);
    const n = named.get(id) as Named;
    if (!o || o.t !== "obj" || nodeKind(o)) continue;
    const prims: [string, TraceValue][] = [];
    for (const [k, v] of o.v) {
      if (isRef(v)) add(v[1], `${n.names[0]}.${k}`, n.here);
      else prims.push([k, v]);
    }
    own.set(id, prims.map(([k]) => k));
  }

  const structs: Struct[] = [];
  const nodesDone = new Set<number>();
  const treeIds: number[] = [];
  const linkedIds: number[] = [];

  // A string the code indexes is drawn as its characters.
  for (const [name, v] of curPairs) {
    if (isStr(v) && !v[2]) {
      const s = stringStruct(ctx, name, v[1]);
      if (s) structs.push(s);
    }
  }

  const last = (label: string) => label.split(".").at(-1) as string;
  for (const id of order) {
    const n = named.get(id) as Named;
    const o = heap.get(id);
    if (!o) continue;
    const kind = nodeKind(o);
    if (kind === "tree") {
      treeIds.push(id);
      continue;
    }
    if (kind === "linked") {
      linkedIds.push(id);
      continue;
    }
    // Code says `self.stack[-1]`, so look names up by their last part.
    const lookup: Named = { ...n, names: n.names.map(last) };
    const label = last(n.names[0] as string);
    if (o.t === "seq") {
      if (o.c === "tuple") continue;
      const heapish = lookup.names.some((x) => use.heaps.has(x) || /^(heap|.*_heap|heap_.*|pq|min_heap|max_heap)$/i.test(x));
      if (heapish && o.n > 0) {
        const arr = { ...arrayStruct(ctx, lookup, o), label: n.names.join(" = ") };
        structs.push(arr);
        const t = layoutTree(ctx, id, new Set(), []);
        if (t) structs.push({ ...t, label: arr.label });
        continue;
      }
      if (o.c === "deque" || /^(queue|q|.*_queue|queue_.*|frontier|bfs)$/i.test(label)) {
        structs.push({ ...itemsStruct(ctx, n, o, "queue"), label: n.names.join(" = ") });
        continue;
      }
      if (/^(stack|stk|st|.*_stack|stack_.*|mins|min_stack)$/i.test(label)) {
        structs.push({ ...itemsStruct(ctx, n, o, "stack"), label: n.names.join(" = ") });
        continue;
      }
      const g = o.v.length && o.v.every(isRef) ? gridStruct(ctx, lookup, o) : null;
      if (g) {
        structs.push({ ...g, label: n.names.join(" = ") });
        continue;
      }
      structs.push({ ...arrayStruct(ctx, lookup, o), label: n.names.join(" = ") });
      continue;
    }
    if (o.t === "set") structs.push(itemsStruct(ctx, n, o, "set"));
    else if (o.t === "map") structs.push(mapStruct(ctx, n, o));
    else if (o.t === "obj") {
      const keep = own.get(id) ?? [];
      const card = objectStruct(ctx, n, o);
      card.fields = card.fields.filter((f) => keep.includes(f.name));
      if (card.fields.length) structs.push(card);
    }
  }

  // Trees: one per root, labeled by the names that point at the root.
  if (treeIds.length) {
    const childIds = new Set<number>();
    const reach = (id: number, seen: Set<number>) => {
      if (seen.has(id)) return;
      seen.add(id);
      const o = heap.get(id);
      if (!o) return;
      for (const k of treeChildren(o, heap))
        if (k.id !== null) {
          childIds.add(k.id);
          reach(k.id, seen);
        }
    };
    const all = new Set<number>();
    for (const id of treeIds) reach(id, all);
    const roots = treeIds.filter((id) => !childIds.has(id));
    if (!roots.length && treeIds[0] !== undefined) roots.push(treeIds[0]);
    for (const r of roots) {
      if (nodesDone.has(r)) continue;
      const before = new Set(nodesDone);
      const t = layoutTree(ctx, r, nodesDone);
      if (!t) continue;
      const ids = new Set([...nodesDone].filter((x) => !before.has(x)));
      const rootNames = named.get(r)?.names ?? [];
      t.label = rootNames.join(" = ");
      t.pointers = nodePointers(ctx, ids, new Set(rootNames));
      structs.push(t);
    }
  }
  if (linkedIds.length) {
    const l = linkedStruct(ctx, linkedIds, nodesDone);
    if (l) {
      l.pointers = nodePointers(ctx, nodesDone, new Set());
      const heads = l.chains.map((ch) => ch.nodes[0]?.key);
      const headNames = l.pointers.filter((p) => heads.includes(p.node)).map((p) => p.name);
      l.label = l.chains.length > 1 ? "" : headNames.join(" = ") || (named.get(linkedIds[0] as number)?.names.join(" = ") ?? "");
      structs.push(l);
    }
  }

  // Grids: mark cells a visited set or a queue of (row, col) holds.
  for (const g of structs) {
    if (g.kind !== "grid") continue;
    for (const id of order) {
      const o = heap.get(id);
      if (!o || !(o.t === "set" || o.t === "map" || (o.t === "seq" && o.c !== "tuple"))) continue;
      const queued = o.t === "seq";
      const name = named.get(id)?.names[0] ?? "";
      const keys = o.t === "map" ? o.v.map(([k]) => k) : o.v;
      for (const k of keys) {
        if (!isRef(k)) continue;
        const t = heap.get(k[1]);
        if (t?.t !== "seq" || t.c !== "tuple") continue;
        const [r, col] = t.v;
        if (typeof r !== "number" || typeof col !== "number") continue;
        const cell = g.rows[r]?.[col];
        if (!cell) continue;
        if (queued) cell.queued = name;
        else cell.seen ??= name;
      }
    }
  }

  // Frames.
  const argsOf = (f: TraceFrame): [string, string][] => {
    const pairs = vars(trace, f);
    return (params.get(f.id) ?? []).flatMap((k) => {
      const v = pairs.find(([n]) => n === k)?.[1];
      return v === undefined ? [] : [[k, show(v, heap, 1)] as [string, string]];
    });
  };
  const frameViews: FrameView[] = step.f.map((f) => {
    const args = argsOf(f)
      .map(([k, v]) => `${k}=${v}`)
      .join(", ");
    return { key: `f${f.id}`, name: f.n === "<module>" ? "Top level" : f.n, args: f.n === "<module>" ? "" : args, line: f.l, current: f === cur };
  });

  const returns = step.e === "return" && step.r !== undefined ? show(step.r, heap) : null;
  const raised = step.e === "exception" && step.x ? { type: step.x[0], message: step.x[1] } : null;

  // Caption: what the line that just ran did.
  const parts: string[] = [];
  if (step.e === "call") {
    const args = argsOf(cur);
    parts.push(`${c(cur.n)} is called${args.length ? ` with ${args.map(([k, v]) => c(`${k} = ${v}`)).join(", ")}` : ""}`);
  } else if (step.e === "return") {
    parts.push(`${c(cur.n)} returns ${c(returns ?? "None")}`);
  } else if (step.e === "yield") {
    parts.push(step.r === null || step.r === undefined ? `${c(cur.n)} finishes` : `${c(cur.n)} yields ${c(show(step.r, heap))} and pauses`);
  } else if (step.e === "unwind") {
    parts.push(`${c(cur.n)} stops early, because ${c(step.x?.[0] ?? "an exception")} passes up through it`);
  } else if (raised) {
    parts.push(raised.type === "AssertionError" ? `This assert failed${raised.message ? `: ${raised.message}` : ""}` : `${c(raised.type)} was raised${raised.message ? `: ${raised.message}` : ""}`);
  } else if (prevStep && !sameFrame && prevStep.e === "unwind" && prevStep.f.at(-1)) {
    parts.push(`Back in ${cur.n === "<module>" ? "the top level" : c(cur.n)}, which catches the ${c(prevStep.x?.[0] ?? "exception")} from ${c((prevStep.f.at(-1) as TraceFrame).n)}`);
  } else if (prevStep && !sameFrame && (prevStep.e === "return" || prevStep.e === "yield") && prevStep.f.at(-1)) {
    const back = prevStep.f.at(-1) as TraceFrame;
    parts.push(`Back in ${cur.n === "<module>" ? "the top level" : c(cur.n)} after ${c(back.n)} returned ${c(prevStep.r !== undefined ? show(prevStep.r, prev) : "None")}`);
  } else {
    const moved: string[] = [];
    const branch = sameFrame && prevStep?.e === "line" ? branchNote(code, prevStep.l, step.l) : null;
    if (branch) moved.push(branch);
    for (const v of varViews) {
      if (v.added && !isRefText(v.text)) moved.push(`${c(v.name)} is set to ${c(v.text)}`);
      else if (v.added) moved.push(`${c(v.name)} is created`);
      else if (v.changed && !isRefText(v.text)) moved.push(`${c(v.name)} goes from ${c(prevPairs?.get(v.name) ?? "")} to ${c(v.text)}`);
      else if (rebound.has(v.name))
        moved.push(prevPairs?.get(v.name) === v.text ? `${c(v.name)} now refers to a different ${c(v.text)}` : `${c(v.name)} moves to ${c(v.text)}`);
    }
    for (const s of structs) {
      const d = structChange(s);
      if (d) moved.push(d);
    }
    if (moved.length) parts.push(...moved.slice(0, 3));
    else if (sameFrame && prevStep?.e === "call") parts.push(`${c(cur.n)} starts running`);
    else if (index === 0) parts.push("Nothing has run yet. Press Play or the right arrow key to run the highlighted line");
    else parts.push(`Line ${prevStep?.l ?? step.l} ran and changed no values`);
  }

  return {
    index,
    total: trace.steps.length,
    line: step.l,
    prevLine: sameFrame && prevStep && prevStep.e !== "call" ? prevStep.l : null,
    event: step.e,
    frames: frameViews,
    vars: varViews,
    structs: structs.slice(0, MAX_STRUCTS),
    output: trace.output.slice(0, step.o),
    returns,
    raised,
    caption: sentence(parts),
  };
}

const indent = (t: string) => /^\s*/.exec(t)?.[0].length ?? 0;

/** What an `if`, `elif`, `while` or `for` line decided, read from where the code went next. */
export function branchNote(code: string, from: number, to: number): string | null {
  const lines = code.split("\n");
  const src = lines[from - 1] ?? "";
  const next = lines[to - 1] ?? "";
  const into = to > from && indent(next) > indent(src);
  const m = /^\s*(if|elif|while)\s+(.+?):\s*(#.*)?$/.exec(src);
  if (m) {
    const cond = (m[2] as string).length > 48 ? `${(m[2] as string).slice(0, 47)}…` : (m[2] as string);
    if (m[1] === "while") return into ? `\`${cond}\` is true, so the loop body runs` : `\`${cond}\` is false, so the loop ends`;
    return into ? `\`${cond}\` is true, so its block runs` : `\`${cond}\` is false, so its block is skipped`;
  }
  if (/^\s*for\s+.+:\s*(#.*)?$/.test(src) && !into) return "The loop has no items left, so it ends";
  return null;
}

const isRefText = (t: string) => /^[[{(]/.test(t) || /^[A-Z]\w*(\(|$)/.test(t);

function structChange(s: Struct): string | null {
  switch (s.kind) {
    case "array": {
      const ch = s.cells.find((x) => x.changed);
      if (ch) return `${c(`${s.label}[${s.cells.indexOf(ch)}]`)} becomes ${c(ch.text)}`;
      return null;
    }
    case "grid": {
      for (let r = 0; r < s.rows.length; r++) {
        const row = s.rows[r] as Cell[];
        const ci = row.findIndex((x) => x.changed);
        if (ci >= 0) return `${c(`${s.label}[${r}][${ci}]`)} becomes ${c(row[ci]?.text ?? "")}`;
      }
      return null;
    }
    case "map": {
      const a = s.entries.find((e) => e.added);
      if (a) return `${c(s.label)} gets the key ${c(a.k)} with ${c(a.v)}`;
      const ch = s.entries.find((e) => e.changed);
      if (ch) return `${c(`${s.label}[${ch.k}]`)} becomes ${c(ch.v)}`;
      return null;
    }
    case "set": {
      const a = s.items.find((x) => x.changed);
      if (a) return `${c(a.text)} is added to ${c(s.label)}`;
      if (s.gone[0]) return `${c(s.gone[0])} is removed from ${c(s.label)}`;
      return null;
    }
    case "stack": {
      const a = s.items.find((x) => x.changed);
      if (a) return `${c(a.text)} is pushed onto ${c(s.label)}`;
      if (s.gone.length) return `${c(s.gone.at(-1) ?? "")} is popped off ${c(s.label)}`;
      return null;
    }
    case "queue": {
      const a = s.items.find((x) => x.changed);
      if (s.gone[0]) return `${c(s.gone[0])} leaves the front of ${c(s.label)}`;
      if (a) return `${c(a.text)} joins the back of ${c(s.label)}`;
      return null;
    }
    case "linked": {
      const n = s.chains.flatMap((x) => x.nodes).find((x) => x.changed);
      if (!n) return null;
      return n.to !== undefined ? `node ${c(n.text)} now points to ${n.to === "None" ? c("None") : `node ${c(n.to)}`}` : `a node now holds ${c(n.text)}`;
    }
    default:
      return null;
  }
}
