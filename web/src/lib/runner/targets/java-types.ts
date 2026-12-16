// How Java writes a problem's types, shared by the starter code (langs) and the runner (java.ts).

import { camel, type NodeClass, type Param, type Ty } from "../../langs/spec";

/** Parameters LeetCode's Java takes as `char[][]`: a grid of one-character strings. */
const CHAR_GRIDS = new Set(["grid", "board"]);

const KEYWORDS = new Set(
  "abstract assert boolean break byte case catch char class const continue default do double else enum extends final finally float for goto if implements import instanceof int interface long native new package private protected public return short static strictfp super switch synchronized this throw throws transient try void volatile while true false null var record yield".split(" "),
);

/** A Python name as a Java identifier: camelCase, with a trailing underscore for a keyword. */
export function javaName(name: string): string {
  const c = camel(name);
  return KEYWORDS.has(c) ? `${c}_` : c;
}

export function isCharGrid(p: Param): boolean {
  return CHAR_GRIDS.has(p.name) && p.ty.k === "list" && p.ty.of.k === "list" && p.ty.of.of.k === "str";
}

function boxed(t: Ty): string {
  switch (t.k) {
    case "int":
      return "Integer";
    case "float":
      return "Double";
    case "bool":
      return "Boolean";
    default:
      return javaType(t);
  }
}

/** A parameter's type: arrays for lists, as LeetCode writes them, and boxed types where None is allowed. */
export function javaType(t: Ty, char = false): string {
  switch (t.k) {
    case "int":
      return "int";
    case "float":
      return "double";
    case "bool":
      return "boolean";
    case "str":
      return char ? "char" : "String";
    case "none":
      return "void";
    case "node":
      return t.name;
    case "list":
      return `${t.of.k === "opt" && t.of.of.k !== "node" ? boxed(t.of.of) : javaType(t.of, char)}[]`;
    case "opt":
      return t.of.k === "list" || t.of.k === "node" ? javaType(t.of, char) : boxed(t.of);
  }
}

/** A collection type, for node fields and the answers that LeetCode returns as lists. */
export function javaList(t: Ty): string {
  if (t.k === "list") return `List<${javaList(t.of)}>`;
  if (t.k === "opt") return t.of.k === "list" ? javaList(t.of) : boxed(t.of);
  return boxed(t);
}

/** What the starter says a function returns: a flat list of numbers as an array, other lists as Lists. */
export function javaReturn(t: Ty): string {
  if (t.k === "list" && (t.of.k === "int" || t.of.k === "float" || t.of.k === "bool")) return javaType(t);
  if (t.k === "list" || (t.k === "opt" && t.of.k === "list")) return javaList(t);
  return javaType(t);
}

export function javaParam(p: Param): string {
  return `${javaType(p.ty, isCharGrid(p))} ${javaName(p.name)}`;
}

/** A node field's type: lists of children are Lists, as LeetCode's Node classes have them. */
export function javaFieldType(f: Param): string {
  const t = f.ty.k === "opt" && (f.ty.of.k === "node" || f.ty.of.k === "list") ? f.ty.of : f.ty;
  return t.k === "list" ? javaList(t) : javaType(t);
}

function fieldDefault(f: Param): string {
  const ty = f.ty.k === "opt" ? f.ty.of : f.ty;
  if (ty.k === "list") return "new ArrayList<>()";
  if (f.def !== null && /^-?\d+(\.\d+)?$/.test(f.def)) return ty.k === "float" && !f.def.includes(".") ? `${f.def}.0` : f.def;
  if (f.ty.k === "opt") return "null";
  if (f.def === "True") return "true";
  if (ty.k === "int") return "0";
  if (ty.k === "float") return "0.0";
  if (ty.k === "bool") return "false";
  if (ty.k === "str") return '""';
  return "null";
}

/** A node class as LeetCode writes it, shared by the runner and the starter's comment. */
export function javaNodeClass(n: NodeClass, indent = "    "): string {
  const fields = n.fields.map((f) => `${indent}public ${javaFieldType(f)} ${f.name};`);
  const ctor = (params: string, sets: string[]) => `${indent}public ${n.name}(${params}) {${sets.length ? ` ${sets.join(" ")} ` : ""}}`;
  const defaults = n.fields.map(fieldDefault);
  const ctors = [ctor("", n.fields.map((f, i) => `this.${f.name} = ${defaults[i]};`))];
  if (n.fields.length > 1) {
    const first = n.fields[0]!;
    ctors.push(ctor(`${javaFieldType(first)} ${first.name}`, n.fields.map((f, i) => `this.${f.name} = ${i ? defaults[i] : f.name};`)));
  }
  if (n.fields.length) {
    const ps = n.fields.map((f) => `${javaFieldType(f)} ${f.name}`).join(", ");
    ctors.push(ctor(ps, n.fields.map((f) => `this.${f.name} = ${f.name};`)));
  }
  return [`class ${n.name} {`, ...fields, ...ctors, "}"].join("\n");
}
