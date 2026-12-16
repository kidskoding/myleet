// Loads tree-sitter and one language's grammar in the browser, only when that language is
// picked. The runtime (about 85 KB compressed) and each grammar (Python about 65 KB, JavaScript
// 50 KB, TypeScript 135 KB, C++ 275 KB, Java 50 KB) are separate files the browser caches for a year. Until a load
// finishes, or if it fails, the editor keeps its Lezer colors.

import type { Lang } from "../../langs";
import type { TreeSitterHighlighter } from "./highlighter";

interface Grammar {
  wasm: () => Promise<{ default: string }>;
  query: () => Promise<{ default: string }>;
}

const GRAMMARS: Record<Lang, Grammar> = {
  python: {
    wasm: () => import("tree-sitter-python/tree-sitter-python.wasm?url"),
    query: () => import("./queries/python.scm?raw"),
  },
  javascript: {
    wasm: () => import("tree-sitter-javascript/tree-sitter-javascript.wasm?url"),
    query: () => import("./queries/javascript.scm?raw"),
  },
  typescript: {
    wasm: () => import("tree-sitter-typescript/tree-sitter-typescript.wasm?url"),
    query: () => import("./queries/typescript.scm?raw"),
  },
  cpp: {
    wasm: () => import("tree-sitter-cpp/tree-sitter-cpp.wasm?url"),
    query: () => import("./queries/cpp.scm?raw"),
  },
  java: {
    wasm: () => import("tree-sitter-java/tree-sitter-java.wasm?url"),
    query: () => import("./queries/java.scm?raw"),
  },
};

let runtime: Promise<typeof import("web-tree-sitter")> | null = null;

function loadRuntime(): Promise<typeof import("web-tree-sitter")> {
  runtime ??= Promise.all([import("web-tree-sitter"), import("web-tree-sitter/web-tree-sitter.wasm?url")]).then(async ([ts, wasm]) => {
    await ts.Parser.init({ locateFile: () => wasm.default });
    return ts;
  });
  runtime.catch(() => (runtime = null));
  return runtime;
}

const loading = new Map<Lang, Promise<TreeSitterHighlighter | null>>();
const ready = new Map<Lang, TreeSitterHighlighter>();

/** The highlighter for `lang`, loading it on first use; null when it can't load (offline, old browser). */
export function loadHighlighter(lang: Lang): Promise<TreeSitterHighlighter | null> {
  let p = loading.get(lang);
  if (p) return p;
  const g = GRAMMARS[lang];
  const started = performance.now();
  p = Promise.all([loadRuntime(), g.wasm(), g.query(), import("./highlighter")])
    .then(async ([ts, wasm, query, { TreeSitterHighlighter }]) => {
      const language = await ts.Language.load(wasm.default);
      const parser = new ts.Parser();
      parser.setLanguage(language);
      const hl = new TreeSitterHighlighter(parser, new ts.Query(language, query.default));
      ready.set(lang, hl);
      performance.measure(`tree-sitter ${lang}`, { start: started });
      return hl;
    })
    .catch((e: unknown) => {
      console.warn(`tree-sitter: ${lang} colors unavailable, keeping the basic ones`, e);
      loading.delete(lang);
      return null;
    });
  loading.set(lang, p);
  return p;
}

/** The highlighter for `lang` if it has already loaded. */
export function readyHighlighter(lang: Lang): TreeSitterHighlighter | null {
  return ready.get(lang) ?? null;
}
