// Tree-sitter at build time, for the server-rendered starter, so the first paint already has
// the colors the editor will show. Node reads the runtime and grammar from node_modules.

import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { Language, Parser, Query } from "web-tree-sitter";
import { TreeSitterHighlighter } from "./highlighter";
import query from "./queries/python.scm?raw";

const require = createRequire(import.meta.url);
let python: Promise<TreeSitterHighlighter | null> | null = null;

/** Python's highlighter, or null if it can't load (the page then falls back to Lezer). */
export function serverPython(): Promise<TreeSitterHighlighter | null> {
  python ??= (async () => {
    await Parser.init({ wasmBinary: new Uint8Array(readFileSync(require.resolve("web-tree-sitter/web-tree-sitter.wasm"))).buffer });
    const language = await Language.load(readFileSync(require.resolve("tree-sitter-python/tree-sitter-python.wasm")));
    const parser = new Parser();
    parser.setLanguage(language);
    return new TreeSitterHighlighter(parser, new Query(language, query));
  })().catch((e: unknown) => {
    console.warn("tree-sitter: Python unavailable at build, using Lezer for the starter", e);
    return null;
  });
  return python;
}
