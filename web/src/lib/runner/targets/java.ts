// The learner's Java, compiled to WebAssembly in the runner worker by TeaVM's javac (the npm
// package @browserrun/java, loaded from the CDN on first use and checked against its hashes)
// and called by the Python tests through `bridge.py`. Myleet.java reads the bridge's JSON into
// the types the learner's code takes; this file generates the node classes and MyleetMain,
// which reads one call's arguments and hands Myleet.java the call to make.

import type { Design, Fn, NodeClass, Param, Spec, Ty } from "../../langs/spec";
import { isCharGrid, javaName, javaNodeClass, javaType } from "./java-types";
import RUNTIME from "./java/Myleet.java?raw";
import type { BuildProgress } from "../types";
import type { Target } from "./target";

export const JAVA_PACKAGE = "@browserrun/java@0.1.0";
const JAVA_BASE = `https://cdn.jsdelivr.net/npm/${JAVA_PACKAGE}/`;

// The package is one person's, so the compiler runs only if it is the build that was reviewed.
const FILES = {
  "compiler.wasm": "a79245353ac623df4fde5740bb2bedacedc9c98544253f01aa4b63268f9cb8ba",
  "compile-classlib-teavm.bin": "4ed72de9e6ea1b58adfaa1b75c30379d7bccde71c529f795df383d62045367d9",
  "runtime-classlib-teavm.bin": "e62ab99ce291a3379abc0756a1e80f4796f00c60fee655e488b82e37b469d5b7",
  "compiler.wasm-runtime.js": "75b2b94394f162c384d42d540836375cdbb0207e6e5605b92a18ce56eb158741",
} as const;

/** Every java.util name, so the learner's code needs no imports, as on LeetCode. */
const IMPORTS = "import java.util.*; import java.util.function.*; import java.util.stream.*; ";

/** How the harness reads one value of type `t` from the parser `p`. */
function read(t: Ty, p: string, char: boolean, field: boolean, depth = 0): string {
  const fn = (of: Ty) => {
    const q = `p${depth}`;
    return `${q} -> ${read(of, q, char, field, depth + 1)}`;
  };
  switch (t.k) {
    case "int":
      return `Myleet.i(${p})`;
    case "float":
      return `Myleet.d(${p})`;
    case "bool":
      return `Myleet.b(${p})`;
    case "str":
      return char ? `Myleet.c(${p})` : `Myleet.s(${p})`;
    case "none":
      return `null`;
    case "node":
      return `(${t.name}) Myleet.node(${p}, ${nodeIndex(t.name)})`;
    case "opt":
      if (t.of.k === "int") return `Myleet.oi(${p})`;
      if (t.of.k === "float") return `Myleet.od(${p})`;
      if (t.of.k === "bool") return `Myleet.ob(${p})`;
      return read(t.of, p, char, field, depth);
    case "list":
      if (field) return `Myleet.list(${p}, ${fn(t.of)})`;
      if (t.of.k === "int") return `Myleet.ia(${p})`;
      if (t.of.k === "float") return `Myleet.da(${p})`;
      if (t.of.k === "bool") return `Myleet.ba(${p})`;
      if (t.of.k === "str") return char ? `Myleet.ca(${p})` : `Myleet.sa(${p})`;
      return `Myleet.arr(${p}, ${javaType(t, char)}::new, ${fn(t.of)})`;
  }
}

let NODE_NAMES: string[] = [];
const nodeIndex = (name: string) => NODE_NAMES.indexOf(name);

/** Whether a field still holds what `snap` copied, without boxing it again. */
function sameField(t: Ty, v: string, was: string): string {
  if (t.k === "int") return `${v} == (Integer) ${was}`;
  if (t.k === "float") return `Double.compare(${v}, (Double) ${was}) == 0`;
  if (t.k === "bool") return `${v} == (Boolean) ${was}`;
  if (t.k === "node" || (t.k === "opt" && t.of.k === "node")) return `${v} == ${was}`;
  // A list can change in place, so a tree with one never counts as unchanged.
  if (t.k === "list" || (t.k === "opt" && t.of.k === "list")) return "false";
  return `java.util.Objects.equals(${v}, ${was})`;
}

function nodeType(n: NodeClass): string {
  const reads = n.fields.map((f) => `        if (f.equals("${f.name}")) { n.${f.name} = ${read(f.ty, "P", false, true)}; return true; }`);
  const writes = n.fields.map((f) => `        W.key("${f.name}"); W.any(n.${f.name});`);
  const snaps = n.fields.map((f, i) => `        s[at + ${i}] = n.${f.name};`);
  const same = n.fields.map((f, i) => sameField(f.ty, `n.${f.name}`, `s[at + ${i}]`)).join(" && ") || "true";
  return [
    "    new Myleet.NodeType() {",
    `      public String name() { return "${n.name}"; }`,
    `      public Object make() { return new ${n.name}(); }`,
    `      public boolean is(Object o) { return o instanceof ${n.name}; }`,
    "      public boolean read(Object o, String f, Myleet.Parser P) {",
    `        ${n.name} n = (${n.name}) o;`,
    ...reads,
    "        return false;",
    "      }",
    "      public void write(Myleet.Writer W, Object o) {",
    `        ${n.name} n = (${n.name}) o;`,
    ...writes,
    "      }",
    "      public void snap(Object o, Object[] s, int at) {",
    `        ${n.name} n = (${n.name}) o;`,
    ...snaps,
    "      }",
    "      public boolean same(Object o, Object[] s, int at) {",
    `        ${n.name} n = (${n.name}) o;`,
    `        return ${same};`,
    "      }",
    `      public int fields() { return ${n.fields.length}; }`,
    "    },",
  ].join("\n");
}

const deep = (t: Ty): boolean => t.k === "list" || t.k === "node" || (t.k === "opt" && deep(t.of));
const kept = (t: Ty): boolean => t.k === "list" || (t.k === "opt" && t.of.k === "list");

type Wide = "long" | "double" | null;

const ints = (t: Ty): boolean => t.k === "int" || ((t.k === "list" || t.k === "opt") && ints(t.of));

/** The parameter types of the learner's one declaration of `name` that takes `count` parameters. */
export function declaredTypes(code: string, name: string, count: number): string[] | null {
  const found: string[][] = [];
  for (const m of code.matchAll(new RegExp(`\\b${name}\\s*\\(([^()]*)\\)\\s*(?:throws\\s+[\\w.,\\s]+)?\\{`, "g"))) {
    const types: string[] = [];
    let depth = 0;
    let at = 0;
    const text = m[1] + ",";
    for (let k = 0; k < text.length; k++) {
      const ch = text[k];
      if (ch === "<") depth++;
      else if (ch === ">") depth--;
      else if (ch === "," && depth === 0) {
        const p = text.slice(at, k).replace(/@\w+/g, "").replace(/\bfinal\b/g, "").trim();
        if (p) types.push(p.replace(/\s*\b\w+$/, ""));
        at = k + 1;
      }
    }
    if (types.length === count) found.push(types);
  }
  return found.length === 1 ? found[0]! : null;
}

/**
 * Where the starter says int but the learner declared long or double, as LeetCode's own Java
 * does for numbers past an int, the harness reads that wider type.
 */
function widths(params: Param[], declared: string[] | null): Wide[] {
  return params.map((p, i) => {
    const d = declared?.[i];
    if (!d || !ints(p.ty)) return null;
    if (/\b(?:long|Long)\b/.test(d)) return "long";
    if (/\b(?:double|Double)\b/.test(d)) return "double";
    return null;
  });
}

function widen(code: string, wide: Wide | undefined): string {
  if (wide === "long") return code.replace(/Myleet\.(o?)i(a?)\(/g, "Myleet.$1l$2(").replace(/\bint\b/g, "long").replace(/\bInteger\b/g, "Long");
  if (wide === "double") return code.replace(/Myleet\.(o?)i(a?)\(/g, "Myleet.$1d$2(").replace(/\bint\b/g, "double").replace(/\bInteger\b/g, "Double");
  return code;
}

/** Reads the call's arguments into a0, a1, ... and hands Myleet the call. */
function call(params: Param[], isNew: boolean, invoke: (args: string) => string, returns: boolean, declared: string[] | null): string[] {
  const lines = [`    Object[] kept = new Object[${params.length}];`];
  const wide = widths(params, declared);
  params.forEach((p, i) => {
    const char = isCharGrid(p);
    const ty = widen(javaType(p.ty, char), wide[i]);
    if (i) lines.push("    P.expect(',');");
    const r = widen(read(p.ty, "q", char, false), wide[i]);
    lines.push(kept(p.ty) ? `    ${ty} a${i} = Myleet.arg(P, "${ty}", q -> ${r}, kept, ${i});` : `    ${ty} a${i} = ${widen(read(p.ty, "P", char, false), wide[i])};`);
  });
  const args = params.map((_, i) => `a${i}`).join(", ");
  const deepArgs = params.map((p, i) => (deep(p.ty) ? `a${i}` : "null")).join(", ");
  const body = returns ? `() -> ${invoke(args)}` : `() -> { ${invoke(args)}; return null; }`;
  return [...lines, "    P.expect(']');", "    if (Myleet.failed()) return;", `    Myleet.prepare(new Object[] {${deepArgs}}, kept, ${isNew}, ${body});`, "    return;"];
}

const returns = (t: Ty) => t.k !== "none";

function callFunction(f: Fn, code: string): string {
  const name = javaName(f.name);
  return [`  if (kind == 0 && name.equals("${f.name}")) {`, "    Solution s = new Solution();", ...call(f.params, false, (a) => `s.${name}(${a})`, returns(f.ret), declaredTypes(code, name, f.params.length)), "  }"].join("\n");
}

function construct(d: Design, code: string): string {
  return [
    `  if (kind == 1 && name.equals("${d.name}")) {`,
    ...call(d.init, true, (a) => `new ${d.name}(${a})`, true, declaredTypes(code, d.name, d.init.length)),
    "  }",
    ...d.methods.map((m) =>
      [
        `  if (kind == 2 && name.equals("${m.name}") && Myleet.handle(handle) instanceof ${d.name}) {`,
        `    ${d.name} o = (${d.name}) Myleet.handle(handle);`,
        ...call(m.params, false, (a) => `o.${javaName(m.name)}(${a})`, returns(m.ret), declaredTypes(code, javaName(m.name), m.params.length)),
        "  }",
      ].join("\n"),
    ),
  ].join("\n");
}

/** The class TeaVM starts from: the exports the runner calls, and this problem's dispatch. */
function harness(spec: Spec, code: string): string {
  NODE_NAMES = spec.nodes.map((n) => n.name);
  return [
    "import org.teavm.jso.JSExport;",
    "import org.teavm.jso.typedarrays.Uint16Array;",
    "",
    "public class MyleetMain {",
    "  static {",
    "    Myleet.types = new Myleet.NodeType[] {",
    ...spec.nodes.map(nodeType),
    "    };",
    "  }",
    "",
    "  static char[] chars(Uint16Array in) {",
    "    char[] c = new char[in.getLength()];",
    "    for (int k = 0; k < c.length; k++) c[k] = (char) in.get(k);",
    "    return c;",
    "  }",
    "",
    "  @JSExport",
    "  public static void prepare(int kind, int handle, Uint16Array in) {",
    "    char[] c = chars(in);",
    "    int z = 0;",
    "    while (z < c.length && c[z] != 0) z++;",
    "    Myleet.begin();",
    "    Myleet.Parser P = new Myleet.Parser(c, Math.min(z + 1, c.length), c.length);",
    "    Myleet.readTable(P);",
    "    if (Myleet.failed()) return;",
    "    P.expect('[');",
    "    dispatch(kind, new String(c, 0, z), handle, P);",
    "  }",
    "",
    "  @JSExport",
    "  public static void go() {",
    "    Myleet.go();",
    "  }",
    "",
    "  @JSExport",
    "  public static String reply() {",
    "    return Myleet.finish();",
    "  }",
    "",
    "  @JSExport",
    "  public static void keep(int key, Uint16Array json) {",
    "    Myleet.keep(key, new String(chars(json)));",
    "  }",
    "",
    "  @JSExport",
    "  public static void forget(int key) {",
    "    Myleet.forget(key);",
    "  }",
    "",
    "  static void dispatch(int kind, String name, int handle, Myleet.Parser P) {",
    ...spec.functions.map((f) => callFunction(f, code)),
    ...spec.designs.map((d) => construct(d, code)),
    '    Myleet.fail("NameError", name + " is not defined. Keep the name from the starter code");',
    "  }",
    "",
    "  public static void main(String[] args) {}",
    "}",
    "",
  ].join("\n");
}

/** The file the learner's code goes in: a public design class has to be in a file of its name. */
export function javaFileName(spec: Spec): string {
  return `${spec.designs[0]?.name ?? "Solution"}.java`;
}

/** TeaVM's Integer, Long and Double have no `sum`, so it comes from Myleet.java instead. */
export function javaSource(code: string): string {
  return IMPORTS + code.replace(/\b(?:Integer|Long|Double)(::|\.)sum\b/g, "Myleet$1sum");
}

/** Every file javac sees for one compile. */
export function javaFiles(code: string, spec: Spec): Record<string, string> {
  const files: Record<string, string> = {
    [javaFileName(spec)]: javaSource(code),
    "Myleet.java": RUNTIME,
    "MyleetMain.java": harness(spec, code),
  };
  for (const n of spec.nodes) files[`${n.name}.java`] = `import java.util.*;\n\n${javaNodeClass(n, "  ")}\n`;
  return files;
}

export interface Diagnostic {
  severity: string;
  fileName: string | null;
  lineNumber: number;
  message: string;
}

const firstLine = (m: string) => m.split("\n")[0]!.trim();

/** The first error javac or TeaVM reported, as the learner should read it. */
export function compileError(diags: Diagnostic[], spec: Spec): string {
  const errors = diags.filter((d) => d.severity.toUpperCase() === "ERROR");
  const own = errors.find((d) => d.fileName === javaFileName(spec));
  if (own) return `CompileError: ${firstLine(own.message)}${own.lineNumber > 0 ? ` (line ${own.lineNumber})` : ""}`;
  const first = errors[0];
  if (!first) return "CompileError: javac failed";
  const msg = firstLine(first.message);
  const wrong = /method (\w+) in class (\w+) cannot be applied to given types/.exec(msg) ?? /constructor (\w+) in class (\w+) cannot be applied/.exec(msg);
  if (wrong) {
    const fn = [...spec.functions, ...spec.designs.flatMap((d) => [{ name: d.name, params: d.init }, ...d.methods])].find((f) => javaName(f.name) === wrong[1]);
    if (fn) return `CompileError: ${wrong[1]} should take ${fn.params.length} parameter${fn.params.length === 1 ? "" : "s"}, like the starter code`;
  }
  const missing = /symbol:\s+(?:method|class) (\w+)/.exec(first.message);
  if (missing) return `CompileError: ${missing[1]} is not defined. Keep the name from the starter code`;
  if (first.fileName === "MyleetMain.java") return `CompileError: ${msg}. Keep the names and parameter types from the starter code`;
  return `CompileError: ${msg}`;
}

interface Compiler {
  setSdk(b: Int8Array): void;
  setTeaVMClasslib(b: Int8Array): void;
  onDiagnostic(f: (d: Diagnostic) => void): void;
  addSourceFile(name: string, text: string): void;
  clearSourceFiles(): void;
  clearOutputFiles(): void;
  compile(): boolean;
  generateWebAssembly(o: { outputName: string; mainClass: string }): boolean;
  getWebAssemblyOutputFile(name: string): Int8Array;
}

interface TeaVM {
  load(bytes: Uint8Array, opts?: object): Promise<{ exports: { createCompiler(): Compiler } }>;
  defaults(imports: Record<string, unknown>, exports: Record<string, unknown>): { supplyExports(e: WebAssembly.Exports): void };
}

type Fetch = (file: string, onBytes: (n: number, total: number) => void) => Promise<Uint8Array>;

async function cdnFetch(file: string, onBytes: (n: number, total: number) => void): Promise<Uint8Array> {
  const res = await fetch(JAVA_BASE + file);
  if (!res.ok || !res.body) throw new Error(`couldn't load ${file} (${res.status})`);
  const total = Number(res.headers.get("content-length")) || 0;
  const parts: Uint8Array[] = [];
  let n = 0;
  for (const reader = res.body.getReader(); ; ) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value);
    n += value.length;
    onBytes(n, total);
  }
  const out = new Uint8Array(n);
  let at = 0;
  for (const p of parts) out.set(p, (at += p.length) - p.length);
  return out;
}

let fetchFile: Fetch = cdnFetch;

/** Tests load the npm package from disk instead of the CDN. */
export function useJavac(read: (file: string) => Promise<Uint8Array>): void {
  fetchFile = async (file) => read(file);
  pkg = undefined;
  javac = undefined;
}

function base64(bytes: Uint8Array): string {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

async function sha256(bytes: Uint8Array): Promise<string> {
  const d = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes as Uint8Array<ArrayBuffer>));
  return Array.from(d, (b) => b.toString(16).padStart(2, "0")).join("");
}

interface Javac {
  teavm: TeaVM;
  compiler: Compiler;
  diags: Diagnostic[];
}

interface Package {
  teavm: TeaVM;
  wasm: Uint8Array;
  sdk: Uint8Array;
  classlib: Uint8Array;
}

let pkg: Promise<Package> | undefined;
let javac: Promise<Javac> | undefined;
// javac keeps about 4 MB from every compile, so it is made again from the same files this often.
const COMPILES_PER_JAVAC = 25;
let compiles = 0;
const listeners = new Set<(p: BuildProgress) => void>();

function loadPackage(): Promise<Package> {
  pkg ??= (async () => {
    const got: Record<string, [number, number]> = {};
    const report = () => {
      const [done, total] = Object.values(got).reduce(([d, t], [a, b]) => [d + a, t + b], [0, 0]);
      for (const l of listeners) l({ done, total: Math.max(total, done) });
    };
    const files = await Promise.all(
      (Object.keys(FILES) as (keyof typeof FILES)[]).map(async (f) => {
        const bytes = await fetchFile(f, (n, total) => {
          got[f] = [n, total];
          report();
        });
        if ((await sha256(bytes)) !== FILES[f]) throw new Error(`${f} isn't the reviewed build of ${JAVA_PACKAGE}`);
        return bytes;
      }),
    );
    const [wasm, sdk, classlib, js] = files as [Uint8Array, Uint8Array, Uint8Array, Uint8Array];
    // Imported from the bytes just checked, so it is the reviewed build too.
    const teavm = (await import(/* @vite-ignore */ `data:text/javascript;base64,${base64(js)}`)) as TeaVM;
    return { teavm, wasm, sdk, classlib };
  })();
  pkg.catch(() => (pkg = undefined));
  return pkg;
}

function loadJavac(onProgress?: (p: BuildProgress) => void): Promise<Javac> {
  if (onProgress) listeners.add(onProgress);
  if (compiles >= COMPILES_PER_JAVAC) javac = undefined;
  javac ??= (async () => {
    compiles = 0;
    const { teavm, wasm, sdk, classlib } = await loadPackage();
    const compiler = (await teavm.load(wasm)).exports.createCompiler();
    compiler.setSdk(new Int8Array(sdk.buffer, sdk.byteOffset, sdk.length));
    compiler.setTeaVMClasslib(new Int8Array(classlib.buffer, classlib.byteOffset, classlib.length));
    const diags: Diagnostic[] = [];
    compiler.onDiagnostic((d) => diags.push({ severity: String(d.severity), fileName: d.fileName ?? null, lineNumber: Number(d.lineNumber), message: String(d.message) }));
    return { teavm, compiler, diags };
  })();
  javac.catch(() => (javac = undefined));
  return javac.finally(() => onProgress && listeners.delete(onProgress));
}

export type Compiled = { module: WebAssembly.Module; teavm: TeaVM; error: null } | { module: null; error: string };

const compiled = new Map<string, Promise<Compiled>>();

/** Compiles the learner's code with the harness; the last few results are kept by source. */
export function compileJava(code: string, spec: Spec, onProgress?: (p: BuildProgress) => void): Promise<Compiled> {
  const key = `${JSON.stringify(spec)}\n${code}`;
  let hit = compiled.get(key);
  if (hit) return hit;
  hit = (async (): Promise<Compiled> => {
    const { teavm, compiler, diags } = await loadJavac(onProgress);
    compiles++;
    diags.length = 0;
    compiler.clearSourceFiles();
    compiler.clearOutputFiles();
    for (const [name, text] of Object.entries(javaFiles(code, spec))) compiler.addSourceFile(name, text);
    let ok: boolean;
    try {
      ok = compiler.compile() && compiler.generateWebAssembly({ outputName: "app", mainClass: "MyleetMain" });
    } catch (e) {
      // javac itself can overflow its stack on some code (an annotation with arguments, for
      // one); it isn't safe to reuse afterwards, so the next compile loads a fresh one.
      javac = undefined;
      const why = e instanceof RangeError ? "the Java compiler ran out of stack on this code. Annotations like @SuppressWarnings(...) can cause this, so try removing them" : `the Java compiler stopped: ${e instanceof Error ? e.message : String(e)}`;
      return { module: null, error: `CompileError: ${why}` };
    }
    if (!ok) return { module: null, error: compileError(diags, spec) };
    const wasm = compiler.getWebAssemblyOutputFile("app.wasm");
    const bytes = new Uint8Array(wasm.buffer, wasm.byteOffset, wasm.length).slice();
    const module = await (WebAssembly.compile as (b: BufferSource, o: object) => Promise<WebAssembly.Module>)(bytes, { builtins: ["js-string"] });
    return { module, teavm, error: null };
  })();
  hit.catch(() => compiled.delete(key));
  compiled.set(key, hit);
  while (compiled.size > 4) compiled.delete(compiled.keys().next().value!);
  return hit;
}

const TRAPS: [RegExp, string, string][] = [
  [/null pointer/i, "NullPointerException", "your code used something that is null, often a node past the end of a list or tree"],
  [/array element access out of bounds/i, "ArrayIndexOutOfBoundsException", "an index past the end of an array"],
  [/divide by zero|division by zero|remainder by zero/i, "ArithmeticException", "/ by zero"],
  [/illegal cast/i, "ClassCastException", "your code cast a value to a type it doesn't have"],
];

function trapMessage(e: unknown): { name: string; message: string } {
  if (e instanceof RangeError && /call stack/i.test(e.message)) return { name: "StackOverflowError", message: "your recursion went too deep" };
  const msg = e instanceof Error ? e.message : String(e);
  for (const [re, name, text] of TRAPS) if (re.test(msg)) return { name, message: text };
  return { name: "RuntimeError", message: msg };
}

interface Exports {
  prepare(kind: number, handle: number, input: Uint16Array): void;
  go(): void;
  reply(): string;
  keep(key: number, json: Uint16Array): void;
  forget(key: number): void;
}

type Kind = "call" | "new" | "method";
const KIND: Record<Kind, number> = { call: 0, new: 1, method: 2 };

const chars = (s: string) => {
  const u = new Uint16Array(s.length);
  for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i);
  return u;
};

class KeptKey {
  constructor(readonly key: number) {}
}

/** A fresh instance per run, so one run's statics and handles never leak into the next. */
export function loadJava(c: Extract<Compiled, { error: null }>): Target {
  let printed: number[] = [];
  let ex: Exports;
  const start = () => {
    const imports: Record<string, unknown> = {};
    const ctl = c.teavm.defaults(imports, {});
    const put = (ch: number) => void printed.push(ch);
    imports.teavmConsole = { putcharStdout: put, putcharStderr: put };
    const inst = new WebAssembly.Instance(c.module, imports as WebAssembly.Imports);
    ctl.supplyExports(inst.exports);
    // TeaVM exports each @JSExport method as a global holding the function.
    const fns: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(inst.exports)) if (v instanceof WebAssembly.Global) fns[k] = v.value;
    ex = fns as unknown as Exports;
  };
  start();

  let used = 0;
  let budget: number | null = null;
  const MARK = Object.freeze({});
  const keptJson = new Map<number, string>();
  let loaded = new Set<number>();

  function load(payload: string, keep: string | null | undefined): number[] {
    const k = keep ? (JSON.parse(keep) as { c?: Record<string, string>; x?: number[] }) : {};
    for (const [key, json] of Object.entries(k.c ?? {})) {
      keptJson.set(Number(key), json);
      loaded.delete(Number(key));
    }
    for (const m of payload.matchAll(/\{"#":\s*(\d+)[,}]/g)) {
      const key = Number(m[1]);
      const json = keptJson.get(key);
      if (loaded.has(key) || json === undefined) continue;
      ex.keep(key, chars(json));
      loaded.add(key);
    }
    return k.x ?? [];
  }

  function invoke(kind: Kind, name: string, handle: number, payload: string, keep?: string | null): string {
    const drops = load(payload, keep);
    try {
      return call(kind, name, handle, payload);
    } finally {
      for (const key of drops) {
        keptJson.delete(key);
        if (loaded.delete(key)) ex.forget(key);
      }
    }
  }

  function call(kind: Kind, name: string, handle: number, payload: string): string {
    printed = [];
    let raw: string;
    try {
      ex.prepare(KIND[kind], handle, chars(`${name}\0${payload}`));
      const t0 = performance.now();
      ex.go();
      used += performance.now() - t0;
      raw = ex.reply();
    } catch (e) {
      const said = text(printed);
      // A trap can leave statics half-written; later calls get a clean instance.
      start();
      loaded = new Set();
      return JSON.stringify({ error: trapMessage(e), out: said });
    }
    const out = JSON.stringify(text(printed));
    if (budget !== null && used > budget) return JSON.stringify({ slow: Math.round(used), budget: Math.round(budget) });
    return `{"out":${out},${raw.slice(1)}`;
  }

  const target: Target = {
    last: "",
    keepsTrees: true,
    startTest(name, budgetMs) {
      used = 0;
      budget = name.startsWith("test_large_") ? (budgetMs ?? null) : null;
    },
    ref(key) {
      return keptJson.has(key) ? new KeptKey(key) : null;
    },
    fast(kind, name, handle, ...args) {
      const payload = `{"n":[],"v":[${args.map((x) => (x instanceof KeptKey ? `{"#":${x.key}}` : prim(x))).join(",")}]}`;
      const reply = invoke(kind, name, handle, payload);
      const r = JSON.parse(reply) as { out?: string; n?: unknown[]; v?: { r?: unknown; h?: unknown; a?: unknown[] } };
      const v = r.v?.[kind === "new" ? "h" : "r"];
      const same = !r.v?.a || r.v.a.every((x) => x === null || typeof x !== "object");
      const simple = !r.out && r.v && !r.n?.length && same && (v === null || typeof v !== "object") && (typeof v !== "number" || Number.isSafeInteger(v) || !Number.isInteger(v));
      if (simple) return v ?? undefined;
      target.last = reply;
      return MARK;
    },
    invoke,
  };
  return target;
}

function text(codes: number[]): string {
  let s = "";
  for (let i = 0; i < codes.length; i += 4096) s += String.fromCharCode(...codes.slice(i, i + 4096));
  return s;
}

function prim(x: unknown): string {
  if (x === undefined || x === null) return "null";
  if (typeof x === "bigint") return x.toString();
  if (typeof x === "number" && !Number.isFinite(x)) return Number.isNaN(x) ? "NaN" : x > 0 ? "Infinity" : "-Infinity";
  return JSON.stringify(x);
}
