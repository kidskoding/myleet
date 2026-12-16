import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { Language, Parser, Query } from "web-tree-sitter";
import { beforeAll, describe, expect, it } from "vitest";
import { TreeSitterHighlighter } from "./highlighter";
import cppQuery from "./queries/cpp.scm?raw";
import javaQuery from "./queries/java.scm?raw";
import javascriptQuery from "./queries/javascript.scm?raw";
import pythonQuery from "./queries/python.scm?raw";
import typescriptQuery from "./queries/typescript.scm?raw";

const require = createRequire(import.meta.url);

async function highlighter(wasm: string, query: string): Promise<TreeSitterHighlighter> {
  const language = await Language.load(readFileSync(require.resolve(wasm)));
  const parser = new Parser();
  parser.setLanguage(language);
  return new TreeSitterHighlighter(parser, new Query(language, query));
}

/** The class painted on each listed piece of text, found left to right. */
function classes(hl: TreeSitterHighlighter, code: string, words: string[]): (string | undefined)[] {
  const spans = hl.highlight(code);
  let at = 0;
  return words.map((w) => {
    const i = code.indexOf(w, at);
    at = i + w.length;
    return spans.find((s) => s.from <= i && i < s.to)?.cls;
  });
}

let python: TreeSitterHighlighter;
let javascript: TreeSitterHighlighter;
let typescript: TreeSitterHighlighter;
let cpp: TreeSitterHighlighter;
let java: TreeSitterHighlighter;

beforeAll(async () => {
  await Parser.init({ wasmBinary: new Uint8Array(readFileSync(require.resolve("web-tree-sitter/web-tree-sitter.wasm"))).buffer });
  python = await highlighter("tree-sitter-python/tree-sitter-python.wasm", pythonQuery);
  javascript = await highlighter("tree-sitter-javascript/tree-sitter-javascript.wasm", javascriptQuery);
  typescript = await highlighter("tree-sitter-typescript/tree-sitter-typescript.wasm", typescriptQuery);
  cpp = await highlighter("tree-sitter-cpp/tree-sitter-cpp.wasm", cppQuery);
  java = await highlighter("tree-sitter-java/tree-sitter-java.wasm", javaQuery);
});

describe("tree-sitter colors", () => {
  it("colors Python the way Neovim does", () => {
    const code = "def f(self, a: List[int]) -> None:\n    return self.x + len(a)\n";
    expect(classes(python, code, ["def", "f", "a", "List", "int", "None", "self", "x", "len"])).toEqual([
      "sk",
      "sd",
      "sa",
      "sy",
      "sk",
      "sn",
      "sb",
      "sv",
      "sb",
    ]);
  });

  it("keeps a template string's own text a string around its placeholders", () => {
    const code = "const s = `a${b}c`;";
    expect(classes(javascript, code, ["a", "${", "b", "}", "c"])).toEqual(["ss", "se", undefined, "se", "ss"]);
  });

  it("colors TypeScript types and method calls", () => {
    const code = "const m = new Map<string, number>();\nm.has(1);";
    expect(classes(typescript, code, ["Map", "string", "has"])).toEqual(["sy", "sk", "sf"]);
  });

  it("counts offsets in UTF-16 like the editor", () => {
    const code = 's = "é😀"\nx = len(s)';
    expect(classes(python, code, ["len"])).toEqual(["sb"]);
  });
  it("colors a C++ solution class", () => {
    const code = "class Solution {\npublic:\n    int count(vector<int>& nums, int k) {\n        return nums.size() + k;\n    }\n};\n";
    expect(classes(cpp, code, ["class", "Solution", "public", "int", "count", "vector", "k", "size"])).toEqual(["sk", "sy", "sk", "sk", "sd", "sy", "sa", "sf"]);
  });
  it("colors a Java solution class", () => {
    const code = "class Solution {\n    public int count(List<Integer> nums, int k) {\n        return nums.size() + k;\n    }\n}\n";
    expect(classes(java, code, ["class", "Solution", "public", "int", "count", "List", "k", "size"])).toEqual(["sk", "sy", "sk", "sk", "sd", "sy", "sa", "sf"]);
  });
});
