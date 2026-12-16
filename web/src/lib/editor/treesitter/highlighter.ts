// Colors code the way Neovim does: a tree-sitter grammar parses it and nvim-treesitter's
// highlights.scm names every node (@keyword, @function.call, @variable.member, ...). Each name
// maps to one of the token classes the Lezer path already uses (`.sk`, `.sd`, ...) or a newer
// one, so colors still come from the `--syn-*` variables.
//
// Overlaps resolve like Neovim: captures apply in order of start position (outer nodes before
// the nodes inside them), then query order, and a later one replaces an earlier one unless its
// `#set! priority` is lower (default 100).

import type { Node, Parser, Query, QueryMatch, Tree } from "web-tree-sitter";
import type { Span } from "../highlight";

/**
 * Capture names to classes; a dotted name falls back to its parent (`@function.method.call` →
 * `@function.method` → `@function`), as in Neovim. "" paints plain text over anything earlier.
 * Groups follow Catppuccin for Neovim, the theme the app's colors come from.
 */
const CLASSES: Record<string, string> = {
  variable: "",
  "variable.builtin": "sb",
  "variable.parameter": "sa",
  "variable.parameter.builtin": "sb",
  "variable.member": "sv",
  property: "sv",
  constant: "sn",
  "constant.builtin": "sn",
  "constant.macro": "sk",
  module: "sy",
  "module.builtin": "sb",
  label: "",
  string: "ss",
  "string.documentation": "ss",
  "string.escape": "se",
  "string.regexp": "se",
  "string.special": "se",
  character: "ss",
  "character.special": "se",
  boolean: "sn",
  number: "sn",
  type: "sy",
  "type.builtin": "sk",
  attribute: "sn",
  "attribute.builtin": "sn",
  function: "sd",
  "function.builtin": "sb",
  "function.call": "sf",
  "function.macro": "se",
  "function.method": "sd",
  "function.method.call": "sf",
  constructor: "sy",
  operator: "so",
  keyword: "sk",
  "keyword.conditional.ternary": "so",
  "keyword.directive": "se",
  "keyword.directive.define": "se",
  punctuation: "sp",
  "punctuation.special": "se",
  comment: "sc",
  none: "",
};

const classCache = new Map<string, string | null>();

/** The class for a capture name, or null for names that color nothing (`@spell`, `@_parent`, `@markup.*`). */
export function classFor(name: string): string | null {
  const hit = classCache.get(name);
  if (hit !== undefined) return hit;
  let cls: string | null = null;
  if (!name.startsWith("_")) {
    for (let n = name; n; n = n.slice(0, Math.max(0, n.lastIndexOf(".")))) {
      if (n in CLASSES) {
        cls = CLASSES[n]!;
        break;
      }
    }
  }
  classCache.set(name, cls);
  return cls;
}

function hasAncestor(node: Node, types: string[], parentOnly: boolean): boolean {
  for (let p = node.parent; p; p = parentOnly ? null : p.parent) if (types.includes(p.type)) return true;
  return false;
}

export class TreeSitterHighlighter {
  constructor(
    readonly parser: Parser,
    readonly query: Query,
  ) {}

  parse(code: string, old?: Tree | null): Tree | null {
    return this.parser.parse(code, old ?? null);
  }

  /** Neovim's own predicates, which web-tree-sitter leaves to the caller. */
  private passes(m: QueryMatch): boolean {
    for (const p of this.query.predicates[m.patternIndex] ?? []) {
      const op = p.operator;
      const parentOnly = op.endsWith("has-parent?");
      if (!parentOnly && !op.endsWith("has-ancestor?")) continue;
      const [cap, ...rest] = p.operands;
      if (cap?.type !== "capture") continue;
      const types = rest.flatMap((o) => (o.type === "string" ? [o.value] : []));
      const negate = op.startsWith("not-");
      for (const c of m.captures) {
        if (c.name === cap.name && hasAncestor(c.node, types, parentOnly) === negate) return false;
      }
    }
    return true;
  }

  /** Non-overlapping class spans, in order, for `code` (parsed as `tree`) between `from` and `to`. */
  spans(tree: Tree, code: string, from = 0, to = code.length): Span[] {
    const caps: { from: number; to: number; order: number; prio: number; cls: string }[] = [];
    for (const m of this.query.matches(tree.rootNode, { startIndex: from, endIndex: to })) {
      if (!this.passes(m)) continue;
      const prio = Number(m.setProperties?.["priority"] ?? 100);
      for (const c of m.captures) {
        const cls = classFor(c.name);
        if (cls === null || c.node.startIndex >= c.node.endIndex) continue;
        caps.push({ from: c.node.startIndex, to: c.node.endIndex, order: m.patternIndex, prio, cls });
      }
    }
    caps.sort((a, b) => a.from - b.from || b.to - a.to || a.order - b.order);
    const n = to - from;
    const cls: string[] = new Array<string>(n).fill("");
    const prio = new Int16Array(n);
    for (const c of caps) {
      for (let i = Math.max(c.from, from) - from, end = Math.min(c.to, to) - from; i < end; i++) {
        if (c.prio < prio[i]!) continue;
        prio[i] = c.prio;
        cls[i] = c.cls;
      }
    }
    const out: Span[] = [];
    for (let i = 0; i < n; ) {
      const c = cls[i]!;
      let j = i + 1;
      while (j < n && cls[j] === c) j++;
      if (c) out.push({ from: from + i, to: from + j, cls: c });
      i = j;
    }
    return out;
  }

  /** Parses and colors in one go, for one-off code (the static starter, the reference solution). */
  highlight(code: string): Span[] {
    const tree = this.parse(code);
    if (!tree) return [];
    try {
      return this.spans(tree, code);
    } finally {
      tree.delete();
    }
  }
}
