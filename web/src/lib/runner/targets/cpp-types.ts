// How C++ writes a problem's types, shared by the starter code (langs) and the runner (cpp.ts).

import { camel, type NodeClass, type Param, type Ty } from "../../langs/spec";

/** Parameters LeetCode's C++ takes as `vector<vector<char>>`: a grid of one-character strings. */
const CHAR_GRIDS = new Set(["grid", "board"]);

const KEYWORDS = new Set(
  "alignas alignof and asm auto bitand bitor bool break case catch char class compl concept const consteval constexpr constinit const_cast continue default delete do double dynamic_cast else enum explicit export extern false float for friend goto if inline int long mutable namespace new noexcept not nullptr operator or private protected public register reinterpret_cast requires return short signed sizeof static static_assert static_cast struct switch template this thread_local throw true try typedef typeid typename union unsigned using virtual void volatile while xor".split(" "),
);

/** A Python name as a C++ identifier: camelCase, with a trailing underscore for a keyword. */
export function cppName(name: string): string {
  const c = camel(name);
  return KEYWORDS.has(c) ? `${c}_` : c;
}

export function cppType(t: Ty, char = false): string {
  switch (t.k) {
    case "int":
      return "int";
    case "float":
      return "double";
    case "bool":
      return "bool";
    case "str":
      return char ? "char" : "string";
    case "none":
      return "void";
    case "node":
      return `${t.name}*`;
    case "list":
      return `vector<${cppType(t.of, char)}>`;
    case "opt":
      return t.of.k === "node" ? cppType(t.of) : `optional<${cppType(t.of, char)}>`;
  }
}

export function isCharGrid(p: Param): boolean {
  return CHAR_GRIDS.has(p.name) && p.ty.k === "list" && p.ty.of.k === "list" && p.ty.of.of.k === "str";
}

/** A parameter as LeetCode writes it: containers by reference, everything else by value. */
export function cppParam(p: Param): string {
  const ty = cppType(p.ty, isCharGrid(p));
  return ty.startsWith("vector<") ? `${ty}& ${cppName(p.name)}` : `${ty} ${cppName(p.name)}`;
}

function fieldDefault(f: Param): string {
  const ty = f.ty.k === "opt" ? f.ty.of : f.ty;
  if (ty.k === "node") return "nullptr";
  if (ty.k === "list") return "{}";
  if (f.def !== null && /^-?\d+(\.\d+)?$/.test(f.def)) return f.def;
  if (f.def === "True") return "true";
  if (ty.k === "int" || ty.k === "float") return "0";
  if (ty.k === "bool") return "false";
  if (ty.k === "str") return '""';
  return "{}";
}

/** A node field's type: a list that Python lets be None is just an empty vector, as on LeetCode. */
function fieldType(f: Param): string {
  return cppType(f.ty.k === "opt" && f.ty.of.k === "list" ? f.ty.of : f.ty);
}

/** A node class as a LeetCode-style struct, shared by the runner and the starter's comment. */
export function cppNodeStruct(n: NodeClass, indent = "    "): string {
  const fields = n.fields.map((f) => `${indent}${fieldType(f)} ${f.name};`);
  const init = (vals: string[]) => n.fields.map((f, i) => `${f.name}(${vals[i]})`).join(", ");
  const defaults = n.fields.map(fieldDefault);
  const ctors = [`${indent}${n.name}() : ${init(defaults)} {}`];
  if (n.fields.length > 1) {
    const first = n.fields[0]!;
    ctors.push(`${indent}${n.name}(${fieldType(first)} x) : ${init(["x", ...defaults.slice(1)])} {}`);
  }
  if (n.fields.length) {
    const ps = n.fields.map((f) => `${fieldType(f)} ${f.name}`).join(", ");
    ctors.push(`${indent}${n.name}(${ps}) : ${init(n.fields.map((f) => f.name))} {}`);
  }
  return [`struct ${n.name} {`, ...fields, ...ctors, "};"].join("\n");
}
