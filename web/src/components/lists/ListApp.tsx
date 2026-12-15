// A study list (/lists/<slug>) with the learner's progress: how much of it is ready, the next
// problem in the list's own order, and each section with its rows. The page renders the same
// sections without progress as this island's fallback, so the list reads before the trainer loads.
import { createSignal, For, onMount, Show } from "solid-js";
import { parseEvents } from "../../lib/attempts";
import { loadCatalog } from "../../lib/catalog";
import { lastCleanSet, type Readiness } from "../../lib/companies";
import { statusTag } from "../../lib/learn";
import { listProblemHref } from "../../lib/practice-context";
import { readEvents } from "../../lib/progress";
import { findList, listProgress, nextInList, type ListProgress } from "../../lib/study-lists";
import { loadTrainer } from "../../lib/trainer";
import type { Catalog, State, StudyList } from "../../lib/types";
import { bar } from "../../lib/ui/bits";
import { setRow } from "../companies/rows";
import { raw } from "../plan/raw";

interface View {
  catalog: Catalog;
  list: StudyList;
  states: Record<string, State>;
  progress: ListProgress;
  next: string | null;
  nextTitle: string;
  now: number;
}

const readyLabel = (r: Readiness) => `${r.ready} of ${r.tracked} ready: ${r.mastered} mastered, ${r.climbing} leveling up, ${r.started} started`;

function readyBar(r: Readiness, label: string) {
  const n = Math.max(1, r.tracked);
  return raw(
    bar(
      [
        { value: r.mastered / n, kind: "m" },
        { value: r.climbing / n, kind: "c" },
        { value: r.started / n, kind: "s" },
      ],
      label,
    ),
  );
}

export default function ListApp(props: { slug: string }) {
  const [view, setView] = createSignal<View | null>(null);

  onMount(async () => {
    // Signed out, readEvents gives nothing, so the list shows without progress like a company set.
    const [cat, events] = await Promise.all([loadCatalog(), readEvents().catch(() => "")]);
    const list = findList(cat.catalog, props.slug);
    if (!list) return;
    let states: Record<string, State> = {};
    try {
      if (events.trim()) states = (await loadTrainer()).states(events);
    } catch {
      // Without the trainer the list still shows, with every problem as not started.
    }
    const target = (id: string) => cat.byId.get(id)?.time_target_secs ?? 1500;
    const clean = lastCleanSet(parseEvents(events), target);
    const now = Date.now();
    const next = nextInList(list, cat.catalog, states, clean);
    setView({
      catalog: cat.catalog,
      list,
      states,
      progress: listProgress(list, cat.catalog, states, clean, now),
      next,
      nextTitle: next ? (cat.byId.get(next)?.title ?? next) : "",
      now,
    });
  });

  // Ranks run through the whole list, so "#37" means the same thing in every section.
  const offsets = (l: StudyList) => {
    let n = 0;
    return l.sections.map((s) => {
      const at = n;
      n += s.entries.length;
      return at;
    });
  };

  return (
    <Show when={view()} fallback={<div class="skel" style="height:120px;margin-top:var(--space-6)" />}>
      {(v) => {
        const all = () => v().progress.all;
        const started = () => all().mastered + all().climbing + all().started > 0;
        const starts = offsets(v().list);
        return (
          <>
            <section class="panel readiness list-progress" aria-labelledby="lp">
              <h2 id="lp" class="visually-hidden">Your progress</h2>
              <div class="big">
                <b>{all().ready}</b>
                <span>of {all().tracked} ready</span>
              </div>
              {readyBar(all(), readyLabel(all()))}
              <Show
                when={v().next}
                fallback={<p class="f">Every problem in this list is ready. Reviews from the list still show up on Today when they come due</p>}
              >
                {(id) => (
                  <a class="btn btn-primary" href={listProblemHref(id(), props.slug)}>
                    {started() ? "Continue with " : "Start with "}
                    {v().nextTitle}
                  </a>
                )}
              </Show>
            </section>
            <For each={v().list.sections}>
              {(s, i) => {
                const r = () => v().progress.sections[i()]?.r;
                const head = `ls-${i()}`;
                return (
                  <section class="list-sec" aria-labelledby={head}>
                    <div class="set-tools">
                      <h2 id={head}>{s.title}</h2>
                      <Show when={r()}>{(x) => <span class="sec-n">{x().ready} of {x().tracked} ready</span>}</Show>
                    </div>
                    <ol
                      class="panel set queue show-all"
                      aria-label={`${v().list.title}, ${s.title}`}
                      innerHTML={s.entries
                        .map((e, k) => {
                          const p = e.problem === null ? undefined : v().catalog.problems[e.problem];
                          const st = p ? v().states[p.id] : undefined;
                          return setRow(v().catalog, e, (starts[i()] ?? 0) + k + 1, st, statusTag(st, v().now), 0, (id) => listProblemHref(id, props.slug)).value;
                        })
                        .join("")}
                    />
                  </section>
                );
              }}
            </For>
          </>
        );
      }}
    </Show>
  );
}
