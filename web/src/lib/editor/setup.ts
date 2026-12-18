// Builds the CodeMirror 6 editor for the learner's solution: the language, the token theme,
// brackets, multi-cursor, smart indent, folding, search/replace, failing-test markers, and
// optional Vim and minimap (loaded on demand, so they cost nothing when off). Python also
// gets jedi smarts and ruff lint; JavaScript and TypeScript get CodeMirror's own completion.
// Colors come from tree-sitter once its grammar loads (Neovim's rules), Lezer until then.

import { autocompletion, closeBrackets, closeBracketsKeymap, completionKeymap, startCompletion } from "@codemirror/autocomplete";
import { defaultKeymap, history, historyKeymap, indentWithTab } from "@codemirror/commands";
import { cpp } from "@codemirror/lang-cpp";
import { java } from "@codemirror/lang-java";
import { javascript } from "@codemirror/lang-javascript";
import { python } from "@codemirror/lang-python";
import {
  bracketMatching,
  codeFolding,
  foldKeymap,
  indentOnInput,
  indentService,
  indentUnit,
  syntaxHighlighting,
  syntaxTree,
} from "@codemirror/language";
import { Compartment, EditorSelection, EditorState, Facet, Prec, type Extension } from "@codemirror/state";
import {
  Decoration,
  EditorView,
  ViewPlugin,
  crosshairCursor,
  drawSelection,
  dropCursor,
  highlightActiveLine,
  highlightActiveLineGutter,
  keymap,
  lineNumbers,
  rectangularSelection,
  type DecorationSet,
  type ViewUpdate,
} from "@codemirror/view";
import { LANGS, type Lang } from "../langs";
import { builtinSpans, synHighlighter, treeSpans, type Span } from "./highlight";
import type { LintReport } from "./lint";
import type { RuffApi } from "./ruff-client";
import { failingLines, markers, setFailures, setLintLines, type FailMark } from "./markers";
import type { EditorSettings } from "./settings";
import { closeSmartsPopups, completionSource, kindColumn, showDocsAtCursor, smartsExtensions, type Smarts } from "./smarts";
import { editorTheme } from "./theme";
import { loadHighlighter, readyHighlighter } from "./treesitter/load";
import type { TreeSitterHighlighter } from "./treesitter/highlighter";
import { treeSitterHighlighting } from "./treesitter/plugin";
import { wrapIndent } from "./wrap-indent";

export interface EditorOptions {
  parent: HTMLElement;
  doc: string;
  lang: Lang;
  settings: EditorSettings;
  smarts: Smarts;
  ruff: RuffApi;
  /** Mocks turn completion and hover docs off ("Interview mode"). */
  smartsAllowed: boolean;
  onChange(code: string): void;
  onCursor(line: number, col: number): void;
  onLint(r: LintReport): void;
  /** Vim `:w`. */
  onSave(): void;
  onVimMode(mode: string | null): void;
}

export interface CodeEditor {
  view: EditorView;
  code(): string;
  setCode(code: string): void;
  /** Switches the syntax, completion and lint to another language (the text is set separately). */
  setLang(lang: Lang): void;
  applySettings(s: EditorSettings): Promise<void>;
  setFailures(marks: FailMark[]): void;
  /** `ruff format`; false (and the text kept) on a syntax error. */
  format(): Promise<boolean>;
  /** F8 / Shift+F8 over lint problems and failing lines. Returns false when there are none. */
  cycleProblem(dir: 1 | -1): boolean;
  jumpTo(line: number): void;
  docsAtCursor(): void;
  insert(text: string): void;
  focus(): void;
  setReadOnly(on: boolean): void;
  destroy(): void;
}

const BUILTIN_MARK = Decoration.mark({ class: "sb" });

const builtins = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet;
    constructor(view: EditorView) {
      this.decorations = this.build(view);
    }
    update(u: ViewUpdate) {
      if (u.docChanged || u.viewportChanged || syntaxTree(u.startState) !== syntaxTree(u.state)) this.decorations = this.build(u.view);
    }
    build(view: EditorView): DecorationSet {
      const tree = syntaxTree(view.state);
      const code = view.state.doc.toString();
      const marks = view.visibleRanges.flatMap(({ from, to }) => builtinSpans(code, tree, from, to));
      return Decoration.set(marks.map((s) => BUILTIN_MARK.range(s.from, s.to)), true);
    }
  },
  { decorations: (v) => v.decorations },
);

type MinimapSpans = (state: EditorState) => { from: number; to: number; tags: string }[];

/** How the minimap colors the doc: the same spans the editor paints, so the two always agree. */
const minimapColors = Facet.define<MinimapSpans, MinimapSpans | null>({ combine: (v) => v[0] ?? null });

const asTags = (spans: Span[]) => spans.map((s) => ({ from: s.from, to: s.to, tags: s.cls }));

/** After `return`, `pass`, `continue`, `break` or `raise`, the next line dedents. */
const dedentAfterExit = indentService.of((cx, pos) => {
  // On Enter, `lineAt(pos, -1)` is the text before the simulated break.
  const line = cx.lineAt(pos, -1);
  if (pos === line.from || !/^\s*(return|pass|continue|break|raise)\b/.test(line.text)) return undefined;
  return Math.max(0, cx.lineIndent(line.from, -1) - cx.unit);
});

export function createEditor(o: EditorOptions): CodeEditor {
  const vimC = new Compartment();
  const miniC = new Compartment();
  const wrapC = new Compartment();
  const tabC = new Compartment();
  const completeC = new Compartment();
  const roC = new Compartment();
  const lazyC = new Compartment();
  const langC = new Compartment();
  const lintC = new Compartment();
  const colorC = new Compartment();
  let forEachDiagnostic: typeof import("@codemirror/lint").forEachDiagnostic | null = null;
  let settings = o.settings;
  let vimOn = false;
  let miniOn = false;
  let lang = o.lang;
  let lintExt: Extension | null = null;

  const completion = (on: boolean): Extension =>
    !on || !o.smartsAllowed
      ? []
      : lang === "python"
        ? [
            autocompletion({ override: [completionSource(o.smarts)], addToOptions: [kindColumn], icons: false, activateOnTypingDelay: 60 }),
            smartsExtensions(o.smarts),
          ]
        : autocompletion({ icons: false, activateOnTypingDelay: 60 });

  const syntax = (l: Lang): Extension => (l === "python" ? [python(), dedentAfterExit] : l === "cpp" ? cpp() : l === "java" ? java() : javascript({ typescript: l === "typescript" }));
  const treeSitterColors = (hl: TreeSitterHighlighter): Extension => [
    treeSitterHighlighting(hl),
    minimapColors.of((s) => asTags(hl.highlight(s.doc.toString()))),
  ];
  const colors = (l: Lang): Extension => {
    const hl = readyHighlighter(l);
    if (hl) return treeSitterColors(hl);
    return [
      syntaxHighlighting(synHighlighter),
      l === "python" ? builtins : [],
      minimapColors.of((s) => asTags(treeSpans(s.doc.toString(), syntaxTree(s), l === "python"))),
    ];
  };
  let destroyed = false;
  const upgradeColors = (l: Lang) => {
    if (readyHighlighter(l)) return;
    void loadHighlighter(l).then((hl) => {
      if (hl && l === lang && !destroyed) view.dispatch({ effects: colorC.reconfigure(treeSitterColors(hl)) });
    });
  };
  const lint = (): Extension => (lang === "python" && lintExt ? lintExt : []);
  const label = (l: Lang) => EditorView.contentAttributes.of({ "aria-label": `Code editor, ${LANGS[l].label}` });

  const tabs = (n: number): Extension => [indentUnit.of(" ".repeat(n)), EditorState.tabSize.of(n)];

  const state = EditorState.create({
    doc: o.doc,
    extensions: [
      vimC.of([]),
      lineNumbers(),
      markers,
      highlightActiveLineGutter(),
      history(),
      drawSelection(),
      dropCursor(),
      EditorState.allowMultipleSelections.of(true),
      indentOnInput(),
      colorC.of(colors(lang)),
      bracketMatching(),
      closeBrackets(),
      codeFolding({ placeholderText: "…" }),
      rectangularSelection(),
      crosshairCursor(),
      highlightActiveLine(),
      // Search and lint arrive a moment after the editor (they never block typing).
      lazyC.of([]),
      lintC.of([]),
      langC.of([syntax(lang), label(lang)]),
      completeC.of(completion(settings.autocomplete)),
      tabC.of(tabs(settings.tabSize)),
      wrapC.of(settings.wrap ? [EditorView.lineWrapping, wrapIndent] : []),
      miniC.of([]),
      roC.of([]),
      Prec.high(
        keymap.of([
          {
            key: "Escape",
            run: (v) => closeSmartsPopups(v),
          },
        ]),
      ),
      keymap.of([
        ...closeBracketsKeymap,
        ...defaultKeymap.filter((b) => b.key !== "Mod-Enter" && b.key !== "Mod-i"),
        ...historyKeymap,
        ...foldKeymap,
        ...completionKeymap,
        { key: "Ctrl-Space", run: startCompletion },
        indentWithTab,
      ]),
      editorTheme,
      EditorView.contentAttributes.of({ spellcheck: "false", autocapitalize: "off", autocorrect: "off" }),
      EditorView.updateListener.of((u) => {
        if (u.docChanged) o.onChange(u.state.doc.toString());
        if (u.docChanged || u.selectionSet) {
          const head = u.state.selection.main.head;
          const line = u.state.doc.lineAt(head);
          o.onCursor(line.number, head - line.from + 1);
        }
      }),
    ],
  });

  const view = new EditorView({ state, parent: o.parent });
  upgradeColors(lang);
  void Promise.all([import("@codemirror/search"), import("@codemirror/lint"), import("./lint")]).then(([s, cmLint, l]) => {
    forEachDiagnostic = cmLint.forEachDiagnostic;
    lintExt = l.ruffLinter(o.ruff, o.onLint);
    view.dispatch({
      effects: [lazyC.reconfigure([s.search({ top: true }), s.highlightSelectionMatches(), keymap.of(s.searchKeymap)]), lintC.reconfigure(lint())],
    });
  });

  async function vimExtension(): Promise<Extension> {
    const m = await import("@replit/codemirror-vim");
    m.Vim.defineEx("write", "w", () => o.onSave());
    queueMicrotask(() => {
      const cm = m.getCM(view);
      o.onVimMode("normal");
      cm?.on("vim-mode-change", (e: { mode: string; subMode?: string }) => o.onVimMode(e.subMode ? `${e.mode} ${e.subMode}` : e.mode));
    });
    return m.vim({ status: false });
  }

  async function minimapExtension(): Promise<Extension> {
    const m = await import("@replit/codemirror-minimap");
    return m.showMinimap.compute(["doc", minimapColors], (s) => ({
      create: () => ({ dom: document.createElement("div") }),
      displayText: "blocks",
      showOverlay: "mouse-over",
      highlights: s.facet(minimapColors),
    }));
  }

  const editor: CodeEditor = {
    view,
    code: () => view.state.doc.toString(),
    setCode(code) {
      view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: code }, selection: { anchor: 0 } });
    },
    setLang(l) {
      if (l === lang) return;
      lang = l;
      view.dispatch({
        effects: [
          langC.reconfigure([syntax(l), label(l)]),
          colorC.reconfigure(colors(l)),
          completeC.reconfigure(completion(settings.autocomplete)),
          lintC.reconfigure(lint()),
          setLintLines.of(new Map()),
          setFailures.of([]),
        ],
      });
      upgradeColors(l);
    },
    async applySettings(s) {
      settings = s;
      const effects = [
        tabC.reconfigure(tabs(s.tabSize)),
        wrapC.reconfigure(s.wrap ? [EditorView.lineWrapping, wrapIndent] : []),
        completeC.reconfigure(completion(s.autocomplete)),
      ];
      if (s.vim !== vimOn) {
        effects.push(vimC.reconfigure(s.vim ? await vimExtension() : []));
        vimOn = s.vim;
        if (!s.vim) o.onVimMode(null);
      }
      if (s.minimap !== miniOn) {
        effects.push(miniC.reconfigure(s.minimap ? await minimapExtension() : []));
        miniOn = s.minimap;
      }
      view.dispatch({ effects });
    },
    setFailures(marks) {
      view.dispatch({ effects: setFailures.of(marks) });
    },
    async format() {
      if (lang !== "python") return false;
      const before = view.state.doc.toString();
      let after: string;
      try {
        after = await o.ruff.format(before);
      } catch {
        return false;
      }
      if (view.state.doc.toString() !== before || after === before) return after === before;
      const head = view.state.selection.main.head;
      const line = view.state.doc.lineAt(head);
      const col = head - line.from;
      const newDoc = EditorState.create({ doc: after }).doc;
      const l = newDoc.line(Math.min(line.number, newDoc.lines));
      view.dispatch({
        changes: { from: 0, to: view.state.doc.length, insert: after },
        selection: EditorSelection.cursor(Math.min(l.from + col, l.to)),
      });
      return true;
    },
    cycleProblem(dir) {
      const st = view.state;
      const targets = new Set<number>();
      forEachDiagnostic?.(st, (d) => targets.add(d.from));
      for (const n of failingLines(st)) targets.add(st.doc.line(n).from);
      const list = [...targets].sort((a, b) => a - b);
      if (!list.length) return false;
      const head = st.selection.main.head;
      const lineStart = st.doc.lineAt(head).from;
      const pick =
        dir === 1 ? (list.find((p) => p > head && st.doc.lineAt(p).from !== lineStart) ?? list[0]!) : ([...list].reverse().find((p) => p < lineStart) ?? list[list.length - 1]!);
      view.dispatch({ selection: { anchor: pick }, effects: EditorView.scrollIntoView(pick, { y: "center" }) });
      view.focus();
      return true;
    },
    jumpTo(line) {
      const l = view.state.doc.line(Math.min(Math.max(1, line), view.state.doc.lines));
      const at = l.from + (/^\s*/.exec(l.text)?.[0].length ?? 0);
      view.dispatch({ selection: { anchor: at }, effects: EditorView.scrollIntoView(at, { y: "center" }) });
      view.focus();
    },
    docsAtCursor() {
      void showDocsAtCursor(view, o.smarts);
    },
    insert(text) {
      if (text === "\t") {
        indentWithTab.run?.(view);
        return;
      }
      view.dispatch(view.state.replaceSelection(text));
      view.focus();
    },
    focus: () => view.focus(),
    setReadOnly(on) {
      view.dispatch({ effects: roC.reconfigure(on ? [EditorState.readOnly.of(true), EditorView.editable.of(false)] : []) });
    },
    destroy() {
      destroyed = true;
      view.destroy();
    },
  };
  if (settings.vim || settings.minimap) void editor.applySettings(settings);
  return editor;
}
