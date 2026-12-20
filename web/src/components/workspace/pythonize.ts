// LeetCode writes class signatures and example calls in Java (`void set(String key, int t)`,
// `timeMap.set("foo", 1);`). This rewrites them as the problem's own Python: names, parameters
// and types come from starter.py when it defines them, else from a Java-to-Python type map.

interface Method {
  params: string[];
  returns: string;
}

interface Starter {
  methods: Map<string, Method>;
  classes: Map<string, string[]>;
  /** The class the problem asks for: the last one with a method besides `__init__`. */
  design: string | null;
  /** Every method and parameter name, to rename camelCase mentions of them. */
  names: Set<string>;
}

export const snake = (s: string) =>
  s
    .replace(/([A-Z]+)([A-Z][a-z])/g, "$1_$2")
    .replace(/([a-z0-9])([A-Z])/g, "$1_$2")
    .toLowerCase();

/** Commas outside any bracket, Java's <> included. */
function splitTop(s: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let cur = "";
  for (const ch of s) {
    if ("([{<".includes(ch)) depth++;
    else if (")]}>".includes(ch)) depth--;
    if (ch === "," && depth === 0) {
      out.push(cur);
      cur = "";
    } else cur += ch;
  }
  out.push(cur);
  return out.map((p) => p.trim()).filter(Boolean);
}

const DEF = /^([ \t]*)def\s+(\w+)\s*\(([\s\S]*?)\)\s*(?:->\s*([^:\n]+?))?\s*:[ \t]*(?:#.*)?$/gm;

export function parseStarter(src: string): Starter {
  const classes = [...src.matchAll(/^class\s+(\w+)/gm)].map((m) => ({ name: m[1] ?? "", at: m.index }));
  const s: Starter = { methods: new Map(), classes: new Map(), design: null, names: new Set() };
  const busy = new Set<string>();
  for (const m of src.matchAll(DEF)) {
    const [, indent = "", name = "", raw = "", returns = ""] = m;
    const params = splitTop(raw)
      .filter((p) => p !== "self" && p !== "/" && !p.startsWith("*"))
      .map((p) => p.replace(/\s+/g, " ").replace(/:\s*(["'])(.+?)\1/, ": $2"));
    for (const p of params) s.names.add(p.split(/[:=]/)[0]?.trim() ?? "");
    const cls = indent ? classes.filter((c) => c.at < m.index).at(-1)?.name : undefined;
    if (cls && name === "__init__") s.classes.set(cls, params);
    else if (!name.startsWith("__")) {
      s.methods.set(name, { params, returns: returns.trim() });
      s.names.add(name);
      if (cls) busy.add(cls);
    }
  }
  s.design = [...s.classes.keys()].filter((c) => busy.has(c)).at(-1) ?? null;
  return s;
}

const PRIMS: Record<string, string> = {
  int: "int", long: "int", short: "int", byte: "int", Integer: "int", Long: "int",
  double: "float", float: "float", Double: "float", Float: "float",
  boolean: "bool", bool: "bool", Boolean: "bool",
  String: "str", string: "str", char: "str", Character: "str",
  void: "None",
};
const GENERICS: Record<string, string> = { List: "list", ArrayList: "list", LinkedList: "list", Set: "set", HashSet: "set", Map: "dict", HashMap: "dict" };
const JAVA_TYPE = /^(?:void|int|long|short|byte|double|float|boolean|bool|char|string|[A-Z]\w*(?:<.+>)?)(?:\[\])*$/;

export function pyType(t: string): string {
  t = t.trim();
  if (t.endsWith("[]")) return `list[${pyType(t.slice(0, -2))}]`;
  const g = /^(\w+)<(.+)>$/.exec(t);
  if (g) return `${GENERICS[g[1] ?? ""] ?? g[1]}[${splitTop(g[2] ?? "").map(pyType).join(", ")}]`;
  return PRIMS[t] ?? t;
}

/** The starter's class for a LeetCode class name; LeetCode calls some design classes `Solution`. */
const ownClass = (name: string, s: Starter) => (s.classes.has(name) ? name : name === "Solution" ? s.design : null);

const SIG = /^(?:([A-Za-z][\w<>,[\] ]*?)\s+)?([A-Za-z_]\w*)\s*\(([^()]*)\)$/;
const PARAM = /^(?:(.+?)\s+)?([A-Za-z_]\w*)$/;

/** `void set(String key, int t)` as Python, or null when the code is not a Java signature. */
export function pySignature(code: string, s: Starter): string | null {
  const m = SIG.exec(code.trim());
  if (!m) return null;
  const [, ret, name = ""] = m;
  if (ret !== undefined && !JAVA_TYPE.test(ret)) return null;
  const params: { type: string | undefined; name: string }[] = [];
  for (const p of splitTop(m[3] ?? "")) {
    const pm = PARAM.exec(p);
    if (!pm || (pm[1] !== undefined && !JAVA_TYPE.test(pm[1]))) return null;
    params.push({ type: pm[1], name: pm[2] ?? "" });
  }
  const typed = params.some((p) => p.type);
  const fallback = params.map((p) => (p.type ? `${snake(p.name)}: ${pyType(p.type)}` : snake(p.name))).join(", ");
  if (ret === undefined && /^[A-Z]/.test(name)) {
    const cls = ownClass(name, s);
    if (cls) return `${cls}(${(s.classes.get(cls) ?? []).join(", ")})`;
    return typed ? `${name}(${fallback})` : null;
  }
  const own = s.methods.get(snake(name));
  if (own && (ret !== undefined || typed)) return `${snake(name)}(${own.params.join(", ")})${own.returns ? ` -> ${own.returns}` : ""}`;
  if (ret === undefined && !typed) return null;
  return `${snake(name)}(${fallback})${ret !== undefined ? ` -> ${pyType(ret)}` : ""}`;
}

/** The code part and the `//` comment of a line, split outside string literals. */
function splitComment(line: string): [string, string | null] {
  let quote = "";
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (quote) {
      if (c === "\\") i++;
      else if (c === quote) quote = "";
    } else if (c === '"' || c === "'") quote = c;
    else if (c === "/" && line[i + 1] === "/") return [line.slice(0, i), line.slice(i + 2).trim()];
  }
  return [line, null];
}

const pyWords = (s: string) =>
  s.replace(/("(?:[^"\\]|\\.)*")|\b(true|false|null)\b/g, (m, str: string | undefined, w: string) => str ?? { true: "True", false: "False", null: "None" }[w] ?? m);

const pyArgs = (s: string) => pyWords(s.replace(/new\s+\w+(?:\[\])+\s*\{([^}]*)\}/g, "[$1]"));

/** `TimeMap timeMap = new TimeMap();` or `timeMap.get("foo", 1); // "bar"` as Python, else null. */
export function pyStatement(line: string, s: Starter, vars: Map<string, string>): string | null {
  const [code, comment] = splitComment(line.trim());
  const c = code.trim().replace(/;$/, "").trim();
  if (!code.trim().endsWith(";")) return null;
  let out: string;
  const decl = /^(?:[A-Z][\w<>,[\] ]*?\s+)?(\w+)\s*=\s*new\s+(\w+)\s*\((.*)\)$/.exec(c);
  const call = /^(\w+)\.(\w+)\((.*)\)$/.exec(c);
  if (decl) {
    const [, v = "", cls = "", args = ""] = decl;
    const py = v.toLowerCase() === cls.toLowerCase() ? snake(cls) : snake(v);
    vars.set(v, py);
    const own = ownClass(cls, s) ?? cls;
    out = `${py} = ${own}(${pyArgs(args)})`;
  } else if (call) {
    const [, v = "", method = "", args = ""] = call;
    out = `${vars.get(v) ?? snake(v)}.${snake(method)}(${pyArgs(args)})`;
  } else return null;
  return comment ? `${out}  # ${pyWords(comment)}` : out;
}

const renameIn = (code: string, s: Starter) => code.replace(/\b[a-z][a-z0-9]*(?:[A-Z][a-z0-9]*)+\b/g, (w) => (s.names.has(snake(w)) ? snake(w) : w));

// Code spans hold signatures and names; a design example's Input lists its calls as strings ("pushFront").
const pyLine = (line: string, s: Starter) =>
  line
    .replace(/`([^`\n]+)`/g, (_, code: string) => `\`${pySignature(code, s) ?? renameIn(code, s)}\``)
    .replace(/"([a-z][a-z0-9]*(?:[A-Z][a-z0-9]*)+)"/g, (m, w: string) => (s.methods.has(snake(w)) ? `"${snake(w)}"` : m));

/** The statement's markdown with its Java signatures, example calls and camelCase names in Python. */
export function pythonize(markdown: string, starter: string): string {
  const s = parseStarter(starter);
  const vars = new Map<string, string>();
  return markdown
    .split(/(```[\s\S]*?```)/)
    .map((part, i) =>
      i % 2
        ? part
        : part
            .split("\n")
            .map((line) => pyStatement(line, s, vars) ?? pyLine(line, s))
            .join("\n"),
    )
    .join("");
}
