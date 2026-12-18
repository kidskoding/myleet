// Learn's Up next card: the lesson the plan needs next, why, and its key example, which the
// learner can step through right here before opening the note.

import { createResource, createSignal, For, onCleanup, Show } from "solid-js";
import { render } from "solid-js/web";
import { sentenceCase } from "../../lib/display";
import type { NoteExample } from "../../lib/note-example";
import { hasCheck } from "../../lib/pattern-check";
import { moduleHref, noteHref, problemHref } from "../../lib/routes";
import { midSentence } from "../../lib/schedule";
import type { ProblemMeta } from "../../lib/types";
import { diff, modChip, tag } from "../../lib/ui/bits";
import { icon } from "../../lib/ui/icons";
import type { UpNext } from "../../lib/up-next";

export interface UpNextProps {
  up: UpNext;
  minutes: number;
  /** Today, `YYYY-MM-DD` in the learner's time zone. */
  today: string;
  problems: Map<string, ProblemMeta>;
  /** The module's index in the catalog, for its chip. */
  modIndex: number | null;
  /** Reading minutes per note path. */
  noteMinutes: Record<string, number>;
}

/** The example file next to the note: /learn/example/<note path>.json. */
export const exampleHref = (path: string) => `/learn/example/${path.replace(/\.md$/, "")}.json`;

const PREVIEW_LINES = 12;

function when(date: string | null, today: string): string | null {
  if (!date) return null;
  if (date === today) return "In today's plan";
  const d = new Date(`${date}T12:00:00`);
  const days = Math.round((d.getTime() - new Date(`${today}T12:00:00`).getTime()) / 86_400_000);
  if (days === 1) return "In tomorrow's plan";
  if (days < 1 || days > 6) return null;
  return `In your plan for ${d.toLocaleDateString(undefined, { weekday: "long" })}`;
}

function Card(props: UpNextProps) {
  const up = () => props.up;
  const [ex] = createResource(
    () => up().note.path,
    async (path): Promise<NoteExample | null> => {
      try {
        const r = await fetch(exampleHref(path));
        return r.ok ? ((await r.json()) as NoteExample) : null;
      } catch {
        return null;
      }
    },
  );
  const [stepping, setStepping] = createSignal(false);
  let slot!: HTMLDivElement;
  let stepBtn: HTMLButtonElement | undefined;
  let unmount: (() => void) | null = null;
  onCleanup(() => unmount?.());

  const started = () => up().pct > 0.02;
  // Nothing to show beside the lesson (a failed fetch included): the card takes one column.
  const solo = () => (ex.state === "ready" || ex.state === "errored") && !ex()?.code && !ex()?.headings.length;
  const crumb = () => {
    const m = up().module;
    if (!m) return "Start here";
    const t = up().technique;
    return t ? `${sentenceCase(m.title)}, ${midSentence(t.title)}` : sentenceCase(m.title);
  };
  const label = () => when(up().date, props.today) ?? (up().source === "next" ? "Before your next problem" : "Next in the book");

  async function step() {
    const e = ex();
    if (!e?.code) return;
    if (stepping()) {
      close();
      return;
    }
    setStepping(true);
    const { mountStepThrough } = await import("../viz/StepThrough");
    if (!stepping()) return;
    unmount = mountStepThrough(
      slot,
      { code: e.code, before: e.before, lines: e.lines },
      {
        record: async (src) => (await import("../../lib/runner")).getRunner().trace({ code: src.code, before: src.before ?? [] }),
        own: {},
        onClose: () => {
          close();
          stepBtn?.focus();
        },
      },
    );
    slot.querySelector<HTMLElement>(".stp")?.focus({ preventScroll: true });
  }
  function close() {
    unmount?.();
    unmount = null;
    setStepping(false);
  }

  return (
    <article class="l2 upnext" classList={{ stepping: stepping(), solo: solo() }} aria-labelledby="un-title">
      <div class="un-main">
        <div class="un-tags">
          <span innerHTML={tag(up().tag, label()).value} />
        </div>
        <p class="un-crumb">
          <Show when={props.modIndex !== null}>
            <span innerHTML={modChip(props.modIndex ?? 0).value} />
          </Show>
          {crumb()}
        </p>
        <h2 id="un-title">
          <a href={noteHref(up().note.path)}>{up().note.title}</a>
        </h2>
        <Show when={!stepping() && ex()?.lede}>{(l) => <p class="un-lede">{l().replace(/\.$/, "")}</p>}</Show>
        <p class="un-meta">
          <span innerHTML={icon("book-open").value} />
          <span>
            <span class="fig">{props.minutes}</span> min read
          </span>
          <Show when={started()}>
            <span class="un-read" aria-hidden="true">
              <i style={{ width: `${Math.round(up().pct * 100)}%` }} />
            </span>
            <span>{Math.round(up().pct * 100)}% read</span>
          </Show>
        </p>
        <Show when={!stepping() && up().thenNotes.length}>
          <div class="un-then">
            <h3>After that, the rest of the start-here notes</h3>
            <ul>
              <For each={up().thenNotes}>
                {(n) => (
                  <li>
                    <a href={noteHref(n.path)}>{n.title}</a>
                    <span class="fig">{props.noteMinutes[n.path] ?? ""} min</span>
                  </li>
                )}
              </For>
            </ul>
          </div>
        </Show>
        {/* A miss from a pattern check clears with a right answer, so offer the check again. */}
        <Show when={!stepping() && up().reason.startsWith("In a pattern check") && up().module && up().technique && hasCheck(up().module as never) ? up() : null}>
          {(u) => (
            <p class="un-recheck">
              <span innerHTML={icon("rotate-ccw").value} />
              <span>
                After reading,{" "}
                <a href={`${moduleHref(u().module as never)}?check=${encodeURIComponent(u().technique?.id ?? "")}#check`}>check the pattern again</a>. A right answer takes this note off your plan
              </span>
            </p>
          )}
        </Show>
        <Show when={!stepping() && up().then.length}>
          <div class="un-then">
            <h3>Then you'll practice</h3>
            <ul>
              <For each={up().then}>
                {(id) => {
                  const p = props.problems.get(id);
                  return (
                    <li>
                      <Show when={p} fallback={<span />}>
                        {(pm) => <span innerHTML={diff(pm().difficulty).value} />}
                      </Show>
                      <a href={problemHref(id)}>{p?.title ?? id}</a>
                    </li>
                  );
                }}
              </For>
            </ul>
          </div>
        </Show>
      </div>

      <div class="un-code" hidden={stepping() || solo()}>
        <Show
          when={ex.state === "ready" || ex.state === "errored"}
          fallback={
            <div class="un-code-skel" aria-hidden="true">
              <For each={[72, 54, 88, 40, 66, 58, 80]}>{(w) => <i style={{ width: `${w}%` }} />}</For>
            </div>
          }
        >
          <Show
            when={ex()?.code}
            fallback={
              <Show when={ex()?.headings.length}>
                <div class="un-code-head">
                  <span>What the note covers</span>
                  <span class="fig">{ex()?.headings.length} sections</span>
                </div>
                <ol class="un-outline">
                  <For each={ex()?.headings.slice(0, 8)}>{(h) => <li>{sentenceCase(h)}</li>}</For>
                </ol>
              </Show>
            }
          >
            <div class="un-code-head">
              <span>The note's key example</span>
              <span class="fig">{ex()?.lines.length} lines</span>
            </div>
            <pre classList={{ clipped: (ex()?.lines.length ?? 0) > PREVIEW_LINES }}>
              <code innerHTML={(ex()?.lines ?? []).slice(0, PREVIEW_LINES + 2).map((l) => `<span class="ln">${l || " "}</span>`).join("")} />
            </pre>
          </Show>
        </Show>
      </div>

      <div class="un-step" id="un-step" ref={slot} hidden={!stepping()} />

      <div class="why">
        <p>
          <strong class="why-lead">Why this one:</strong> {up().reason}
        </p>
        <Show when={ex()?.code}>
          <button class="btn btn-ghost" type="button" ref={stepBtn} onClick={step} aria-expanded={stepping()} aria-controls="un-step">
            <span innerHTML={icon(stepping() ? "x" : "footprints").value} />
            {stepping() ? "Close the example" : "Step through the example"}
          </button>
        </Show>
        <a class="btn btn-primary btn-lg" href={noteHref(up().note.path)}>
          {up().reread ? "Read it again" : started() ? "Continue reading" : "Start reading"}
        </a>
      </div>
    </article>
  );
}

export function mountUpNext(el: HTMLElement, props: UpNextProps): () => void {
  el.replaceChildren();
  return render(() => <Card {...props} />, el);
}
