// The languages a learner can solve in. Python runs the tests directly; every other language
// is called from those same Python tests through the runner's bridge, so grading is the same.

import { cppName, cppNodeStruct, cppParam, cppType } from "../runner/targets/cpp-types";
import { javaName, javaNodeClass, javaParam, javaReturn } from "../runner/targets/java-types";
import { jsNodeClass } from "../runner/targets/js";
import { camel, parseSpec, type Design, type Fn, type NodeClass, type Param, type Spec, type Ty } from "./spec";

export type Lang = "python" | "javascript" | "typescript" | "cpp" | "java";

export interface LangInfo {
  id: Lang;
  label: string;
  /** The editor tab's file name. */
  file: string;
  /** What the editor's status line says runs the code. */
  runtime: string;
  /**
   * Milliseconds a `test_large_*` test may spend in the learner's code before it reads as too
   * slow. Python has none: its whole run has the 10 second limit the large tests are sized for.
   */
  budgetMs: number | null;
  /** Built before each run; the build isn't counted against the time limit. */
  compiled?: true;
}

export const LANGS: Record<Lang, LangInfo> = {
  python: { id: "python", label: "Python", file: "solution.py", runtime: "Python 3.14, Pyodide", budgetMs: null },
  javascript: { id: "javascript", label: "JavaScript", file: "solution.js", runtime: "JavaScript in your browser", budgetMs: 250 },
  typescript: { id: "typescript", label: "TypeScript", file: "solution.ts", runtime: "TypeScript in your browser", budgetMs: 250 },
  cpp: { id: "cpp", label: "C++", file: "solution.cpp", runtime: "C++20, clang in your browser", budgetMs: 250, compiled: true },
  // Java's boxed collections are slower here; a LinkedHashMap LRU Cache takes about 200 ms.
  java: { id: "java", label: "Java", file: "Solution.java", runtime: "Java 21, TeaVM in your browser", budgetMs: 400, compiled: true },
};

export const LANG_ORDER: Lang[] = ["python", "javascript", "typescript", "cpp", "java"];

export function isLang(x: unknown): x is Lang {
  return typeof x === "string" && Object.hasOwn(LANGS, x);
}

/** Why a problem can only be solved in Python, or null when any language works. */
export function pythonOnly(pyStarter: string): string | null {
  return parseSpec(pyStarter).pythonOnly;
}

/** The draft key for a problem in a language; Python keeps the bare id that older drafts use. */
export function draftId(problem: string, lang: Lang): string {
  return lang === "python" ? problem : `${problem}~${lang}`;
}

function title(pyStarter: string): string | null {
  const m = /#\s*(Problem\s+\d+:.*)$/m.exec(pyStarter);
  return m ? m[1]!.trim() : null;
}

function tsType(t: Ty): string {
  switch (t.k) {
    case "int":
    case "float":
      return "number";
    case "bool":
      return "boolean";
    case "str":
      return "string";
    case "none":
      return "void";
    case "node":
      return t.name;
    case "list": {
      const inner = tsType(t.of);
      return /[ |]/.test(inner) ? `(${inner})[]` : `${inner}[]`;
    }
    case "opt":
      return `${tsType(t.of)} | null`;
  }
}

function jsDocLines(params: Param[], ret: Ty | null, ind: string): string[] {
  const lines = params.map((p) => `${ind} * @param {${tsType(p.ty)}} ${camel(p.name)}`);
  if (ret) lines.push(`${ind} * @return {${tsType(ret)}}`);
  return lines.length ? [`${ind}/**`, ...lines, `${ind} */`] : [];
}

function tsNodeClass(n: NodeClass, ind: string): string {
  const fields = n.fields.map((f) => `${ind}    ${f.name}: ${tsType(f.ty)};`);
  const params = n.fields.map((f) => `${f.name}?: ${tsType(f.ty)}`).join(", ");
  return [`${ind}class ${n.name} {`, ...fields, `${ind}    constructor(${params})`, `${ind}}`].join("\n");
}

/** The node classes a problem hands over, as a comment: they're defined before your code runs. */
function nodeComment(nodes: NodeClass[], ts: boolean): string[] {
  if (!nodes.length) return [];
  const defs = nodes.map((n) => (ts ? tsNodeClass(n, "") : jsNodeClass(n)).split("\n").map((l) => ` * ${l}`).join("\n"));
  return ["/**", ` * Defined for you:`, ` *`, defs.join("\n *\n"), " */", ""];
}

function jsFunction(f: Fn, ts: boolean, ind: string): string[] {
  const params = f.params.map((p) => (ts ? `${camel(p.name)}: ${tsType(p.ty)}` : camel(p.name))).join(", ");
  const head = ts ? `function ${camel(f.name)}(${params}): ${tsType(f.ret)} {` : `function ${camel(f.name)}(${params}) {`;
  return [...(ts ? [] : jsDocLines(f.params, f.ret, "")), head, `${ind}// Time:`, `${ind}// Space:`, "}"];
}

function jsDesign(d: Design, ts: boolean, ind: string): string[] {
  const member = (name: string, params: Param[], ret: Ty | null): string[] => {
    const ps = params.map((p) => (ts ? `${camel(p.name)}: ${tsType(p.ty)}` : camel(p.name))).join(", ");
    const sig = ts && ret ? `${name}(${ps}): ${tsType(ret)} {` : `${name}(${ps}) {`;
    return [...(ts ? [] : jsDocLines(params, ret, ind)), `${ind}${sig}`, `${ind}${ind}// Time:`, `${ind}${ind}// Space:`, `${ind}}`];
  };
  const parts = [member("constructor", d.init, null), ...d.methods.map((m) => member(camel(m.name), m.params, m.ret))];
  return [`class ${d.name} {`, ...parts.flatMap((p, i) => (i ? ["", ...p] : p)), "}"];
}

function cppMember(name: string, params: Param[], ret: Ty | null, ind: string): string[] {
  const head = `${ret ? `${cppType(ret)} ` : ""}${name}(${params.map(cppParam).join(", ")}) {`;
  return [`${ind}${head}`, `${ind}${ind}// Time:`, `${ind}${ind}// Space:`, `${ind}}`];
}

function cppClass(name: string, members: string[][]): string[] {
  return [`class ${name} {`, "public:", ...members.flatMap((m, i) => (i ? ["", ...m] : m)), "};"];
}

function cppStarter(spec: Spec, head: string | null, ind: string): string {
  const nodes = spec.nodes.length
    ? ["/**", " * Defined for you:", " *", spec.nodes.map((n) => cppNodeStruct(n, ind).split("\n").map((l) => ` * ${l}`).join("\n")).join("\n *\n"), " */", ""]
    : [];
  const blocks = [
    ...spec.designs.map((d) => cppClass(d.name, [cppMember(d.name, d.init, null, ind), ...d.methods.map((m) => cppMember(cppName(m.name), m.params, m.ret, ind))])),
    ...(spec.functions.length ? [cppClass("Solution", spec.functions.map((f) => cppMember(cppName(f.name), f.params, f.ret, ind)))] : []),
  ];
  return [...(head ? [`// ${head}`, ""] : []), ...nodes, ...blocks.flatMap((b, i) => (i ? ["", ...b] : b)), ""].join("\n");
}

function javaMember(name: string, params: Param[], ret: Ty | null, ind: string): string[] {
  const head = `public ${ret ? `${javaReturn(ret)} ` : ""}${name}(${params.map(javaParam).join(", ")}) {`;
  return [`${ind}${head}`, `${ind}${ind}// Time:`, `${ind}${ind}// Space:`, `${ind}}`];
}

function javaClass(name: string, members: string[][]): string[] {
  return [`class ${name} {`, ...members.flatMap((m, i) => (i ? ["", ...m] : m)), "}"];
}

function javaStarter(spec: Spec, head: string | null, ind: string): string {
  const nodes = spec.nodes.length
    ? ["/**", " * Defined for you:", " *", spec.nodes.map((n) => javaNodeClass(n, ind).split("\n").map((l) => ` * ${l}`).join("\n")).join("\n *\n"), " */", ""]
    : [];
  const blocks = [
    ...spec.designs.map((d) => javaClass(d.name, [javaMember(d.name, d.init, null, ind), ...d.methods.map((m) => javaMember(javaName(m.name), m.params, m.ret, ind))])),
    ...(spec.functions.length ? [javaClass("Solution", spec.functions.map((f) => javaMember(javaName(f.name), f.params, f.ret, ind)))] : []),
  ];
  return [...(head ? [`// ${head}`, ""] : []), ...nodes, ...blocks.flatMap((b, i) => (i ? ["", ...b] : b)), ""].join("\n");
}

/** The starter code in a language, generated from the Python starter's signatures. */
export function starterFor(lang: Lang, pyStarter: string, indent = 4): string {
  if (lang === "python") return pyStarter;
  const spec: Spec = parseSpec(pyStarter);
  if (spec.pythonOnly) return pyStarter;
  if (lang === "cpp") return cppStarter(spec, title(pyStarter), " ".repeat(indent));
  if (lang === "java") return javaStarter(spec, title(pyStarter), " ".repeat(indent));
  const ind = " ".repeat(indent);
  const ts = lang === "typescript";
  const head = title(pyStarter);
  const blocks = [...spec.designs.map((d) => jsDesign(d, ts, ind)), ...spec.functions.map((f) => jsFunction(f, ts, ind))];
  return [...(head ? [`// ${head}`, ""] : []), ...nodeComment(spec.nodes, ts), ...blocks.flatMap((b, i) => (i ? ["", ...b] : b)), ""].join("\n");
}
