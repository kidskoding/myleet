// "Try your own input" in the step-through viewer: finds the functions an example calls, the
// arguments it calls them with, and builds a program that runs one of them on arguments the
// learner types. Lezer parses the code, so this runs before Python has loaded.

import type { SyntaxNode } from "@lezer/common";
import { parser } from "@lezer/python";
import { BUILTINS } from "../editor/highlight";

export interface OwnFn {
  name: string;
  /** Parameter names, without `self`, `*` and `/`. */
  params: string[];
  /** Argument lists the example calls it with, inside the parentheses, most useful first. */
  examples: string[];
}

export interface OwnPlan {
  /** Functions the example calls at the top level, the one it calls most first. */
  fns: OwnFn[];
  /** The example's definitions: functions, classes, imports and constants, in order. */
  defs: string;
}

/** The longest argument list the input takes, in characters. */
export const MAX_ARGS = 400;
const MAX_EXAMPLES = 3;

const text = (code: string, n: SyntaxNode) => code.slice(n.from, n.to);
const oneLine = (s: string) => s.replace(/\s*\n\s*/g, " ").replace(/\(\s+/g, "(").replace(/\[\s+/g, "[").replace(/\s+([)\]}])/g, "$1").replace(/,\s*([)\]}])/g, "$1").trim();
/** Constants and type aliases: `MOD = 10**9 + 7`, `Point = tuple[int, int]`. */
const CONST = /^[A-Z][A-Za-z0-9_]*$/;

function children(n: SyntaxNode): SyntaxNode[] {
  const out: SyntaxNode[] = [];
  for (let c = n.firstChild; c; c = c.nextSibling) out.push(c);
  return out;
}

/** True for the `a` of a keyword argument `f(a=1)`: a parameter name, not a variable. */
function isKeyword(n: { name: string; node: SyntaxNode }): boolean {
  return n.name === "VariableName" && n.node.parent?.name === "ArgList" && n.node.nextSibling?.name === "AssignOp";
}

/** Names a statement reads that it doesn't bind itself and `known` doesn't define. */
function freeIn(code: string, n: SyntaxNode, known: Set<string>): string[] {
  const reads = new Set<string>();
  const binds = new Set<string>();
  const walk = (c: SyntaxNode) => {
    const kids = children(c);
    const forAt = kids.findIndex((k) => k.name === "for");
    if (forAt >= 0) {
      for (const k of kids.slice(forAt + 1, kids.findIndex((x, i) => i > forAt && x.name === "in"))) {
        if (k.name === "VariableName") binds.add(text(code, k));
        if (k.name === "TupleExpression") for (const x of children(k)) if (x.name === "VariableName") binds.add(text(code, x));
      }
    }
    if (c.name === "AssignStatement") for (const t of targets(code, c)) binds.add(t);
    if (c.name === "LambdaExpression") for (const p of children(c.getChild("ParamList") ?? c)) if (p.name === "VariableName") binds.add(text(code, p));
    if (c.name === "VariableName" && !isKeyword({ name: c.name, node: c })) reads.add(text(code, c));
    for (const k of kids) walk(k);
  };
  walk(n);
  return [...reads].filter((r) => !binds.has(r) && !known.has(r) && !BUILTINS.has(r) && !["True", "False", "None"].includes(r));
}

/** The variable at the root of `a.b[c]`, or null when it isn't one. */
function ownerOf(m: SyntaxNode): SyntaxNode | null {
  return m.name === "MemberExpression" && m.firstChild ? ownerOf(m.firstChild) : m.name === "VariableName" ? m : null;
}

/**
 * Variables `n` changes in place or reassigns: `nums.append(3)`, `graph[u] = []`, `total += 1`.
 * Reading `root.left` changes nothing.
 */
function changedIn(code: string, n: SyntaxNode): Set<string> {
  const out = new Set<string>();
  const walk = (c: SyntaxNode) => {
    if (c.name === "FunctionDefinition" || c.name === "LambdaExpression") return;
    if (c.name === "CallExpression" && c.firstChild?.name === "MemberExpression") {
      const o = ownerOf(c.firstChild);
      if (o) out.add(text(code, o));
    }
    if (c.name === "AssignStatement") {
      for (const k of children(c)) {
        if (k.name === "AssignOp" || k.name === "UpdateOp") break;
        const o = ownerOf(k);
        if (o) out.add(text(code, o));
      }
    }
    for (const k of children(c)) walk(k);
  };
  walk(n);
  return out;
}

function funcOf(n: SyntaxNode): SyntaxNode | null {
  if (n.name === "FunctionDefinition") return n;
  if (n.name === "DecoratedStatement") return n.getChild("FunctionDefinition");
  return null;
}

function paramsOf(code: string, def: SyntaxNode): string[] {
  const list = def.getChild("ParamList");
  if (!list) return [];
  return children(list)
    .filter((c) => c.name === "VariableName")
    .map((c) => text(code, c))
    .filter((p) => p !== "self" && p !== "cls");
}

/** The names a top-level statement assigns: `a = ...`, `a: int = ...`, `a, b = ...`. */
function targets(code: string, n: SyntaxNode): string[] {
  const out: string[] = [];
  for (const c of children(n)) {
    if (c.name === "AssignOp" || c.name === "UpdateOp") break;
    if (c.name === "VariableName") out.push(text(code, c));
    if (c.name === "TupleExpression") out.push(...children(c).filter((x) => x.name === "VariableName").map((x) => text(code, x)));
  }
  return out;
}

/** The value side of a plain `name = value` assignment, or null for anything else. */
function valueOf(code: string, n: SyntaxNode): string | null {
  const kids = children(n);
  const op = kids.findIndex((c) => c.name === "AssignOp");
  if (op < 0 || kids.slice(0, op).filter((c) => c.name === "VariableName").length !== 1 || kids.slice(op + 1).some((c) => c.name === "AssignOp")) return null;
  const v = kids[op + 1];
  return v ? text(code, v) : null;
}

/** Names a top-level statement or block defines, so a later example call may use them. */
function defined(code: string, n: SyntaxNode): string[] {
  const f = funcOf(n);
  if (f) return [text(code, f.getChild("VariableName") ?? f)];
  const cls = n.name === "ClassDefinition" ? n : n.name === "DecoratedStatement" ? n.getChild("ClassDefinition") : null;
  if (cls) return [text(code, cls.getChild("VariableName") ?? cls)];
  if (n.name === "ImportStatement") return children(n).filter((c) => c.name === "VariableName").map((c) => text(code, c));
  if (n.name === "AssignStatement") return targets(code, n);
  return [];
}

/**
 * A module-level variable a function reads, such as a memo dict: the program keeps it. One whose
 * value calls the example's functions is test data, and goes.
 */
function readByDefs(code: string, n: SyntaxNode, top: SyntaxNode[], fns: Map<string, SyntaxNode>): boolean {
  const names = targets(code, n);
  if (!names.length || callsIn(code, n, new Set(fns.keys())).length) return false;
  const reads = (def: SyntaxNode): boolean => {
    let hit = false;
    const walk = (c: SyntaxNode) => {
      if (hit) return;
      if (c.name === "VariableName" && names.includes(text(code, c))) hit = true;
      for (const k of children(c)) walk(k);
    };
    const body = def.getChild("Body");
    if (body) walk(body);
    return hit;
  };
  return top.some((t) => {
    const f = funcOf(t);
    return !!f && reads(f) && !assignsLocally(code, f, names);
  });
}

/** True when the function assigns one of `names` itself, so its reads are of a local. */
function assignsLocally(code: string, def: SyntaxNode, names: string[]): boolean {
  let local = paramsOf(code, def).some((p) => names.includes(p));
  const walk = (c: SyntaxNode) => {
    if (local || c.name === "FunctionDefinition" && c !== def) return;
    if (c.name === "AssignStatement" && targets(code, c).some((t) => names.includes(t))) local = true;
    if (c.name === "ForStatement") {
      const kids = children(c);
      const end = kids.findIndex((k) => k.name === "in");
      if (kids.slice(0, end < 0 ? 0 : end).some((k) => k.name === "VariableName" && names.includes(text(code, k)))) local = true;
    }
    for (const k of children(c)) walk(k);
  };
  walk(def);
  return local;
}

/** Every call to `fns` inside `n`, outermost first. */
function callsIn(code: string, n: SyntaxNode, fns: Set<string>): { fn: string; args: SyntaxNode }[] {
  const out: { fn: string; args: SyntaxNode }[] = [];
  const walk = (c: SyntaxNode) => {
    if (c.name === "CallExpression") {
      const callee = c.firstChild;
      const args = c.getChild("ArgList");
      if (callee?.name === "VariableName" && args && fns.has(text(code, callee))) out.push({ fn: text(code, callee), args });
    }
    for (const k of children(c)) walk(k);
  };
  walk(n);
  return out;
}

/** Free variable names in an argument list: names it reads that nothing defines. */
function freeNames(args: string, known: Set<string>): string[] {
  const tree = parser.parse(`_(${args})`);
  const out = new Set<string>();
  tree.iterate({
    enter: (c) => {
      if (c.name === "LambdaExpression" || c.name === "ArrayComprehensionExpression" || c.name === "DictionaryComprehensionExpression" || c.name === "SetComprehensionExpression" || c.name === "ComprehensionExpression") return false;
      if (c.name !== "VariableName" || isKeyword(c)) return undefined;
      const name = `_(${args})`.slice(c.from, c.to);
      if (name !== "_" && !known.has(name) && !BUILTINS.has(name) && !["True", "False", "None"].includes(name)) out.add(name);
      return undefined;
    },
  });
  return [...out];
}

/**
 * Replaces each variable named in `values` with its value. Null when one is used twice, since
 * two copies of a value are two objects where the example passed one, such as a tree and a node in it.
 */
function inline(args: string, values: Map<string, string>): string | null {
  let out = args;
  for (let pass = 0; pass < 3; pass++) {
    const src = `_(${out})`;
    const spots: { from: number; to: number; v: string }[] = [];
    parser.parse(src).iterate({
      enter: (c) => {
        if (c.name !== "VariableName" || isKeyword(c)) return;
        const parent = c.node.parent?.name;
        if (parent === "MemberExpression" && c.node.prevSibling?.name === ".") return;
        const v = values.get(src.slice(c.from, c.to));
        if (v !== undefined) spots.push({ from: c.from, to: c.to, v });
      },
    });
    if (!spots.length) break;
    if (new Set(spots.map((x) => src.slice(x.from, x.to))).size < spots.length) return null;
    let next = src;
    for (const s of spots.reverse()) next = next.slice(0, s.from) + s.v + next.slice(s.to);
    out = next.slice(2, -1);
  }
  return out;
}

export interface PlanOptions {
  /** Code that runs first, a note's earlier blocks: names it defines count as defined. */
  before?: string[] | undefined;
  /** Calls to offer first, such as `two_sum([3, 3], 6)` from a failing test. */
  seeds?: string[] | undefined;
  /** Keep every line of `code`, as the workspace does with the learner's whole solution. */
  whole?: boolean | undefined;
}

/** The function and argument list of a call written as code, or null when it isn't one call. */
export function splitCall(call: string): { fn: string; args: string } | null {
  const src = call.trim();
  const stmt = parser.parse(src).topNode.firstChild;
  const c = stmt?.firstChild;
  const callee = c?.firstChild;
  const args = c?.getChild("ArgList");
  if (stmt?.name !== "ExpressionStatement" || c?.name !== "CallExpression" || c.to !== src.length || callee?.name !== "VariableName" || !args) return null;
  return { fn: text(src, callee), args: oneLine(src.slice(args.from + 1, args.to - 1)) };
}

/**
 * What the learner can run their own input through, or null when the code calls none of its own
 * functions at the top level and no seed names one.
 */
export function ownPlan(code: string, opts: PlanOptions = {}): OwnPlan | null {
  const before = opts.before ?? [];
  const tree = parser.parse(code);
  const top = children(tree.topNode);
  const fnDefs = new Map<string, SyntaxNode>();
  for (const n of top) {
    const f = funcOf(n);
    const name = f?.getChild("VariableName");
    if (f && name) fnDefs.set(text(code, name), f);
  }
  if (!fnDefs.size) return null;

  const known = new Set<string>();
  for (const b of before) for (const n of children(parser.parse(b).topNode)) for (const d of defined(b, n)) known.add(d);
  const keep: SyntaxNode[] = [];
  for (const n of top) {
    const kind = n.name;
    const isDef = funcOf(n) || kind === "ClassDefinition" || (kind === "DecoratedStatement" && n.getChild("ClassDefinition")) || kind === "ImportStatement";
    const isConst = kind === "AssignStatement" && targets(code, n).every((t) => CONST.test(t)) && targets(code, n).length > 0;
    if (opts.whole || isDef || isConst || (kind === "AssignStatement" && readByDefs(code, n, top, fnDefs))) {
      keep.push(n);
      for (const d of defined(code, n)) known.add(d);
    }
  }

  // A kept variable keeps what builds it: the names its value reads, and the top-level statements
  // that fill it in, such as a loop that adds a graph's edges. Statements that call the example's
  // functions are the example itself, so they stay out.
  const fnNames = new Set(fnDefs.keys());
  const vars = () => new Set(keep.filter((n) => n.name === "AssignStatement").flatMap((n) => targets(code, n)).filter((t) => !CONST.test(t)));
  for (let grew = !opts.whole; grew; ) {
    grew = false;
    const free = new Set(keep.filter((n) => !funcOf(n) && n.name !== "ClassDefinition" && n.name !== "DecoratedStatement").flatMap((n) => freeIn(code, n, known)));
    const kept = vars();
    for (const n of top) {
      if (keep.includes(n) || funcOf(n) || n.name === "Comment" || callsIn(code, n, fnNames).length) continue;
      const builds = n.name === "AssignStatement" && targets(code, n).some((t) => free.has(t));
      const fills = [...changedIn(code, n)].some((x) => kept.has(x)) && !(n.name === "AssignStatement" && targets(code, n).some((t) => kept.has(t)));
      if (builds || fills) {
        keep.push(n);
        for (const d of defined(code, n)) known.add(d);
        grew = true;
      }
    }
  }
  keep.sort((a, b) => a.from - b.from);
  // A kept statement that still reads an undefined name would fail every run.
  if (!opts.whole && keep.some((n) => !funcOf(n) && n.name !== "ClassDefinition" && n.name !== "DecoratedStatement" && freeIn(code, n, known).length)) return null;

  // Walk the example's other statements in order: what each assigns, and what each call passes.
  const values = new Map<string, string>();
  const found = new Map<string, string[]>();
  const counts = new Map<string, number>();
  const names = new Set(fnDefs.keys());
  for (const seed of opts.seeds ?? []) {
    const c = splitCall(seed);
    if (!c || !names.has(c.fn) || c.args.length > MAX_ARGS) continue;
    // A seed outranks the code's own calls.
    counts.set(c.fn, (counts.get(c.fn) ?? 0) + 1000);
    const list = found.get(c.fn) ?? [];
    if (!list.includes(c.args)) found.set(c.fn, [...list, c.args]);
  }
  for (const n of top) {
    if (keep.includes(n) || n.name === "Comment") continue;
    for (const { fn, args } of callsIn(code, n, names)) {
      counts.set(fn, (counts.get(fn) ?? 0) + 1);
      const raw = code.slice(args.from + 1, args.to - 1);
      const inlined = inline(raw, values);
      if (inlined === null) continue;
      const seed = oneLine(inlined);
      if (seed.length > MAX_ARGS || freeNames(seed, known).length) continue;
      const list = found.get(fn) ?? [];
      if (!list.includes(seed)) found.set(fn, [...list, seed]);
    }
    // `nums.append(3)` or `nums[0] = 9` changes a value in place, so its recorded text is stale.
    for (const x of changedIn(code, n)) if (n.name !== "AssignStatement" || !targets(code, n).includes(x)) values.delete(x);
    if (n.name === "AssignStatement") {
      const v = valueOf(code, n);
      const [t] = targets(code, n);
      const inlined = v === null ? null : inline(v, values);
      if (inlined !== null && t) values.set(t, oneLine(inlined));
      else for (const x of targets(code, n)) values.delete(x);
    }
  }
  const order = [...fnDefs.keys()];
  const fns = [...counts.keys()]
    .filter((name) => (found.get(name) ?? []).length || !paramsOf(code, fnDefs.get(name) as SyntaxNode).length)
    .sort((a, b) => (counts.get(b) ?? 0) - (counts.get(a) ?? 0) || order.indexOf(b) - order.indexOf(a))
    .map((name) => ({ name, params: paramsOf(code, fnDefs.get(name) as SyntaxNode), examples: (found.get(name) ?? []).slice(0, MAX_EXAMPLES) }));
  if (!fns.length) return null;
  const defs = opts.whole ? code.replace(/\s+$/, "") : keep.map((n) => text(code, n).replace(/\s+$/, "")).join("\n\n\n");
  return { fns, defs };
}

/** Why `args` can't be an argument list, or null when it can. */
export function argsProblem(args: string): string | null {
  if (args.length > MAX_ARGS) return `Keep the input under ${MAX_ARGS} characters, so the run stays short enough to step through`;
  const src = `_(${args})`;
  const tree = parser.parse(src);
  let bad = false;
  tree.iterate({
    enter: (c) => {
      if (c.type.isError) bad = true;
    },
  });
  const stmts = children(tree.topNode);
  const call = stmts[0]?.firstChild;
  // `1)(2` also parses as a call, of `_(1)`: the callee must be `_` itself.
  const callee = call?.firstChild;
  const list = call?.getChild("ArgList");
  const whole = stmts.length === 1 && stmts[0]?.name === "ExpressionStatement" && call?.name === "CallExpression" && call.to === src.length && callee?.name === "VariableName" && callee.to === 1 && list?.from === 1 && list.to === src.length;
  if (bad || !whole) return unbalanced(args) ?? "That isn't valid Python yet. Check the commas between the values";
  return null;
}

/** A plain reason for a bracket or quote that doesn't close. */
function unbalanced(args: string): string | null {
  const pairs: Record<string, string> = { "(": ")", "[": "]", "{": "}" };
  const stack: string[] = [];
  let quote: string | null = null;
  for (let i = 0; i < args.length; i++) {
    const ch = args[i] as string;
    if (quote) {
      if (ch === "\\") i++;
      else if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") quote = ch;
    else if (pairs[ch]) stack.push(pairs[ch] as string);
    else if (ch === ")" || ch === "]" || ch === "}") {
      if (stack.pop() !== ch) return `There's a \`${ch}\` without a matching opening bracket`;
    }
  }
  if (quote) return `A string starts with \`${quote}\` but never ends`;
  const open = stack.pop();
  return open ? `A bracket is still open. Add a \`${open}\` to close it` : null;
}

/** The program that runs `fn` on `args` after the example's definitions. */
export function ownProgram(plan: OwnPlan, fn: string, args: string): string {
  return `${plan.defs ? `${plan.defs}\n\n\n` : ""}result = ${fn}(${args.trim()})\n`;
}

/**
 * Calls a test file makes to the functions `code` defines, as code, when their arguments are
 * plain values: `two_sum([3, 3], 6)`. Calls that build their input from variables are left out.
 */
export function testCalls(test: string, code: string): string[] {
  const names = new Set<string>();
  for (const n of children(parser.parse(code).topNode)) {
    const name = funcOf(n)?.getChild("VariableName");
    if (name) names.add(text(code, name));
  }
  const out: string[] = [];
  for (const { fn, args } of callsIn(test, parser.parse(test).topNode, names)) {
    const a = oneLine(test.slice(args.from + 1, args.to - 1));
    const call = `${fn}(${a})`;
    if (a.length > MAX_ARGS || a.includes("...") || freeNames(a, names).length || out.includes(call)) continue;
    out.push(call);
  }
  return out;
}
