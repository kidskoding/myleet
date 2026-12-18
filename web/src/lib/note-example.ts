// What Learn's Up next card shows for a note: its opening paragraph, and the example worth
// stepping through first. Runs at build time on the note's markdown.

import { highlightLines } from "./editor/highlight";

export interface NoteExample {
  /** The note's first paragraph as plain text. */
  lede: string;
  /** The example: a runnable block that defines a function, short enough to follow. */
  code: string | null;
  /** Every Python block above it, which the viewer runs first, untraced. */
  before: string[];
  /** `code`, highlighted, one HTML string per line. */
  lines: string[];
  /** The note's section headings, in order. */
  headings: string[];
}

const FENCE = /^```(\w*)\n([\s\S]*?)^```/gm;

/** Markdown inline syntax down to its text. */
export function plain(md: string): string {
  return md
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/\*([^*]+)\*/g, "$1")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
}

export function lede(md: string): string {
  const body = md.replace(FENCE, "").split("\n");
  const start = body.findIndex((l) => l.trim() && !l.startsWith("#"));
  if (start < 0) return "";
  const end = body.findIndex((l, i) => i > start && (!l.trim() || l.startsWith("#")));
  return clip(plain(body.slice(start, end < 0 ? undefined : end).join(" ")));
}

/** Whole sentences up to about `max` characters; at least the first sentence. */
export function clip(text: string, max = 240): string {
  // A sentence ends at . ! or ? (and a closing quote or bracket) before a space and a capital, so
  // a question inside quotes mid-sentence ("Seen it before?", "Where?") doesn't split it.
  const sentences = text.split(/(?<=[.!?]["')\]]?)\s+(?=["'(]?[A-Z])/);
  let out = "";
  for (const s of sentences) {
    if (out && out.length + 1 + s.length > max) break;
    out = out ? `${out} ${s}` : s;
  }
  return out.trim();
}

/** The first runnable block (it asserts) that defines a function in 5 to 30 lines, else the first runnable one. */
export function noteExample(md: string): NoteExample {
  const blocks = [...md.matchAll(FENCE)].map((m) => ({ lang: (m[1] ?? "").toLowerCase(), text: (m[2] ?? "").replace(/\n$/, "") })).filter((b) => b.lang === "python");
  const runs = (t: string) => /^\s*assert\b/m.test(t);
  const size = (t: string) => t.trimEnd().split("\n").length;
  const good = blocks.findIndex((b) => runs(b.text) && /^\s*def /m.test(b.text) && size(b.text) >= 5 && size(b.text) <= 30);
  const at = good >= 0 ? good : blocks.findIndex((b) => runs(b.text));
  const pick = blocks[at];
  return {
    lede: lede(md),
    code: pick ? pick.text : null,
    before: blocks.slice(0, Math.max(0, at)).map((b) => b.text),
    lines: pick ? highlightLines(pick.text) : [],
    headings: [...md.replace(FENCE, "").matchAll(/^## (.+)$/gm)].map((m) => plain(m[1] ?? "")),
  };
}
