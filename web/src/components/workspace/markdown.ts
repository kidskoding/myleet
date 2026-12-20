// Markdown to safe prose HTML for statements: raw HTML in the markdown is shown as text,
// never parsed, `10^5` reads as a superscript and `token*\_i*` as a subscript. Used at build
// time and, lazily, in the page.

import { Marked, type Token, type Tokens } from "marked";

const escapeHtml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

// The Worker turns LeetCode's token<sub>i</sub> into token*\_i*.
const SUB = /\*\\_([^*\s\\]+)\*/;

// LeetCode writes an example three ways: a <pre> (labels and values on their own lines), one
// paragraph per label, or a label alone with its value in the paragraph below. All three become
// one card: "Example N", then Input and Output in mono and the Explanation as prose.
const HEAD = /^\*\*(Example\b[^*\n]*?):?\*\*[ \t]*$/;
const ROW = /^\*\*(Input|Output|Explanation)\b:?\*\*:?[ \t]*(.*)$/;
const STOP = /^(?:\*\*(?:Example|Constraints|Note|Follow)|#{1,6}\s)/i;
// An explanation written as statements stays code: LeetCode's Java (`timeMap.get("foo", 1); // "bar"`)
// or the Python pythonize.ts writes (`time_map.get("foo", 1)  # "bar"`).
const STATEMENT = /;\s*(?:\/\/.*)?$|^\w+(?:\.\w+|\s*=\s*\w+)\(.*\)\s*(?:#.*)?$/;

type Part = { kind: "code"; label: string; lines: string[] } | { kind: "prose"; label: string; lines: Token[][] } | { kind: "md"; tokens: Token[] };
interface ExampleToken {
  type: "example";
  raw: string;
  head: string | null;
  parts: Part[];
}

/** One line of example code: markdown escapes, backticks and comment-aligning spaces go, so it wraps cleanly. */
function codeLine(raw: string): string {
  const html = escapeHtml(raw.trim())
    .replace(new RegExp(SUB.source, "g"), "<sub>$1</sub>")
    .replace(/\\([\\`*_{}[\]()#+\-.!|~])/g, "$1")
    .replace(/`/g, "")
    .replace(/[ \t]{2,}(?=\/\/|#)/, " ");
  return `<span class="ln">${html}</span>`;
}

/** The labelled rows and the prose under them, in order; a row with no label is a prose block. */
function exampleRows(blocks: string[]): { label: string; lines: string[] }[] {
  const rows: { label: string; lines: string[] }[] = [];
  for (const block of blocks) {
    const lines = block.split("\n");
    if (ROW.test(lines[0] ?? "")) {
      for (const line of lines) {
        const m = ROW.exec(line);
        if (m) rows.push({ label: m[1] ?? "", lines: m[2]?.trim() ? [m[2]] : [] });
        else rows.at(-1)?.lines.push(line);
      }
    } else if (rows.at(-1)?.lines.length === 0) {
      // A label alone ("**Explanation:**") with its lines in the next paragraph.
      rows.at(-1)?.lines.push(...lines);
    } else {
      rows.push({ label: "", lines: [block] });
    }
  }
  return rows;
}

const md = new Marked({
  gfm: true,
  breaks: false,
  extensions: [
    {
      name: "sub",
      level: "inline",
      start: (src: string) => src.match(SUB)?.index,
      tokenizer(src: string) {
        const m = new RegExp(`^${SUB.source}`).exec(src);
        return m ? { type: "sub", raw: m[0], text: m[1] ?? "" } : undefined;
      },
      renderer: (t) => `<sub>${escapeHtml(String(t["text"]))}</sub>`,
    },
    {
      name: "example",
      level: "block",
      tokenizer(src: string): ExampleToken | undefined {
        // Blocks at even indexes and the blank lines between them at odd ones, so a slice rejoins exactly.
        const pieces = src.split(/(\n[ \t]*\n+)/);
        const lead = (pieces[0] ?? "").split("\n");
        const head = HEAD.exec(lead[0] ?? "");
        if (head && lead.length > 1) pieces.splice(0, 1, lead[0] ?? "", "\n", lead.slice(1).join("\n"));
        const first = head ? 2 : 0;
        if (!ROW.test((pieces[first] ?? "").split("\n")[0] ?? "")) return undefined;
        let last = first;
        while (last + 2 < pieces.length && pieces[last + 2]?.trim() && !STOP.test(pieces[last + 2] ?? "")) last += 2;
        const blocks = pieces.slice(first, last + 1).filter((_, i) => i % 2 === 0);
        const parts: Part[] = exampleRows(blocks).map(({ label, lines }) => {
          if (!label) return { kind: "md", tokens: this.lexer.blockTokens(lines.join("\n"), []) };
          const code = label !== "Explanation" || (lines.length > 0 && lines.every((l) => !l.trim() || STATEMENT.test(l.trim())));
          if (code) return { kind: "code", label, lines: lines.filter((l) => l.trim()) };
          // LeetCode breaks a worked explanation into lines on purpose ("(1, 2, 5) occurs 8 times;"), so they stay apart.
          const prose = lines.map((l) => l.trim()).filter(Boolean);
          return { kind: "prose", label, lines: prose.map((l) => this.lexer.inline(l, [])) };
        });
        return { type: "example", raw: pieces.slice(0, last + 2).join(""), head: head?.[1] ?? null, parts };
      },
      renderer(t) {
        const { head, parts } = t as unknown as ExampleToken;
        const body = parts.map((p) => {
          if (p.kind === "md") return this.parser.parse(p.tokens);
          const label = `<span class="ex-k">${p.label}</span>`;
          return p.kind === "code"
            ? `<div class="ex-row">${label}<div class="ex-code">${p.lines.map(codeLine).join("")}</div></div>`
            : `<div class="ex-row">${label}<div class="ex-v">${p.lines.map((l) => this.parser.parseInline(l)).join("<br>")}</div></div>`;
        });
        return `<div class="stmt-example">${head ? `<p class="ex-h">${escapeHtml(head)}</p>` : ""}${body.join("")}</div>\n`;
      },
    },
  ],
  renderer: {
    html({ text }) {
      return escapeHtml(text);
    },
    // The link text is rendered too, so LeetCode's [**in-place**](...) reads as bold, not asterisks.
    link({ href, tokens }) {
      const safe = /^(https?:|mailto:|\/|#)/i.test(href) ? href : "#";
      return `<a href="${escapeHtml(safe)}" target="_blank" rel="noopener">${this.parser.parseInline(tokens)}</a>`;
    },
    image({ text }) {
      return escapeHtml(text);
    },
    codespan({ text }) {
      return codeSpan(text, escapeHtml);
    },
    // CSS can't tell "**Constraints:**" alone from "the **fewest** coins", so a bold-only paragraph is marked.
    paragraph({ tokens }: Tokens.Paragraph) {
      const parts = tokens.filter((t) => !(t.type === "text" && !t.raw.trim()));
      const label = parts.length === 1 && parts[0]?.type === "strong";
      return `<p${label ? ' class="stmt-label"' : ""}>${this.parser.parseInline(tokens)}</p>\n`;
    },
  },
});

/** A short span like `n - 1` reads as one token, so it never breaks; a long one still wraps. */
export const codeSpan = (code: string, esc: (s: string) => string) => `<code${code.length <= 24 ? ' class="nw"' : ""}>${esc(code)}</code>`;

/** Markdown to safe HTML; `10^5` and `k^th` read as superscripts everywhere but code blocks. */
export function renderMarkdown(src: string): string {
  // LeetCode bolds a lone period ("elements**.**"), which markdown can't open after a letter, so the stars would show
  const html = md.parse(src.replace(/\*\*([.,;:!?])\*\*/g, "$1"), { async: false });
  // The Worker writes 10<sup>4</sup> as 10^4, inline code included; a fenced code block keeps its carets.
  return html.replace(/(<pre>[\s\S]*?<\/pre>)|([\w)\]⌋])\^(-?\w+|\([^()<>]*\))/g, (m, block: string | undefined, base: string, exp: string) =>
    block ? m : `${base}<sup>${exp.replace(/^\((.*)\)$/, "$1")}</sup>`,
  );
}
