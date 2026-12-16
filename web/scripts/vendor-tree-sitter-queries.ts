// Vendors nvim-treesitter's highlight queries into src/lib/editor/treesitter/queries/ (run by hand):
//   bun scripts/vendor-tree-sitter-queries.ts <nvim-treesitter checkout>
// Neovim resolves `; inherits:` and runs `#lua-match?` and `#has-ancestor?` itself. web-tree-sitter
// does neither, so this flattens each language's chain (parents first, so the language's own
// patterns win ties), rewrites Lua patterns as regexes and drops Neovim-only settings. The
// ancestor predicates stay and are checked in highlighter.ts.
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const OUT = fileURLToPath(new URL("../src/lib/editor/treesitter/queries", import.meta.url));
const LANGS: Record<string, string> = { python: "python", javascript: "javascript", typescript: "typescript", cpp: "cpp", java: "java" };

const repo = process.argv[2] ?? "";
if (!repo) throw new Error("usage: bun scripts/vendor-tree-sitter-queries.ts <nvim-treesitter checkout>");
const commit = execFileSync("git", ["-C", repo, "rev-parse", "HEAD"], { encoding: "utf8" }).trim();

function read(lang: string): string {
  return readFileSync(join(repo, "runtime/queries", lang, "highlights.scm"), "utf8");
}

function flatten(lang: string, seen = new Set<string>()): string {
  if (seen.has(lang)) return "";
  seen.add(lang);
  const src = read(lang);
  const inherits = /^;\s*inherits:\s*(.+)$/m.exec(src)?.[1] ?? "";
  const parents = inherits
    .split(",")
    .map((s) => s.replace(/[()]/g, "").trim())
    .filter(Boolean);
  return [...parents.map((p) => flatten(p, seen)), `; ---- ${lang}\n${src.replace(/^;\s*(inherits|extends).*$/gm, "")}`].join("\n");
}

const LUA_CLASSES: Record<string, string> = { d: "0-9", a: "A-Za-z", l: "a-z", u: "A-Z", w: "A-Za-z0-9", s: "\\s", x: "0-9A-Fa-f", p: "!-/:-@[-`{-~" };

/** A Lua pattern as a JavaScript regex source (the subset the queries use). */
function luaToRegex(pat: string): string {
  let out = "";
  let inSet = false;
  for (let i = 0; i < pat.length; i++) {
    const c = pat.charAt(i);
    if (c === "%") {
      const n = pat.charAt(++i);
      const cls = LUA_CLASSES[n];
      if (cls) out += inSet ? cls : cls.startsWith("\\") ? cls : `[${cls}]`;
      else out += /[A-Za-z0-9]/.test(n) ? n : `\\${n}`;
    } else if (c === "[") {
      inSet = true;
      out += c;
    } else if (c === "]" && inSet) {
      inSet = false;
      out += c;
    } else if (c === "-" && !inSet) out += "*?";
    else out += c;
  }
  return out;
}

function convert(src: string): string {
  // Editor settings such as `bo.commentstring` mean nothing here, and web-tree-sitter rejects
  // `#set!` with three arguments.
  src = src.replace(/\s*\(#set! @[\w.]+ [\w.]+ "[^"]*"\)/g, "");
  return src.replace(/#lua-match\?(\s+@[\w.]+\s+)"((?:[^"\\]|\\.)*)"/g, (_m, cap: string, pat: string) => {
    const re = luaToRegex(pat.replace(/\\\\/g, "\\")).replace(/\\/g, "\\\\");
    return `#match?${cap}"${re}"`;
  });
}

mkdirSync(OUT, { recursive: true });
for (const [name, lang] of Object.entries(LANGS)) {
  const body = convert(flatten(lang));
  const head = `; Vendored from nvim-treesitter ${commit} (Apache-2.0) by scripts/vendor-tree-sitter-queries.ts; do not edit by hand.\n`;
  writeFileSync(join(OUT, `${name}.scm`), head + body.replace(/\n{3,}/g, "\n\n"));
  console.log(name, body.length);
}
