// What a problem asks for, read from its Python starter: the functions, the design classes and
// the node classes, with their types. Other languages generate their starter code and their
// test bridge from this, so the Python tests can grade an answer in any language.

export type Ty =
  | { k: "int" }
  | { k: "float" }
  | { k: "bool" }
  | { k: "str" }
  | { k: "none" }
  | { k: "list"; of: Ty }
  | { k: "opt"; of: Ty }
  | { k: "node"; name: string };

export interface Param {
  name: string;
  ty: Ty;
  /** The Python default, as written; null when the parameter is required. */
  def: string | null;
}

export interface Fn {
  name: string;
  params: Param[];
  ret: Ty;
}

/** A class the learner writes (LRUCache): a constructor and methods. */
export interface Design {
  name: string;
  init: Param[];
  methods: Fn[];
}

/** A class the problem hands over with only fields (ListNode, Node): built from `__init__`. */
export interface NodeClass {
  name: string;
  fields: Param[];
}

export interface Spec {
  functions: Fn[];
  designs: Design[];
  nodes: NodeClass[];
  /** The `# Problem N:` number, for the starter comment. */
  number: number | null;
  /** Why only Python can run this problem, or null when every language can. */
  pythonOnly: string | null;
}

/** The node classes in `curriculum/_lib`, which starters import instead of defining. */
export const LIB_NODES: NodeClass[] = [
  {
    name: "ListNode",
    fields: [
      { name: "val", ty: { k: "int" }, def: "0" },
      { name: "next", ty: { k: "opt", of: { k: "node", name: "ListNode" } }, def: "None" },
    ],
  },
  {
    name: "TreeNode",
    fields: [
      { name: "val", ty: { k: "int" }, def: null },
      { name: "left", ty: { k: "opt", of: { k: "node", name: "TreeNode" } }, def: "None" },
      { name: "right", ty: { k: "opt", of: { k: "node", name: "TreeNode" } }, def: "None" },
    ],
  },
];

/** Fields a problem has the learner set on a library node that the Python class leaves out. */
const EXTRA_FIELDS: { title: RegExp; node: string; field: Param }[] = [
  {
    title: /Next Right Pointers/,
    node: "TreeNode",
    field: { name: "next", ty: { k: "opt", of: { k: "node", name: "TreeNode" } }, def: "None" },
  },
];

class Unsupported extends Error {}

/** Commas outside brackets. */
function splitTop(s: string, sep = ","): string[] {
  const out: string[] = [];
  let depth = 0;
  let cur = "";
  for (const ch of s) {
    if ("([{".includes(ch)) depth++;
    else if (")]}".includes(ch)) depth--;
    if (ch === sep && depth === 0) {
      out.push(cur);
      cur = "";
    } else cur += ch;
  }
  out.push(cur);
  return out.map((p) => p.trim()).filter(Boolean);
}

export function parseType(raw: string, nodes: Set<string>): Ty {
  let s = raw.trim();
  if (/^(['"]).*\1$/.test(s)) s = s.slice(1, -1).trim();
  const union = splitTop(s, "|");
  if (union.length > 1) {
    const rest = union.filter((u) => u !== "None");
    if (rest.length !== 1 || rest.length === union.length) throw new Unsupported(`type ${s}`);
    return { k: "opt", of: parseType(rest[0]!, nodes) };
  }
  const opt = /^Optional\[(.*)\]$/.exec(s);
  if (opt) return { k: "opt", of: parseType(opt[1]!, nodes) };
  const list = /^(?:list|List)\[(.*)\]$/.exec(s);
  if (list) return { k: "list", of: parseType(list[1]!, nodes) };
  if (s === "int" || s === "float" || s === "bool" || s === "str") return { k: s };
  if (s === "None") return { k: "none" };
  if (nodes.has(s)) return { k: "node", name: s };
  throw new Unsupported(`type ${s}`);
}

interface RawDef {
  name: string;
  params: string;
  ret: string;
  body: string;
}

/** `def` blocks at one indentation, with their parameter text, return annotation and body. */
function defs(lines: string[], indent: string): RawDef[] {
  const out: RawDef[] = [];
  const re = new RegExp(`^${indent}def\\s+(\\w+)\\s*\\(`);
  for (let i = 0; i < lines.length; i++) {
    const m = re.exec(lines[i]!);
    if (!m) continue;
    let head = lines[i]!.slice(m[0].length);
    let depth = 1;
    let j = i;
    let params = "";
    let rest = "";
    for (;;) {
      let k = 0;
      for (; k < head.length && depth > 0; k++) {
        if (head[k] === "(") depth++;
        else if (head[k] === ")") depth--;
      }
      if (depth > 0) {
        params += head + "\n";
        j++;
        if (j >= lines.length) throw new Unsupported("unclosed signature");
        head = lines[j]!;
        continue;
      }
      params += head.slice(0, k - 1);
      rest = head.slice(k);
      break;
    }
    const ret = /^\s*(?:->\s*(.*?))?\s*:\s*(#.*)?$/.exec(rest);
    if (!ret) throw new Unsupported(`signature of ${m[1]}`);
    const bodyLines: string[] = [];
    for (let b = j + 1; b < lines.length; b++) {
      const l = lines[b]!;
      if (l.trim() && !l.startsWith(indent + " ") && !l.startsWith(indent + "\t")) break;
      bodyLines.push(l);
    }
    out.push({ name: m[1]!, params, ret: ret[1] ?? "", body: bodyLines.join("\n") });
    i = j;
  }
  return out;
}

function params(text: string, nodes: Set<string>, method: boolean): Param[] {
  const out: Param[] = [];
  for (const p of splitTop(text.replace(/#.*$/gm, ""))) {
    if (p === "/" || p === "*") continue;
    if (p.startsWith("*")) throw new Unsupported("variadic parameters");
    const eq = splitTop(p, "=");
    const [name, ...ann] = eq[0]!.split(":");
    const n = name!.trim();
    if (method && n === "self" && !out.length) continue;
    if (!ann.length) throw new Unsupported(`untyped parameter ${n}`);
    out.push({ name: n, ty: parseType(ann.join(":"), nodes), def: eq[1] ?? null });
  }
  return out;
}

function fn(d: RawDef, nodes: Set<string>, method: boolean): Fn {
  return { name: d.name, params: params(d.params, nodes, method), ret: d.ret ? parseType(d.ret, nodes) : { k: "none" } };
}

/** Top-level `class` blocks: name and body lines. */
function classes(lines: string[]): { name: string; body: string[] }[] {
  const out: { name: string; body: string[] }[] = [];
  for (let i = 0; i < lines.length; i++) {
    const m = /^class\s+(\w+)\s*(\(.*\))?\s*:/.exec(lines[i]!);
    if (!m) continue;
    const body: string[] = [];
    let j = i + 1;
    for (; j < lines.length; j++) {
      const l = lines[j]!;
      if (l.trim() && !/^\s/.test(l)) break;
      body.push(l);
    }
    out.push({ name: m[1]!, body });
    i = j - 1;
  }
  return out;
}

export function parseSpec(starter: string): Spec {
  const lines = starter.split("\n");
  const num = /#\s*Problem\s+(\d+)/.exec(starter);
  const spec: Spec = { functions: [], designs: [], nodes: [], number: num ? Number(num[1]) : null, pythonOnly: null };
  try {
    const cls = classes(lines);
    const nodeNames = new Set<string>();
    if (/^from list_node import .*\bListNode\b/m.test(starter)) nodeNames.add("ListNode");
    if (/^from tree_node import .*\bTreeNode\b/m.test(starter)) nodeNames.add("TreeNode");
    // A class whose only method is `__init__` and which asks for no code is data the problem hands over.
    const kinds = cls.map((c) => {
      const methods = defs(c.body, "    ");
      const stub = /raise NotImplementedError/.test(c.body.join("\n"));
      const kind = stub ? "design" : methods.length === 1 && methods[0]!.name === "__init__" ? "node" : "interface";
      if (kind === "node") nodeNames.add(c.name);
      return { ...c, methods, kind };
    });
    for (const n of LIB_NODES) if (nodeNames.has(n.name) && !cls.some((c) => c.name === n.name)) spec.nodes.push(n);
    for (const c of kinds) {
      if (c.kind === "interface") throw new Unsupported(`${c.name} is an interface the tests provide`);
      const init = c.methods.find((m) => m.name === "__init__");
      if (c.kind === "node") {
        spec.nodes.push({ name: c.name, fields: init ? params(init.params, nodeNames, true) : [] });
        continue;
      }
      spec.designs.push({
        name: c.name,
        init: init ? params(init.params, nodeNames, true) : [],
        methods: c.methods.filter((m) => m.name !== "__init__").map((m) => fn(m, nodeNames, true)),
      });
    }
    for (const x of EXTRA_FIELDS) {
      const i = spec.nodes.findIndex((n) => n.name === x.node);
      if (i >= 0 && x.title.test(starter)) spec.nodes[i] = { ...spec.nodes[i]!, fields: [...spec.nodes[i]!.fields, x.field] };
    }
    spec.functions = defs(lines, "").map((d) => fn(d, nodeNames, false));
    if (!spec.functions.length && !spec.designs.length) throw new Unsupported("nothing to write");
  } catch (e) {
    if (!(e instanceof Unsupported)) throw e;
    return { functions: [], designs: [], nodes: [], number: spec.number, pythonOnly: e.message };
  }
  return spec;
}

/** `two_sum` to `twoSum`. */
export function camel(name: string): string {
  return name.replace(/_+([a-z0-9])/g, (_, c: string) => c.toUpperCase());
}
