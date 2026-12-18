// The step-through viewer: runs a block of Python in the page's Pyodide worker, records it
// line by line (runner/trace.py) and plays it back beside the code. lib/viz/scene decides what
// each step shows; this draws it. Cells, pointers and nodes keep their elements from step to
// step (keyed with reconcile), so a pointer slides to its new cell instead of being redrawn.
import { batch, createContext, createEffect, createMemo, createSignal, createUniqueId, For, Index, Match, onCleanup, onMount, Show, Switch, useContext, type JSX } from "solid-js";
import { createStore, reconcile } from "solid-js/store";
import { render } from "solid-js/web";
import type { Trace } from "../../lib/runner/types";
import { highlightLines, keepOps } from "../../lib/editor/highlight";
import { argsProblem, MAX_ARGS, ownPlan, ownProgram, type OwnPlan } from "../../lib/viz/own-input";
import { buildScene, codeUse, paramsOf, type Cell, type Scene, type Struct } from "../../lib/viz/scene";
import { icon } from "../../lib/ui/icons";
import { raw } from "../plan/raw";
import "./viz.css";

export interface StepSource {
  code: string;
  /** Code that runs first, untraced. */
  before?: string[];
  /** The block's lines as highlighted HTML, one per line. */
  lines: string[];
}

export interface StepOptions {
  /** Called when the learner closes the viewer. */
  onClose?: () => void;
  /** Records the run; the notes page uses the shared Pyodide runner. */
  record: (src: StepSource) => Promise<Trace | null>;
  /** What to say on the last step of a finished run, in place of the default. */
  endNote?: (trace: Trace) => EndNote | null;
  /** Shown when the run recorded no lines at all, in place of the default. */
  emptyNote?: string;
  /** Shown while recording, in place of the first-load note about downloading Python. */
  loadingNote?: string;
  /** Offers "Try your own input": the learner runs one of the code's functions on values they type. */
  own?: OwnOptions;
}

export interface OwnOptions {
  /** Records the program built from the learner's input; `record` when left out. */
  record?: (src: StepSource) => Promise<Trace | null>;
  /** Calls to offer first, such as `two_sum([3, 3], 6)` from a failing test. */
  seeds?: string[];
  /** Keep all of `code` in the program, as the workspace does with the learner's solution. */
  whole?: boolean;
  /** Where the examples come from, for the line under the input. */
  examplesLabel?: string;
  /** What the learner goes back to from their own input: "Back to the <name>". */
  name?: string;
  /** Called with the learner's call as code when their own input starts showing, and null when the original does again. */
  onChange?: (call: string | null) => void;
}

export interface EndNote {
  /** May wrap code in backticks. */
  text: string;
  bad?: boolean;
  /** A wrong answer: shown as the two values side by side under `text`. */
  answer?: { got: string; expected: string };
  /** Neither a pass nor a fail, such as what the learner's own input returned. */
  plain?: boolean;
}

const PLAY_MS = 750;
const HUES = ["blue", "peach", "green", "mauve", "teal", "pink", "yellow", "sky"];

/** Pointer colours, given out in the order names first appear, so `left` and `right` never share one and keep theirs while stepping. */
export function hues(): (name: string) => string {
  const given = new Map<string, string>();
  return (name) => {
    let h = given.get(name);
    if (!h) given.set(name, (h = HUES[given.size % HUES.length] as string));
    return h;
  };
}

const HueCtx = createContext(hues());

/** Backticks become code chips. Punctuation right after a chip stays on its line. */
function rich(text: string): JSX.Element {
  const parts = text.split("`");
  const out: JSX.Element[] = [];
  for (let i = 0; i < parts.length; i++) {
    let part = parts[i] ?? "";
    if (i % 2 === 0) {
      if (i > 0) part = part.replace(/^[,.;:)]+/, "");
      if (part) out.push(part);
      continue;
    }
    const tail = /^[,.;:)]+/.exec(parts[i + 1] ?? "")?.[0];
    out.push(tail ? <span class="stp-nowrap"><code>{part}</code>{tail}</span> : <code>{part}</code>);
  }
  return <>{out}</>;
}

const kindName: Record<Struct["kind"], string> = {
  array: "list",
  grid: "grid",
  map: "dict",
  set: "set",
  stack: "stack",
  queue: "queue",
  tree: "tree",
  linked: "linked list",
  object: "object",
};

function caption(s: Struct): string {
  if (s.kind === "array") return s.chars ? "string" : s.total > s.cells.length ? `list of ${s.total}, first ${s.cells.length} shown` : "list";
  if (s.kind === "tree") return s.heap ? "the same heap, drawn as a tree" : s.nodes.some((n) => n.end) || s.edges.some((e) => e.label) ? "trie" : "tree";
  if (s.kind === "map") return s.cls === "dict" ? "dict" : s.cls;
  if (s.kind === "grid") return `grid, ${s.rows.length} by ${s.cols}`;
  if (s.kind === "object") return s.cls;
  if (s.kind === "stack") return "stack, top first";
  if (s.kind === "linked") return s.chains.length > 1 ? `linked nodes in ${s.chains.length} chains` : "linked list";
  if (s.kind === "queue") return "queue, front first";
  return kindName[s.kind];
}

/** Cells share one width, sized for the longest value, so pointers line up by index. */
function pitchOf(cells: Cell[]): string {
  const ch = Math.min(14, Math.max(2, ...cells.map((c) => c.text.length)));
  // JetBrains Mono at 13px advances about 0.5rem a character.
  return `${(ch * 0.5 + 1.25).toFixed(2)}rem`;
}

function ArrayView(props: { s: Extract<Struct, { kind: "array" }> }) {
  const hue = useContext(HueCtx);
  const lanes = createMemo(() => {
    const seen = new Map<number, number>();
    return props.s.pointers.map((p) => {
      const lane = seen.get(p.at) ?? 0;
      seen.set(p.at, lane + 1);
      return lane;
    });
  });
  const depth = () => Math.max(0, ...lanes()) + 1;
  const past = () => props.s.pointers.some((p) => p.at >= props.s.cells.length);
  return (
    <div class="stp-arr" style={{ "--pitch": pitchOf(props.s.cells), "--lanes": props.s.pointers.length ? depth() : 0 }}>
      <div class="stp-ptrs" aria-hidden="true">
        <For each={props.s.pointers}>
          {(p, i) => (
            <span class={`stp-ptr hue-${hue(p.name)}`} classList={{ moved: p.changed }} style={{ "--at": p.at, "--lane": lanes()[i()] ?? 0 }}>
              {p.label ?? p.name}
            </span>
          )}
        </For>
      </div>
      <div class="stp-row">
        <Show when={props.s.window}>{(w) => <span class="stp-window" style={{ "--from": w()[0], "--to": w()[1] }} aria-hidden="true" />}</Show>
        <Index each={props.s.cells}>
          {(c, i) => (
            <span class="stp-cell" classList={{ changed: c().changed, chars: props.s.chars }} aria-label={`index ${i}: ${c().text}`}>
              {c().text}
            </span>
          )}
        </Index>
        <Show when={past()}>
          <span class="stp-cell ghost" aria-hidden="true" />
        </Show>
        <Show when={!props.s.cells.length && !past()}>
          <span class="stp-empty">empty</span>
        </Show>
      </div>
      <div class="stp-idx" aria-hidden="true">
        <Index each={props.s.cells}>{(_, i) => <span>{i}</span>}</Index>
      </div>
      <Show when={props.s.pointers.length}>
        <p class="visually-hidden">{props.s.pointers.map((p) => `${p.label ?? p.name} at index ${p.at}`).join(", ")}</p>
      </Show>
    </div>
  );
}

function GridView(props: { s: Extract<Struct, { kind: "grid" }> }) {
  const seenBy = () => props.s.rows.flat().find((c) => c.seen)?.seen;
  const queuedBy = () => props.s.rows.flat().find((c) => c.queued)?.queued;
  const pitch = () => pitchOf(props.s.rows.flat());
  return (
    <div class="stp-grid-wrap">
      <div class="stp-grid" style={{ "--cols": props.s.cols, "--pitch": pitch() }} role="table" aria-label={props.s.label}>
        <div class="stp-grid-row" role="row" aria-hidden="true">
          <span class="stp-gh corner" />
          <Index each={Array.from({ length: props.s.cols })}>
            {(_, c) => (
              <span class="stp-gh" classList={{ on: props.s.col?.at === c }}>
                <Show when={props.s.col?.at === c}>
                  <b>{props.s.col?.name}</b>
                </Show>
                {c}
              </span>
            )}
          </Index>
        </div>
        <Index each={props.s.rows}>
          {(row, r) => (
            <div class="stp-grid-row" role="row">
              <span class="stp-gh" classList={{ on: props.s.row?.at === r }} aria-hidden="true">
                <Show when={props.s.row?.at === r}>
                  <b>{props.s.row?.name}</b>
                </Show>
                {r}
              </span>
              <Index each={Array.from({ length: props.s.cols })}>
                {(_, c) => {
                  const cell = () => row()[c];
                  return (
                    <span
                      class="stp-cell"
                      role="cell"
                      classList={{
                        changed: !!cell()?.changed,
                        focus: props.s.focus?.[0] === r && props.s.focus?.[1] === c,
                        seen: !!cell()?.seen,
                        queued: !!cell()?.queued,
                        hole: !cell(),
                      }}
                    >
                      {cell()?.text ?? ""}
                    </span>
                  );
                }}
              </Index>
            </div>
          )}
        </Index>
      </div>
      <Show when={seenBy() || queuedBy()}>
        <p class="stp-legend">
          <Show when={seenBy()}>
            <span>
              <i class="sw seen" />
              In <code>{seenBy()}</code>
            </span>
          </Show>
          <Show when={queuedBy()}>
            <span>
              <i class="sw queued" />
              Waiting in <code>{queuedBy()}</code>
            </span>
          </Show>
        </p>
      </Show>
    </div>
  );
}

function MapView(props: { s: Extract<Struct, { kind: "map" }> }) {
  return (
    <Show when={props.s.entries.length} fallback={<span class="stp-empty">empty</span>}>
      <table class="stp-map">
        <thead class="visually-hidden">
          <tr>
            <th>Key</th>
            <th>Value</th>
          </tr>
        </thead>
        <tbody>
          <For each={props.s.entries}>
            {(e) => (
              <tr classList={{ added: e.added, changed: e.changed }}>
                <td>{e.k}</td>
                <td>{e.v}</td>
              </tr>
            )}
          </For>
        </tbody>
      </table>
      <Show when={props.s.total > props.s.entries.length}>
        <p class="stp-more">and {props.s.total - props.s.entries.length} more</p>
      </Show>
    </Show>
  );
}

function ItemsView(props: { s: Extract<Struct, { kind: "set" | "stack" | "queue" }> }) {
  const items = () => (props.s.kind === "stack" ? [...props.s.items].reverse() : props.s.items);
  return (
    <div class={`stp-items ${props.s.kind}`}>
      <Show when={props.s.items.length} fallback={<span class="stp-empty">empty</span>}>
        <For each={items()}>
          {(c, i) => (
            <span class="stp-item" classList={{ changed: c.changed }}>
              {c.text}
              <Show when={props.s.kind === "stack" && i() === 0}>
                <span class="stp-end">top</span>
              </Show>
              <Show when={props.s.kind === "queue" && i() === 0}>
                <span class="stp-end">front</span>
              </Show>
            </span>
          )}
        </For>
      </Show>
      <Show when={props.s.total > props.s.items.length}>
        <span class="stp-more">and {props.s.total - props.s.items.length} more</span>
      </Show>
    </div>
  );
}

const NODE_Y = 60;

function TreeView(props: { s: Extract<Struct, { kind: "tree" }> }) {
  const hue = useContext(HueCtx);
  const pos = createMemo(() => new Map(props.s.nodes.map((n) => [n.key, n])));
  const tags = createMemo(() => {
    const m = new Map<string, string[]>();
    for (const p of props.s.pointers) m.set(p.node, [...(m.get(p.node) ?? []), p.name]);
    return m;
  });
  const moved = createMemo(() => new Set(props.s.pointers.filter((p) => p.changed).map((p) => p.node)));
  // Wide values, like a heap of tuples, spread the columns so pills don't touch.
  const nodeX = createMemo(() => Math.max(52, Math.min(150, Math.max(0, ...props.s.nodes.map((n) => n.text.length)) * 8 + 28)));
  const w = () => Math.max(1, props.s.width) * nodeX();
  const h = () => (props.s.depth + 1) * NODE_Y;
  const at = (k: string) => {
    const n = pos().get(k);
    return n ? { x: n.x * nodeX() + nodeX() / 2, y: n.y * NODE_Y + 22 } : { x: 0, y: 0 };
  };
  return (
    <div class="stp-tree-scroll">
      <div class="stp-tree" style={{ width: `${w()}px`, height: `${h() + 4}px` }}>
        <svg class="stp-edges" width={w()} height={h()} aria-hidden="true">
          <For each={props.s.edges}>
            {(e) => {
              const a = () => at(e.from);
              const b = () => at(e.to);
              return (
                <g>
                  <line x1={a().x} y1={a().y} x2={b().x} y2={b().y} />
                  <Show when={e.label}>
                    <text x={(a().x + b().x) / 2 + (b().x >= a().x ? 7 : -7)} y={(a().y + b().y) / 2 + 2} text-anchor={b().x >= a().x ? "start" : "end"}>
                      {e.label}
                    </text>
                  </Show>
                </g>
              );
            }}
          </For>
        </svg>
        <For each={props.s.nodes}>
          {(n) => (
            <span
              class="stp-node"
              classList={{ changed: n.changed, stacked: n.onStack, pointed: tags().has(n.key), end: n.end, moved: moved().has(n.key), empty: !n.text }}
              style={{ transform: `translate(${n.x * nodeX() + nodeX() / 2}px, ${n.y * NODE_Y + 22}px)` }}
            >
              <span class="stp-node-dot">{n.text}</span>
              <Show when={tags().get(n.key)}>{(t) => <span class={`stp-node-tag hue-${hue(t()[0] as string)}`}>{t().join(", ")}</span>}</Show>
            </span>
          )}
        </For>
      </div>
      <Show when={props.s.more}>
        <p class="stp-more">Showing the first 63 nodes</p>
      </Show>
    </div>
  );
}

function LinkedView(props: { s: Extract<Struct, { kind: "linked" }> }) {
  const hue = useContext(HueCtx);
  const tags = createMemo(() => {
    const m = new Map<string, string[]>();
    for (const p of props.s.pointers) m.set(p.node, [...(m.get(p.node) ?? []), p.name]);
    return m;
  });
  const textOf = (key: string) => props.s.chains.flatMap((c) => c.nodes).find((n) => n.key === key)?.text ?? "";
  return (
    <div class="stp-chains">
      <For each={props.s.chains}>
        {(ch) => (
          <div class="stp-chain">
            <For each={ch.nodes}>
              {(n) => (
                <span class="stp-link">
                  <span class="stp-lnode" classList={{ changed: n.changed }}>
                    <Show when={tags().get(n.key)}>{(t) => <span class={`stp-node-tag hue-${hue(t()[0] as string)}`}>{t().join(", ")}</span>}</Show>
                    {n.text}
                  </span>
                  <svg class="stp-arrow" viewBox="0 0 24 12" aria-hidden="true">
                    <path d="M1 6h20m-5-4 5 4-5 4" />
                  </svg>
                </span>
              )}
            </For>
            <Switch fallback={<span class="stp-none">None</span>}>
              <Match when={ch.cycleTo !== null}>
                <span class="stp-back">
                  <Fragment html={icon("rotate-ccw")} />
                  back to {ch.nodes[ch.cycleTo as number]?.text}
                </span>
              </Match>
              <Match when={ch.joins}>
                <span class="stp-back">joins the list at {textOf(ch.joins as string)}</span>
              </Match>
            </Switch>
          </div>
        )}
      </For>
    </div>
  );
}

function Fragment(props: { html: ReturnType<typeof icon> }) {
  return <>{raw(props.html)}</>;
}

function ObjectView(props: { s: Extract<Struct, { kind: "object" }> }) {
  return (
    <dl class="stp-vars">
      <For each={props.s.fields}>
        {(f) => (
          <div classList={{ changed: f.changed }}>
            <dt>{f.name}</dt>
            <dd>{f.text}</dd>
          </div>
        )}
      </For>
    </dl>
  );
}

function StructView(props: { s: Struct }) {
  return (
    <figure class="stp-struct" data-kind={props.s.kind}>
      <figcaption>
        <Show when={props.s.label}>
          <code>{props.s.label}</code>
        </Show>
        <span>{props.s.label ? caption(props.s) : caption(props.s).replace(/^./, (ch) => ch.toUpperCase())}</span>
      </figcaption>
      <Switch>
        <Match when={props.s.kind === "array" && props.s}>{(s) => <ArrayView s={s() as Extract<Struct, { kind: "array" }>} />}</Match>
        <Match when={props.s.kind === "grid" && props.s}>{(s) => <GridView s={s() as Extract<Struct, { kind: "grid" }>} />}</Match>
        <Match when={props.s.kind === "map" && props.s}>{(s) => <MapView s={s() as Extract<Struct, { kind: "map" }>} />}</Match>
        <Match when={(props.s.kind === "set" || props.s.kind === "stack" || props.s.kind === "queue") && props.s}>
          {(s) => <ItemsView s={s() as Extract<Struct, { kind: "set" | "stack" | "queue" }>} />}
        </Match>
        <Match when={props.s.kind === "tree" && props.s}>{(s) => <TreeView s={s() as Extract<Struct, { kind: "tree" }>} />}</Match>
        <Match when={props.s.kind === "linked" && props.s}>{(s) => <LinkedView s={s() as Extract<Struct, { kind: "linked" }>} />}</Match>
        <Match when={props.s.kind === "object" && props.s}>{(s) => <ObjectView s={s() as Extract<Struct, { kind: "object" }>} />}</Match>
      </Switch>
    </figure>
  );
}

function Frames(props: { scene: Scene }) {
  // A deep recursion keeps the outermost two calls and the innermost three in view.
  const shown = createMemo(() => {
    const f = props.scene.frames.filter((x, i) => i > 0 || props.scene.frames.length === 1 || x.name !== "Top level");
    if (f.length <= 6) return { list: f, hidden: 0 };
    return { list: [...f.slice(0, 2), ...f.slice(-3)], hidden: f.length - 5 };
  });
  return (
    <ol class="stp-frames" aria-label="Call stack">
      <For each={shown().list}>
        {(f, i) => (
          <>
            <Show when={shown().hidden && i() === 2}>
              <li class="stp-frame-gap">{shown().hidden} more calls</li>
            </Show>
            <li class="stp-frame" classList={{ current: f.current }} aria-current={f.current ? "step" : undefined}>
              <code>
                <b>{f.name}</b>
                <Show when={f.name !== "Top level"}>({f.args})</Show>
              </code>
              <Show when={f.current && props.scene.returns !== null}>
                <span class="stp-ret">returns {props.scene.returns}</span>
              </Show>
            </li>
          </>
        )}
      </For>
    </ol>
  );
}

function Vars(props: { scene: Scene }) {
  const hue = useContext(HueCtx);
  const pointerHue = createMemo(() => {
    const m = new Map<string, string>();
    for (const s of props.scene.structs) {
      if (s.kind === "array") for (const p of s.pointers) m.set(p.name, hue(p.name));
      if (s.kind === "tree" || s.kind === "linked") for (const p of s.pointers) m.set(p.name, hue(p.name));
    }
    return m;
  });
  // A list or dict drawn below doesn't need its text up here too.
  const drawn = createMemo(() => new Set(props.scene.structs.flatMap((s) => s.label.split(" = "))));
  const shown = createMemo(() => props.scene.vars.filter((v) => !drawn().has(v.name)));
  return (
    <Show when={shown().length}>
      <dl class="stp-vars">
        <For each={shown()}>
          {(v) => (
            <div classList={{ changed: v.changed || v.added }}>
              <dt>
                <Show when={pointerHue().get(v.name)}>{(h) => <i class={`dot hue-${h()}`} aria-hidden="true" />}</Show>
                {v.name}
              </dt>
              <dd>{v.text}</dd>
            </div>
          )}
        </For>
      </dl>
    </Show>
  );
}

/** What the outermost call returned: the value of the program's last line, `result = fn(...)`. */
function returned(t: Trace, code: string, use: ReturnType<typeof codeUse>, params: Map<number, string[]>): string | null {
  const k = t.steps.findLastIndex((x) => x.e === "return" && x.f.length === 2);
  return k < 0 ? null : buildScene({ trace: t, index: k, code, use, params }).returns;
}

/** What the learner's own call returned, said on its last step. */
export function ownEndNote(fn: string, returned: string | null): EndNote | null {
  if (returned === null) return null;
  // Any other value is in the last step's caption already.
  if (returned !== "None") return null;
  return { text: `If \`${fn}\` changes its input in place, step back to see the input just before it returns`, plain: true };
}

function Viewer(props: { src: StepSource; opts: StepOptions }) {
  const own = props.opts.own;
  const plan: OwnPlan | null = own ? ownPlan(props.src.code, { before: props.src.before, seeds: own.seeds, whole: own.whole }) : null;
  // The code on show: the example, or a program built from the learner's own input.
  const [src, setSrc] = createSignal<StepSource>(props.src);
  const [mine, setMine] = createSignal<{ fn: string; args: string } | null>(null);
  const [trying, setTrying] = createSignal(false);
  const [fn, setFn] = createSignal(plan?.fns[0]?.name ?? "");
  const [args, setArgs] = createSignal(plan?.fns[0]?.examples[0] ?? "");
  const [problem, setProblem] = createSignal<string | null>(null);
  const fnInfo = () => plan?.fns.find((f) => f.name === fn());
  const tryId = createUniqueId();
  let argsInput: HTMLInputElement | undefined;
  let tryBtn: HTMLButtonElement | undefined;
  const [trace, setTrace] = createSignal<Trace | null>(null);
  const [status, setStatus] = createSignal<"loading" | "ready" | "slow" | "error" | "empty">("loading");
  const [index, setIndex] = createSignal(0);
  const [playing, setPlaying] = createSignal(false);
  const [wide, setWide] = createSignal(false);
  // Structures go through a keyed store so their cells and nodes persist and animate; the
  // rest reads the plain scene.
  const [scene, setScene] = createStore<{ s: Scene | null }>({ s: null });
  const [plain, setPlain] = createSignal<Scene | null>(null);
  const hue = hues();
  const use = createMemo(() => codeUse(src().code));
  let params: Map<number, string[]> = new Map();
  // The example's recording, kept so going back to it doesn't run it again.
  let example: Trace | null = null;
  let loads = 0;
  let root!: HTMLDivElement;
  let codePane!: HTMLDivElement;
  let timer: ReturnType<typeof setInterval> | undefined;

  const load = async (): Promise<void> => {
    const ticket = ++loads;
    const s = src();
    const ours = mine();
    stop();
    batch(() => {
      setStatus("loading");
      setScene("s", null);
      setTrace(null);
      setPlain(null);
    });
    try {
      const t = ours ? await (own?.record ?? props.opts.record)(s) : (example ?? (await props.opts.record(s)));
      if (ticket !== loads) return;
      if (t && !ours) example = t;
      if (!t) {
        setStatus("slow");
        return;
      }
      if (!t.steps.length) {
        setTrace(t);
        setStatus(t.error ? "ready" : "empty");
        return;
      }
      params = paramsOf(t);
      setTrace(t);
      setIndex(0);
      setStatus("ready");
    } catch {
      if (ticket === loads) setStatus("error");
    }
  };

  const runMine = (a = args()) => {
    const params = fnInfo()?.params ?? [];
    const why = !a.trim() && params.length ? `\`${fn()}\` takes ${params.map((x) => `\`${x}\``).join(", ")}` : argsProblem(a);
    setProblem(why);
    if (why || !plan) {
      argsInput?.focus();
      return;
    }
    const code = ownProgram(plan, fn(), a);
    setMine({ fn: fn(), args: a.trim() });
    own?.onChange?.(`${fn()}(${a.trim()})`);
    setSrc({ code, lines: highlightLines(code), ...(props.src.before ? { before: props.src.before } : {}) });
    // On a phone the open form and the keyboard leave little room for the run, so both go away.
    if (matchMedia("(pointer: coarse)").matches) {
      setTrying(false);
      // Focus stays in the viewer, so the arrow keys and Escape still reach it inside a dialog.
      root.focus({ preventScroll: true });
    }
    void load();
  };
  const openTry = () => {
    setTrying(true);
    queueMicrotask(() => {
      const end = args().length;
      argsInput?.focus();
      argsInput?.setSelectionRange(end, end);
    });
  };
  const closeTry = () => {
    setTrying(false);
    setProblem(null);
    tryBtn?.focus();
  };
  const backToOriginal = () => {
    setTrying(false);
    setProblem(null);
    setMine(null);
    own?.onChange?.(null);
    setSrc(props.src);
    void load();
    tryBtn?.focus();
  };
  const pickFn = (name: string) => {
    setFn(name);
    setArgs(plan?.fns.find((f) => f.name === name)?.examples[0] ?? "");
    setProblem(null);
  };
  const onArgsKey = (e: KeyboardEvent) => {
    // Escape leaves the field for the viewer, where the arrow keys step again.
    if (e.key !== "Escape") return;
    e.preventDefault();
    e.stopPropagation();
    root.focus();
  };

  createEffect(() => {
    const t = trace();
    if (!t || !t.steps.length) return;
    const s = buildScene({ trace: t, index: index(), code: src().code, use: use(), params });
    setPlain(s);
    setScene("s", reconcile(s, { key: "key" }));
  });

  // Keep the running line in view inside the code pane without moving the page.
  createEffect(() => {
    const line = scene.s?.line;
    if (!line || !codePane) return;
    const row = codePane.querySelector<HTMLElement>(`[data-line="${line}"]`);
    if (!row) return;
    const top = row.offsetTop - (codePane.clientHeight - row.offsetHeight) / 2;
    if (row.offsetTop < codePane.scrollTop + row.offsetHeight || row.offsetTop > codePane.scrollTop + codePane.clientHeight - 2 * row.offsetHeight) codePane.scrollTo({ top, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  });

  const last = () => (trace()?.steps.length ?? 1) - 1;
  const go = (i: number) => setIndex(Math.max(0, Math.min(last(), i)));
  const stop = () => {
    setPlaying(false);
    clearInterval(timer);
  };
  const play = () => {
    if (playing()) return stop();
    if (index() >= last()) setIndex(0);
    setPlaying(true);
    timer = setInterval(() => {
      if (index() >= last() || scene.s?.raised) return stop();
      setIndex(index() + 1);
    }, PLAY_MS);
  };
  const step = (d: number) => {
    stop();
    go(index() + d);
  };

  const onKey = (e: KeyboardEvent) => {
    // Typing in the own-input field: its keys are text, not steps.
    if ((e.target instanceof HTMLInputElement && e.target.type !== "range") || e.target instanceof HTMLSelectElement) return;
    if (e.target instanceof HTMLInputElement && e.target.type === "range" && (e.key === "ArrowLeft" || e.key === "ArrowRight")) return stop();
    if (e.altKey || e.metaKey || e.ctrlKey) return;
    if (e.key === "ArrowRight") step(1);
    else if (e.key === "ArrowLeft") step(-1);
    else if (e.key === "Home") step(-Infinity);
    else if (e.key === "End") step(Infinity);
    else if ((e.key === " " && !(e.target instanceof HTMLButtonElement)) || e.key === "k") play();
    else if (e.key === "Escape") props.opts.onClose?.();
    else return;
    e.preventDefault();
  };

  onMount(() => {
    void load();
    const ro = new ResizeObserver(() => setWide(root.clientWidth >= 820));
    ro.observe(root);
    onCleanup(() => ro.disconnect());
  });
  onCleanup(stop);

  // The last step of a run that finished: its line has run, nothing is next.
  const finished = () => index() >= last() && !!trace() && !trace()?.truncated && !scene.s?.raised;
  const endNote = createMemo((): EndNote | null => {
    const t = trace();
    if (!t || index() < last()) return null;
    if (t.truncated) return { text: `This run is longer than ${t.steps.length.toLocaleString()} steps, so the viewer shows only the first ${t.steps.length.toLocaleString()}` };
    const m = mine();
    if (m) return t.error ? null : ownEndNote(m.fn, returned(t, src().code, use(), params));
    if (props.opts.endNote) return props.opts.endNote(t);
    if (t.error) return null;
    return { text: "That was the last step, and every assert passed" };
  });

  return (
    <HueCtx.Provider value={hue}>
    <div class="stp" classList={{ wide: wide() }} ref={root} onKeyDown={onKey} role="group" aria-label="Step through the code" tabIndex={-1}>
      <div class="stp-code" ref={codePane}>
        <pre>
          <code>
            <Index each={src().lines}>
              {(html, i) => (
                <span
                  class="stp-line"
                  data-line={i + 1}
                  classList={{
                    next: scene.s?.line === i + 1 && !finished(),
                    ran: (scene.s?.prevLine === i + 1 && scene.s?.line !== i + 1) || (finished() && scene.s?.line === i + 1),
                    failed: !!scene.s?.raised && scene.s?.line === i + 1,
                  }}
                >
                  <span class="stp-gut" aria-hidden="true">
                    {i + 1}
                  </span>
                  <span class="stp-src" innerHTML={keepOps(html()) || " "} />
                </span>
              )}
            </Index>
          </code>
        </pre>
      </div>

      <div class="stp-state">
        <Show when={mine()}>
          {(m) => (
            <div class="stp-mine">
              <p>
                Your input: <code>{`${m().fn}(${m().args})`}</code>
              </p>
              <button class="btn btn-ghost btn-sm" type="button" onClick={backToOriginal}>
                <Fragment html={icon("arrow-left")} />
                Back to the {own?.name ?? "example"}
              </button>
            </div>
          )}
        </Show>
        <Switch>
          <Match when={status() === "loading"}>
            <div class="stp-status" role="status">
              <Fragment html={icon("loader", { cls: "spin" })} />
              <p>{mine() ? rich(`Running \`${mine()?.fn}\` on your input and recording each line`) : (props.opts.loadingNote ?? "Getting Python ready. It downloads once, about 10 MB, and stays saved for later visits")}</p>
            </div>
          </Match>
          <Match when={status() === "slow"}>
            <div class="stp-status" role="alert">
              <p>{mine() ? "Your input was still running after 10 seconds, so the viewer stopped it. A smaller input may finish" : "This code was still running after 10 seconds, so the viewer stopped it"}</p>
              <button class="btn btn-secondary btn-sm" type="button" onClick={() => void load()}>
                Try again
              </button>
            </div>
          </Match>
          <Match when={status() === "error"}>
            <div class="stp-status" role="alert">
              <p>Python didn't load. Check your connection and try again</p>
              <button class="btn btn-secondary btn-sm" type="button" onClick={() => void load()}>
                Try again
              </button>
            </div>
          </Match>
          <Match when={status() === "empty"}>
            <div class="stp-status" role="status">
              <p>{props.opts.emptyNote ?? "This code ran no lines, so there's nothing to step through"}</p>
            </div>
          </Match>
          <Match when={status() === "ready" && !trace()?.steps.length && trace()?.error}>
            {(_) => (
              <div class="stp-status" role="alert">
                <p>
                  {rich(`This code stopped before its first line ran: \`${trace()?.error?.type}\` ${trace()?.error?.message ?? ""}`)}
                </p>
              </div>
            )}
          </Match>
          <Match when={scene.s}>
            {(s) => (
              <>
                <p class="stp-cap" aria-live="polite" classList={{ bad: !!plain()?.raised }}>
                  {rich(plain()?.caption ?? "")}
                </p>
                <Show when={endNote()}>
                  <p class="stp-end-note" classList={{ bad: !!endNote()?.bad, plain: !!endNote()?.plain }}>
                    {rich(endNote()?.text ?? "")}
                  </p>
                  <Show when={endNote()?.answer}>
                    {(a) => (
                      <dl class="stp-answer">
                        <div class="got">
                          <dt>Your code returned</dt>
                          <dd>{a().got}</dd>
                        </div>
                        <div class="exp">
                          <dt>The test expected</dt>
                          <dd>{a().expected}</dd>
                        </div>
                      </dl>
                    )}
                  </Show>
                </Show>
                <For each={s().structs}>{(st) => <StructView s={st} />}</For>
                <Show when={(plain()?.frames.length ?? 0) > 1}>
                  <Frames scene={plain() as Scene} />
                </Show>
                <Vars scene={plain() as Scene} />
                <Show when={s().output}>
                  <figure class="stp-struct">
                    <figcaption>
                      <span>Printed so far</span>
                    </figcaption>
                    <pre class="stp-out">{s().output}</pre>
                  </figure>
                </Show>
              </>
            )}
          </Match>
        </Switch>
      </div>

      <div class="stp-foot">
      <Show when={plan && trying()}>
        <form
          class="stp-try"
          id={`${tryId}-form`}
          aria-label="Try your own input"
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            runMine();
          }}
        >
          <div class="stp-try-row">
            <div class="stp-try-call" classList={{ bad: !!problem() }} onClick={(e) => e.target === e.currentTarget && argsInput?.focus()}>
              <Show when={(plan?.fns.length ?? 0) > 1} fallback={<code class="stp-try-fn">{fn()}</code>}>
                <select class="stp-try-fn" aria-label="Function to run" onChange={(e) => pickFn(e.currentTarget.value)}>
                  <For each={plan?.fns}>{(f) => <option value={f.name} selected={f.name === fn()}>{f.name}</option>}</For>
                </select>
              </Show>
              <span class="stp-try-paren" aria-hidden="true">
                (
              </span>
              <input
                ref={argsInput}
                class="stp-try-args"
                type="text"
                value={args()}
                style={{ width: `calc(${Math.max(1, args().length || (fnInfo()?.params.join(", ").length ?? 1))}ch + 4px)` }}
                placeholder={fnInfo()?.params.join(", ")}
                maxLength={MAX_ARGS}
                spellcheck={false}
                autocomplete="off"
                autocapitalize="off"
                enterkeyhint="go"
                aria-label={`Arguments for ${fn()}`}
                aria-invalid={problem() ? "true" : undefined}
                aria-describedby={`${tryId}-help`}
                onInput={(e) => {
                  setArgs(e.currentTarget.value);
                  setProblem(null);
                }}
                onKeyDown={onArgsKey}
              />
              <span class="stp-try-paren" aria-hidden="true">
                )
              </span>
            </div>
            <button class="btn btn-secondary btn-sm stp-try-run" type="submit" disabled={status() === "loading"}>
              Run
            </button>
          </div>
          <div class="stp-try-help" id={`${tryId}-help`}>
            <Show when={problem()}>
              <p class="stp-try-err" role="alert">
                {rich(problem() ?? "")}
              </p>
            </Show>
            <Switch>
              <Match when={fnInfo()?.examples.filter((x) => x).length}>
                <div class="stp-try-note">
                  <span>{own?.examplesLabel ?? "From the note"}</span>
                  <For each={fnInfo()?.examples.filter((x) => x)}>
                    {(ex) => (
                      <button
                        class="stp-try-ex"
                        type="button"
                        title={ex}
                        disabled={status() === "loading"}
                        aria-pressed={mine()?.fn === fn() && mine()?.args === ex}
                        onClick={() => {
                          setArgs(ex);
                          runMine(ex);
                        }}
                      >
                        <code>{ex}</code>
                      </button>
                    )}
                  </For>
                </div>
              </Match>
              <Match when={!problem() && !fnInfo()?.params.length}>
                <p class="stp-try-note">{rich(`\`${fn()}\` takes no arguments, so press Run`)}</p>
              </Match>
              <Match when={!problem()}>
                <p class="stp-try-note">{rich(`\`${fn()}\` takes ${fnInfo()?.params.map((x) => `\`${x}\``).join(", ")}`)}</p>
              </Match>
            </Switch>
          </div>
        </form>
      </Show>
      <div class="stp-bar">
        <button class="icon-btn" type="button" onClick={() => step(-1)} disabled={status() !== "ready" || index() === 0} aria-label="Previous step" aria-keyshortcuts="ArrowLeft">
          <Fragment html={icon("chevron-left")} />
        </button>
        <button class="btn btn-primary btn-sm stp-play" type="button" onClick={play} disabled={status() !== "ready" || !trace()?.steps.length} aria-keyshortcuts="Space" aria-label={playing() ? "Pause" : index() >= last() && index() > 0 ? "Replay" : "Play"}>
          <Fragment html={icon(playing() ? "pause" : index() >= last() && index() > 0 ? "rotate-ccw" : "play")} />
          <span aria-hidden="true">{playing() ? "Pause" : index() >= last() && index() > 0 ? "Replay" : "Play"}</span>
        </button>
        <button class="icon-btn" type="button" onClick={() => step(1)} disabled={status() !== "ready" || index() >= last()} aria-label="Next step" aria-keyshortcuts="ArrowRight">
          <Fragment html={icon("chevron-right")} />
        </button>
        <input
          class="stp-scrub"
          type="range"
          min="0"
          max={last()}
          value={index()}
          disabled={status() !== "ready" || last() < 1}
          aria-label="Step"
          aria-valuetext={`Step ${index() + 1} of ${last() + 1}, line ${scene.s?.line ?? 1}`}
          style={{ "--p": `${last() ? (index() / last()) * 100 : 0}%` }}
          onInput={(e) => {
            stop();
            go(Number(e.currentTarget.value));
          }}
        />
        <span class="stp-count">
          <Show when={status() === "ready" && trace()?.steps.length}>
            <span class="stp-count-word">Step </span>
            {index() + 1} of {last() + 1}
          </Show>
        </span>
        <Show when={plan}>
          <button
            ref={tryBtn}
            class="btn btn-ghost btn-sm stp-try-open"
            classList={{ on: trying() }}
            type="button"
            aria-expanded={trying()}
            aria-controls={trying() ? `${tryId}-form` : undefined}
            aria-label={mine() ? "Edit your input" : "Try your own input"}
            onClick={() => (trying() ? closeTry() : openTry())}
          >
            <Fragment html={icon("pencil-line")} />
            <span aria-hidden="true">{mine() ? "Edit your input" : "Try your own input"}</span>
          </button>
        </Show>
      </div>
      </div>
    </div>
    </HueCtx.Provider>
  );
}

/** Mounts the viewer into `slot`; returns a function that removes it. */
export function mountStepThrough(slot: HTMLElement, src: StepSource, opts: StepOptions): () => void {
  const dispose = render(() => <Viewer src={src} opts={opts} />, slot);
  return () => {
    dispose();
    slot.replaceChildren();
  };
}
