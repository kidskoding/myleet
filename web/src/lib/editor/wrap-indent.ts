import { countColumn, RangeSetBuilder, type Extension } from "@codemirror/state";
import { Decoration, EditorView, ViewPlugin, type DecorationSet, type ViewUpdate } from "@codemirror/view";

/** Columns of leading whitespace, or 0 for a blank line (nothing there to wrap). */
export const leadColumns = (text: string, tabSize: number): number => {
  const lead = text.length - text.trimStart().length;
  return lead === text.length ? 0 : countColumn(text.slice(0, lead), tabSize);
};

const decos = new Map<number, Decoration>();
const deco = (cols: number): Decoration => {
  let d = decos.get(cols);
  if (!d) {
    d = Decoration.line({ attributes: { style: `--wrap-indent: ${cols}ch` } });
    decos.set(cols, d);
  }
  return d;
};

function build(view: EditorView): DecorationSet {
  const out = new RangeSetBuilder<Decoration>();
  const { doc, tabSize } = view.state;
  for (const { from, to } of view.visibleRanges) {
    for (let pos = from; pos <= to; ) {
      const line = doc.lineAt(pos);
      const cols = leadColumns(line.text, tabSize);
      if (cols) out.add(line.from, line.from, deco(cols));
      pos = line.to + 1;
    }
  }
  return out.finish();
}

/** With line wrapping on, a wrapped line continues under its own indentation instead of at column 0. */
export const wrapIndent: Extension = [
  ViewPlugin.fromClass(
    class {
      decorations: DecorationSet;
      constructor(view: EditorView) {
        this.decorations = build(view);
      }
      update(u: ViewUpdate) {
        if (u.docChanged || u.viewportChanged || u.startState.tabSize !== u.state.tabSize) this.decorations = build(u.view);
      }
    },
    { decorations: (v) => v.decorations },
  ),
  // The first visual row pulls back by the indent so its own whitespace draws it; later rows start at the indent.
  EditorView.theme({ ".cm-line[style*='--wrap-indent']": { paddingLeft: "calc(4px + var(--wrap-indent))", textIndent: "calc(-1 * var(--wrap-indent))" } }),
];
