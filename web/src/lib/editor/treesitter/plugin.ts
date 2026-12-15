// The CodeMirror side of tree-sitter coloring: reparses on every edit (a 60-line solution takes
// about a millisecond) and marks only what's on screen.

import type { Extension } from "@codemirror/state";
import { Decoration, ViewPlugin, type DecorationSet, type EditorView, type ViewUpdate } from "@codemirror/view";
import type { Tree } from "web-tree-sitter";
import type { TreeSitterHighlighter } from "./highlighter";

const marks = new Map<string, Decoration>();
const mark = (cls: string) => {
  let m = marks.get(cls);
  if (!m) marks.set(cls, (m = Decoration.mark({ class: cls })));
  return m;
};

export function treeSitterHighlighting(hl: TreeSitterHighlighter): Extension {
  return ViewPlugin.fromClass(
    class {
      tree: Tree | null;
      decorations: DecorationSet;
      constructor(view: EditorView) {
        this.tree = hl.parse(view.state.doc.toString());
        this.decorations = this.build(view);
      }
      update(u: ViewUpdate) {
        if (u.docChanged) {
          this.tree?.delete();
          this.tree = hl.parse(u.state.doc.toString());
        }
        if (u.docChanged || u.viewportChanged) this.decorations = this.build(u.view);
      }
      build(view: EditorView): DecorationSet {
        if (!this.tree) return Decoration.none;
        const code = view.state.doc.toString();
        const ranges = view.visibleRanges.flatMap(({ from, to }) => hl.spans(this.tree!, code, from, to));
        return Decoration.set(
          ranges.map((s) => mark(s.cls).range(s.from, s.to)),
          true,
        );
      }
      destroy() {
        this.tree?.delete();
      }
    },
    { decorations: (v) => v.decorations },
  );
}
