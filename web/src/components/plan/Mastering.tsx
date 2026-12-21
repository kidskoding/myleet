import { For, Show } from "solid-js";
import { masteringReviews, masteringStep, milestonesLine } from "../../lib/plan-copy";
import { companyLogo } from "../../lib/company-logos";
import { problemHref } from "../../lib/routes";
import { masteredLine } from "../../lib/sheet-note";
import type { Mastering, MasteringProblem, Playlist } from "../../lib/types";
import { icon } from "../../lib/ui/icons";
import { raw } from "./raw";

type PState = MasteringProblem["state"];
/** Legend order: furthest along first. */
const STATES: [PState, string][] = [
  ["mastered", "mastered"],
  ["reviewing", "in review"],
  ["learning", "learning"],
  ["unseen", "not started"],
];
const LABEL = Object.fromEntries(STATES) as Record<PState, string>;
const STEPS = ["Solid", "Strong", "Unseen check"] as const;
const REACHED: Record<Mastering["stage"], number> = { learning: 0, solid: 1, gate: 2 };

const Focus = () => <span class="ms-focus">Your focus</span>;

/** The "Now mastering" card beside the road: outside interview prep, the technique new work goes to. */
export default function MasteringCard(p: { m: Mastering; playlists: Pick<Playlist, "id" | "title">[] }) {
  const m = p.m;
  const n = m.problems.length;
  const started = m.problems.filter((x) => x.state !== "unseen").length;
  const reached = REACHED[m.stage] ?? 0;
  const tally = STATES.map(([st, label]) => ({ st, label, k: m.problems.filter((x) => x.state === st).length })).filter((t) => t.k > 0);
  const reviews = masteringReviews(m.reviews_waiting);
  const when = milestonesLine(m.milestones);
  return (
    <section class="panel mastery" aria-labelledby="ms-h">
      <div class="section-head">
        <h2 id="ms-h">Now mastering</h2>
      </div>
      <Show when={m.mastered.length}>
        <ul class="ms-won" aria-label="Recently mastered">
          <For each={m.mastered}>
            {(t) => {
              const w = masteredLine(t, p.playlists);
              return (
                <li>
                  <span class="ms-won-mark" aria-hidden="true">
                    {t.company ? raw(companyLogo(t.company, "ms-won-logo")) : raw(icon("check"))}
                  </span>
                  <span>
                    <b>{w.title}</b> {w.line}
                  </span>
                </li>
              );
            }}
          </For>
        </ul>
      </Show>
      <p class="ms-tech">{m.technique_title}</p>
      <p class="ms-mod">
        {m.module_title}
        <Show when={m.focus}>
          <Focus />
        </Show>
      </p>

      <ol class="ms-steps" aria-label="Steps to mastery">
        <For each={STEPS}>
          {(label, i) => {
            const st = i() < reached ? "done" : i() === reached ? "now" : "todo";
            return (
              <li class={`ms-step ms-${st}`} aria-current={st === "now" ? "step" : undefined}>
                <span class="ms-dot" aria-hidden="true">
                  {st === "done" ? raw(icon("check")) : null}
                </span>
                <span class="ms-lbl">{label}</span>
                <span class="visually-hidden">{st === "done" ? ", reached" : st === "now" ? ", next" : ""}</span>
              </li>
            );
          }}
        </For>
      </ol>
      <p class="ms-next-step">{masteringStep(m)}</p>

      <Show when={n > 0}>
        <p class="ms-count">
          <b>
            {started} of {n}
          </b>{" "}
          {n === 1 ? "problem" : "problems"} started
        </p>
        <div class="ms-strip" aria-hidden="true">
          <For each={m.problems}>{(x) => <span class={`ms-c ms-c-${x.state}`} />}</For>
        </div>
        <Show when={tally.length > 1}>
          <p class="ms-key">
            <For each={tally}>
              {(t) => (
                <span>
                  <i class={`ms-c ms-c-${t.st}`} aria-hidden="true" />
                  {t.k} {t.label}
                </span>
              )}
            </For>
          </p>
        </Show>
        <Show when={reviews}>{(r) => <p class="ms-due">{r()}</p>}</Show>
        <details class="ms-probs">
          <summary>See {n === 1 ? "its problem" : `all ${n} problems`}</summary>
          <ul>
            <For each={m.problems}>
              {(x) => (
                <li>
                  <a href={problemHref(x.id)}>{x.title}</a>
                  <span class={`ms-st ms-st-${x.state}`}>{LABEL[x.state]}</span>
                </li>
              )}
            </For>
          </ul>
        </details>
      </Show>

      <Show when={m.up_next.length}>
        <h3 class="ms-sub">Up next</h3>
        <ol class="ms-queue">
          <For each={m.up_next}>
            {(u) => (
              <li>
                <span class="ms-q-tech">{u.technique_title}</span>
                <span class="ms-q-mod">
                  {u.module_title}
                  <Show when={u.focus}>
                    <Focus />
                  </Show>
                </span>
              </li>
            )}
          </For>
        </ol>
      </Show>
      <Show when={when}>{(w) => <p class="ms-when">{w()}</p>}</Show>
    </section>
  );
}
