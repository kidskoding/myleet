// "Spot the pattern" on a module page: three problems from the module, each asking which of
// its techniques solves it. A miss points back to that technique's note, and each answer is
// a `pattern_check` line the skill model reads (see lib/pattern-check.ts).

import { createMemo, createResource, createSignal, For, Show } from "solid-js";
import { render } from "solid-js/web";
import { sentenceCase } from "../../lib/display";
import { type CheckAnswer, type CheckQuestion, checkQuestions, roundLine } from "../../lib/pattern-check";
import { noteHref, problemHref } from "../../lib/routes";
import { midSentence } from "../../lib/schedule";
import { statementExcerpt } from "../../lib/statement-excerpt";
import type { Catalog, Module, ProblemMeta } from "../../lib/types";
import { brandIcon } from "../../lib/ui/brand";
import { diff, kbd } from "../../lib/ui/bits";
import { icon } from "../../lib/ui/icons";

export interface PatternCheckProps {
  catalog: Catalog;
  module: Module;
  problems: Map<string, ProblemMeta>;
  started: (id: string) => boolean;
  /** A technique id to ask about first. */
  focus: string | null;
  /** Saved answers shape the plan only with an account. */
  signedIn: boolean;
  record: (q: CheckQuestion, picked: string) => Promise<void>;
}

/** "an in-place mutation", "a union find": only a, e, i and o take "an". */
export const withArticle = (noun: string) => `${/^[aeio]/i.test(noun) ? "an" : "a"} ${noun}`;

/** "complement lookup in a hash map." reads "Complement lookup in a hash map". */
const idea = (s: string) => {
  const t = s.trim().replace(/\.$/, "");
  return t.charAt(0).toUpperCase() + t.slice(1);
};

function Check(props: PatternCheckProps) {
  const first = Math.floor(Date.now() / 1000);
  const [seed, setSeed] = createSignal(first);
  // The focus technique leads the first round only.
  const qs = createMemo(() => checkQuestions(props.catalog, props.module.id, { seed: seed(), started: props.started, focus: seed() === first ? props.focus : null }));
  const [at, setAt] = createSignal(0);
  const [answers, setAnswers] = createSignal<CheckAnswer[]>([]);
  const [unsaved, setUnsaved] = createSignal(false);
  const q = () => qs()[at()];
  const picked = () => answers()[at()]?.picked ?? null;
  const done = () => qs().length > 0 && answers().length === qs().length && at() >= qs().length;
  const meta = (id: string) => props.problems.get(id);
  const tech = (title: string) => props.module.techniques.find((t) => t.title === title);

  const [statement] = createResource(
    () => q()?.problem,
    (id) => statementExcerpt(id, meta(id)?.url ?? ""),
  );

  let heading: HTMLHeadingElement | undefined;
  let nextBtn: HTMLButtonElement | undefined;

  function pick(option: string) {
    const cur = q();
    if (!cur || picked()) return;
    setAnswers((a) => [...a, { problem: cur.problem, answer: cur.answer, picked: option }]);
    setUnsaved(false);
    void props.record(cur, option).catch(() => setUnsaved(true));
    queueMicrotask(() => nextBtn?.focus());
  }

  function next() {
    setAt((i) => i + 1);
    queueMicrotask(() => heading?.focus());
  }

  function again() {
    setSeed((s) => s + 1);
    setAnswers([]);
    setAt(0);
    queueMicrotask(() => heading?.focus());
  }

  function onKey(e: KeyboardEvent) {
    if (e.metaKey || e.ctrlKey || e.altKey || e.defaultPrevented) return;
    const target = e.target as HTMLElement;
    if (target.closest("a, input, textarea")) return;
    const n = Number(e.key);
    const cur = q();
    if (cur && !picked() && n >= 1 && n <= cur.options.length) {
      e.preventDefault();
      pick(cur.options[n - 1] as string);
    }
  }

  const missed = () => answers().filter((a) => a.picked !== a.answer);

  return (
    <section class="l2 pcheck" id="check" aria-labelledby="pc-h" onKeyDown={onKey} hidden={qs().length === 0}>
      <header class="pc-head">
        <div>
          <h2 id="pc-h">Spot the pattern</h2>
          <p class="pc-sub">
            {props.signedIn
              ? "Pick the technique from this module that solves each problem. A miss puts that technique's note back in your plan"
              : "Pick the technique from this module that solves each problem. Sign in to keep your answers in your skill status"}
          </p>
        </div>
        <Show when={!done()}>
          <ol class="pc-steps" aria-hidden="true">
            <For each={qs()}>
              {(_, i) => {
                const a = () => answers()[i()];
                return <li classList={{ now: i() === at(), right: !!a() && a()?.picked === a()?.answer, wrong: !!a() && a()?.picked !== a()?.answer }} />;
              }}
            </For>
          </ol>
        </Show>
      </header>

      <Show when={!done() && q()} keyed>
        {(cur) => {
          const p = meta(cur.problem);
          const right = () => picked() === cur.answer;
          const t = tech(cur.answer);
          return (
            <div class="pc-q" data-answered={picked() ? "" : undefined}>
              <div class="pc-problem">
                <div class="pc-title">
                  <h3 ref={heading} tabindex="-1">
                    <span class="visually-hidden">
                      Question {at() + 1} of {qs().length}:{" "}
                    </span>
                    {p?.title ?? cur.problem}
                  </h3>
                  <Show when={p}>{(pm) => <span innerHTML={diff(pm().difficulty).value} />}</Show>
                </div>
                <div class="pc-statement" tabindex="0" role="region" aria-label="Problem statement">
                  <Show
                    when={!statement.loading}
                    fallback={
                      <div aria-hidden="true">
                        <div class="skel" style="height:16px;width:94%" />
                        <div class="skel" style="height:16px;width:88%;margin-top:8px" />
                        <div class="skel" style="height:16px;width:60%;margin-top:8px" />
                      </div>
                    }
                  >
                    <Show
                      when={statement()}
                      fallback={
                        <p class="pc-nostatement">
                          <span>The statement didn't load here, so judge it by the title</span>
                          <Show when={p?.url}>
                            <a href={p?.url} target="_blank" rel="noopener" innerHTML={`${brandIcon("leetcode", 14)}Read it on LeetCode${icon("external-link").value}`} />
                          </Show>
                        </p>
                      }
                    >
                      {(html) => <div class="prose" innerHTML={html()} />}
                    </Show>
                  </Show>
                </div>
              </div>

              <div class="pc-answer">
                <p class="pc-ask" id="pc-ask">
                  Which technique solves it?
                </p>
                <div class="pc-opts" role="group" aria-labelledby="pc-ask">
                  <For each={cur.options}>
                    {(o, j) => {
                      const state = () => (!picked() ? "" : o === cur.answer ? "is-right" : o === picked() ? "is-wrong" : "");
                      return (
                        <button class={`pc-opt ${state()}`} type="button" aria-disabled={picked() ? "true" : undefined} aria-pressed={picked() === o} onClick={() => pick(o)}>
                          <span class="pc-mark" aria-hidden="true" innerHTML={state() === "is-right" ? icon("check").value : state() === "is-wrong" ? icon("x").value : ""} />
                          <span class="pc-label">{sentenceCase(o)}</span>
                          <Show when={!picked()}>
                            <span class="pc-key" innerHTML={kbd(String(j() + 1)).value} />
                          </Show>
                        </button>
                      );
                    }}
                  </For>
                </div>

                <p class="visually-hidden" role="status">
                  {picked() ? `${right() ? "Yes" : "Not quite"}. ${p?.title ?? "This one"} is ${withArticle(midSentence(cur.answer))} problem` : ""}
                </p>
                <div class="pc-result">
                  <Show when={picked()}>
                    {(chosen) => (
                      <>
                        <p class="pc-verdict" aria-hidden="true">
                          <strong>{right() ? "Yes. " : "Not quite. "}</strong>
                          {right() ? `${p?.title ?? "This one"} is ${withArticle(midSentence(cur.answer))} problem` : `${p?.title ?? "This one"} is ${withArticle(midSentence(cur.answer))} problem, not ${midSentence(chosen())}`}
                        </p>
                        <Show when={p?.key_idea}>
                          <p class="pc-idea">
                            <span>Key idea</span>
                            {idea(p?.key_idea ?? "")}
                          </p>
                        </Show>
                        <Show when={!right() && t?.note}>
                          <p class="pc-back">
                            <a href={noteHref(t?.note ?? "")} innerHTML={`${icon("book-open").value}Re-read the ${midSentence(cur.answer)} note`} />
                            <Show when={props.signedIn}>
                              <span>Your plan will also put it before your next {midSentence(cur.answer)} problem</span>
                            </Show>
                          </p>
                        </Show>
                        <Show when={unsaved()}>
                          <p class="pc-unsaved">This answer didn't save, so your skill status won't show it yet</p>
                        </Show>
                        <div class="pc-actions">
                          <button class="btn btn-primary" type="button" ref={nextBtn} onClick={next}>
                            {at() + 1 < qs().length ? "Next problem" : "See how you did"}
                            <span innerHTML={kbd("enter").value} />
                          </button>
                          <a class="btn btn-ghost" href={problemHref(cur.problem)}>
                            Solve it
                          </a>
                        </div>
                      </>
                    )}
                  </Show>
                </div>
              </div>
            </div>
          );
        }}
      </Show>

      <Show when={done()}>
        <div class="pc-done">
          <h3 class="pc-round" ref={heading} tabindex="-1">
            {roundLine(answers())}
          </h3>
          <ul class="pc-list">
            <For each={answers()}>
              {(a) => {
                const ok = a.picked === a.answer;
                const t = tech(a.answer);
                return (
                  <li classList={{ wrong: !ok }}>
                    <span class="pc-mark" aria-hidden="true" innerHTML={icon(ok ? "check" : "x").value} />
                    <a href={problemHref(a.problem)}>{meta(a.problem)?.title ?? a.problem}</a>
                    <span class="pc-what">{ok ? sentenceCase(a.answer) : `${sentenceCase(a.answer)}, and you picked ${midSentence(a.picked)}`}</span>
                    <Show when={!ok && t?.note && missed().length > 1}>
                      <a class="pc-note" href={noteHref(t?.note ?? "")}>
                        Re-read the note
                      </a>
                    </Show>
                  </li>
                );
              }}
            </For>
          </ul>
          <div class="pc-actions">
            <Show when={missed()[0]}>
              {(m) => {
                const t = tech(m().answer);
                return (
                  <Show when={t?.note}>
                    <a class="btn btn-primary" href={noteHref(t?.note ?? "")}>
                      Re-read the {midSentence(m().answer)} note
                    </a>
                  </Show>
                );
              }}
            </Show>
            <button class={missed().length ? "btn btn-ghost" : "btn btn-primary"} type="button" onClick={again}>
              Another round
            </button>
          </div>
        </div>
      </Show>
    </section>
  );
}

/** Mounts the check into `el`; returns the unmount. */
export function mountPatternCheck(el: HTMLElement, props: PatternCheckProps): () => void {
  el.textContent = "";
  return render(() => <Check {...props} />, el);
}
