// Markdown to safe prose HTML for statements: raw HTML in the markdown is shown as text,
// never parsed, and `10^5` reads as a superscript. Used at build time and, lazily, in the page.

import { Marked } from "marked";

const escapeHtml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const md = new Marked({
  gfm: true,
  breaks: false,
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
    // CSS can't tell "**Example 1:**" alone from "the **fewest** coins", so a bold-only paragraph is marked.
    paragraph({ tokens }) {
      const parts = tokens.filter((t) => !(t.type === "text" && !t.raw.trim()));
      const label = parts.length === 1 && parts[0]?.type === "strong";
      return `<p${label ? ' class="stmt-label"' : ""}>${this.parser.parseInline(tokens)}</p>\n`;
    },
  },
});

/** Markdown to safe HTML; `10^5` reads as a superscript. */
export function renderMarkdown(src: string): string {
  const html = md.parse(src, { async: false });
  // Superscripts outside code: the Worker writes 10<sup>4</sup> as 10^4.
  return html.replace(/(<code>[\s\S]*?<\/code>|<pre>[\s\S]*?<\/pre>)|(\d)\^(-?\d+)/g, (m, code: string | undefined, base: string, exp: string) =>
    code ? m : `${base}<sup>${exp}</sup>`,
  );
}
