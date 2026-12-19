// Learn: the curriculum map (/learn) and module pages (/learn/<NN-slug>), filled from the
// wasm trainer and local progress. Markup for both comes from the server; this adds progress.
import { circle } from "../components/learn/icons";
import { signedIn } from "../lib/account";
import { allReads, type ReadState } from "../lib/annotations";
import { loadCatalog, type LoadedCatalog } from "../lib/catalog";
import { sentenceCase } from "../lib/display";
import { keep, pstatus, statusTag, tally, textHit, touched, type FilterMode, type Tally } from "../lib/learn";
import { planSettings, readPrefs } from "../lib/prefs";
import { currentStep, lessonPath, pathLine, type CheckRecord, type Step } from "../lib/lesson-path";
import { hasCheck, hasMixed, checkEvent, checkQuestions, type CheckQuestion } from "../lib/pattern-check";
import { appendEvent, readEvents } from "../lib/progress";
import { moduleHref, noteHref, problemHref } from "../lib/routes";
import { midSentence } from "../lib/schedule";
import { recordStats } from "../lib/streak";
import { loadTrainer, type TrainerApi } from "../lib/trainer";
import type { Module, Plan, State, Technique } from "../lib/types";
import { upNext } from "../lib/up-next";
import { bar, diff, queueRow, tag } from "../lib/ui/bits";
import { html, raw, render, type SafeHtml } from "../lib/ui/html";
import { icon } from "../lib/ui/icons";
import { displayRung } from "../lib/ui/ladder";

const OPEN_KEY = "myleet:learn-open";
const TECH_KEY = "myleet:learn-tech";

interface Ctx {
  cat: LoadedCatalog;
  states: Record<string, State>;
  weak: Set<string>;
  next: string | null;
  now: number;
  reads: Record<string, ReadState>;
  minutes: Record<string, number>;
  /** Pattern-check answers per technique, by "module/technique"; signed in only. */
  checks: Map<string, CheckRecord>;
}

let ctx: Ctx | null = null;
let mode: FilterMode = "all";
let query = "";

const $ = <T extends HTMLElement = HTMLElement>(sel: string, root: ParentNode = document) => root.querySelector<T>(sel);
const $$ = <T extends HTMLElement = HTMLElement>(sel: string, root: ParentNode = document) => [...root.querySelectorAll<T>(sel)];

function readJson<T>(key: string, fallback: T): T {
  try {
    return (JSON.parse(localStorage.getItem(key) ?? "null") as T | null) ?? fallback;
  } catch {
    return fallback;
  }
}
function writeJson(key: string, v: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(v));
  } catch {
    // Expansion state lasts this visit only.
  }
}

const idsOf = (c: Ctx, t: Technique): string[] => t.problems.map((i) => c.cat.catalog.problems[i]?.id ?? "").filter(Boolean);
const moduleIds = (c: Ctx, m: Module): string[] => m.techniques.flatMap((t) => idsOf(c, t));
const weakKey = (m: Module, t: Technique) => `${m.id}/${t.id}`;

/** Techniques the module's pattern check can ask about: some are all giveaways by title. */
const checkable = new Map<string, boolean>();
function canCheck(c: Ctx, m: Module, t: Technique): boolean {
  const k = weakKey(m, t);
  let v = checkable.get(k);
  if (v === undefined) {
    v = hasCheck(m) && checkQuestions(c.cat.catalog, m.id, { seed: 0, focus: t.id, count: 1 })[0]?.technique === t.id;
    checkable.set(k, v);
  }
  return v;
}

const pathOf = (c: Ctx, m: Module, t: Technique): Step[] =>
  lessonPath({ catalog: c.cat.catalog, module: m, technique: t, states: c.states, reads: c.reads, minutes: c.minutes, check: c.checks.get(weakKey(m, t)) ?? null, checkable: canCheck(c, m, t), now: c.now, guest: !signedIn() });

const STEP_STATE: Record<Step["state"], string> = { done: "Done", current: "Next", todo: "To do" };

/** The technique as a lesson: note, pattern check, warm-up, core problems. */
function lessonSteps(c: Ctx, m: Module, t: Technique): SafeHtml {
  const steps = pathOf(c, m, t);
  if (!steps.length) return html``;
  return html`<ol class="lpath" aria-label="Lesson path for ${sentenceCase(t.title)}">${steps.map(
    (s) => html`<li class="lp-step is-${s.state}${s.missed ? " is-missed" : ""}" data-step="${s.kind}"><a href="${s.href}"${s.state === "current" ? raw(' aria-current="step"') : ""}>
      <span class="lp-node" aria-hidden="true">${s.state === "done" ? icon("check") : s.missed ? icon("rotate-ccw") : ""}</span>
      <span class="lp-txt"><span class="lp-label">${s.label}<span class="visually-hidden">, ${STEP_STATE[s.state].toLowerCase()}</span></span><span class="lp-detail">${s.detail}</span></span></a></li>`,
  )}</ol>${signedIn() ? "" : html`<p class="lp-guest">Sign in to keep your place on this path</p>`}`;
}

function matching(c: Ctx, m: Module, t: Technique): string[] {
  const weak = c.weak.has(weakKey(m, t));
  return idsOf(c, t).filter((id) => {
    if (!keep(mode, c.states[id], weak, c.now)) return false;
    return !query || !!textHit(c.cat.byId.get(id)?.title ?? "", query);
  });
}

const filtering = () => mode !== "all" || query.trim() !== "";

function marked(title: string): SafeHtml {
  const hit = textHit(title, query);
  if (!hit) return html`${title}`;
  return html`${title.slice(0, hit[0])}<mark class="hit">${title.slice(hit[0], hit[1])}</mark>${title.slice(hit[1])}`;
}

function railBar(t: Tally, label: string): SafeHtml {
  const n = Math.max(1, t.total);
  return bar(
    [
      { value: t.mastered / n, kind: "m" },
      { value: t.climbing / n, kind: "c" },
      { value: t.started / n, kind: "s" },
    ],
    label,
  );
}

const railLabel = (t: Tally) => `${t.mastered} mastered, ${t.climbing} leveling up, ${t.started} started of ${t.total}`;

function problemRow(c: Ctx, id: string): SafeHtml {
  const p = c.cat.byId.get(id);
  const st = c.states[id];
  const t = statusTag(st, c.now);
  const row = queueRow({
    href: problemHref(id),
    title: p?.title ?? id,
    ...(t ? { tag: tag(t[0], t[1]) } : {}),
    sub: t ? "" : "Not started",
    ladder: { rung: st ? displayRung(st.rung) : 0, due: t?.[0] === "due" },
    ...(p ? { difficulty: p.difficulty } : {}),
    mins: `${Math.round((p?.time_target_secs ?? 1500) / 60)}m`,
    vt: `p-${id}`,
  });
  // Learn shows the difficulty word beside the bars (Today's rows don't).
  const labelled = p ? raw(row.value.replace(diff(p.difficulty, { label: false }).value, diff(p.difficulty).value)) : row;
  if (!textHit(p?.title ?? id, query)) return labelled;
  return raw(labelled.value.replace(/(<div class="title"[^>]*>)[^<]*(<\/div>)/, (_, open: string, close: string) => `${open}${marked(p?.title ?? id).value}${close}`));
}

function noteLine(c: Ctx, t: Technique): SafeHtml {
  if (!t.note) return html``;
  const r = c.reads[t.note];
  const title = c.cat.catalog.modules.flatMap((m) => m.notes).find((n) => n.path === t.note)?.title ?? "Note";
  const read = r?.read ? "read" : r && r.pct > 0.02 ? `${Math.round(r.pct * 100)}% read` : "";
  return html`<div class="note">${icon("book-open")}<a href="${noteHref(t.note)}" data-tech-note>${title}</a>${c.minutes[t.note] ? `${c.minutes[t.note]} min` : ""}${read ? `, ${read}` : ""}</div>`;
}

function techBlock(c: Ctx, m: Module, t: Technique, open: boolean, path: boolean): SafeHtml {
  const all = idsOf(c, t);
  const ids = filtering() ? matching(c, m, t) : all;
  const tl = tally(all, c.states, c.now);
  const title = sentenceCase(t.title);
  if (!open) {
    const noteTitle = t.note ? c.cat.catalog.modules.flatMap((x) => x.notes).find((n) => n.path === t.note)?.title : null;
    const sub = path && signedIn() ? pathLine(pathOf(c, m, t)) : `${all.length}\u00a0problems${noteTitle ? `, note: ${noteTitle}` : ""}`;
    return html`<button class="tech-collapsed" type="button" aria-expanded="false" data-tech="${t.id}" data-tech-mod="${m.id}">
      <span><strong>${title}</strong><span class="t">${sub}</span></span>
      <span class="tbar">${railBar(tl, railLabel(tl))}</span><span class="k">${tl.mastered} of ${tl.total} mastered</span></button>`;
  }
  const hid = `t-${m.id}-${t.id}`;
  return html`<section class="tech" aria-labelledby="${hid}" data-tech-open="${t.id}">
    <div class="tech-head">
      <div><h3 id="${hid}">${title}</h3>${path ? "" : noteLine(c, t)}</div>
      <div class="tbar">${railBar(tl, railLabel(tl))}<div class="mini">${tl.mastered} of ${tl.total} mastered, ${tl.climbing} leveling up</div></div>
      <button class="btn btn-ghost btn-sm" type="button" data-tech="${t.id}" data-tech-mod="${m.id}" aria-expanded="true">Collapse</button>
    </div>
    ${path && !filtering() ? lessonSteps(c, m, t) : ""}
    ${ids.length ? html`<ol class="queue">${ids.map((id) => problemRow(c, id))}</ol>` : html`<p class="tech-empty">No problems here match the filter</p>`}
  </section>`;
}

/** Which techniques start open in a module: stored choice, else the one holding the next problem or a due review. */
function openTechs(c: Ctx, m: Module): Set<string> {
  const requested = new URLSearchParams(location.search).get("technique");
  if (requested && m.techniques.some((t) => t.id === requested)) return new Set([requested]);
  const stored = readJson<Record<string, string[]>>(TECH_KEY, {})[m.id];
  if (stored) return new Set(stored);
  const has = (t: Technique, pred: (id: string) => boolean) => idsOf(c, t).some(pred);
  const t =
    m.techniques.find((x) => c.next !== null && has(x, (id) => id === c.next)) ??
    m.techniques.find((x) => tally(idsOf(c, x), c.states, c.now).due > 0) ??
    m.techniques.find((x) => { const tl = tally(idsOf(c, x), c.states, c.now); return tl.mastered < tl.total; }) ??
    m.techniques[0];
  return new Set(t ? [t.id] : []);
}

function techList(c: Ctx, m: Module, path = false): SafeHtml {
  const open = openTechs(c, m);
  const techs = filtering() ? m.techniques.filter((t) => matching(c, m, t).length > 0) : m.techniques;
  // A text filter opens every technique with a match.
  return html`${techs.map((t) => techBlock(c, m, t, open.has(t.id) || query.trim() !== "", path))}`;
}

function toggleTech(modId: string, techId: string): void {
  if (!ctx) return;
  const m = ctx.cat.catalog.modules.find((x) => x.id === modId);
  if (!m) return;
  const curOpen = openTechs(ctx, m);
  const url = new URL(location.href);
  url.searchParams.delete("technique");
  history.replaceState(history.state, "", url);
  const all = readJson<Record<string, string[]>>(TECH_KEY, {});
  const cur = curOpen;
  if (cur.has(techId)) cur.delete(techId);
  else cur.add(techId);
  all[modId] = [...cur];
  writeJson(TECH_KEY, all);
  if ($("[data-learn='map']")) renderBody(ctx, m);
  else renderModulePage(ctx);
  $<HTMLElement>(`[data-tech="${techId}"][data-tech-mod="${modId}"]`)?.focus();
}

function openModules(c: Ctx): Set<string> {
  const stored = readJson<string[] | null>(OPEN_KEY, null);
  if (stored) return new Set(stored);
  const nextModule = c.next ? c.cat.catalog.modules[c.cat.byId.get(c.next)?.module ?? -1]?.id : undefined;
  return new Set(nextModule ? [nextModule] : []);
}

function renderBody(c: Ctx, m: Module): void {
  const li = $(`[data-module="${m.id}"]`);
  const body = li && $(".mod-body", li);
  const btn = li && $<HTMLButtonElement>(".mod-row", li);
  if (!li || !body || !btn) return;
  const open = openModules(c).has(m.id) || query.trim() !== "";
  btn.setAttribute("aria-expanded", String(open));
  body.hidden = !open;
  if (!open) return render(body, html``);
  render(body, html`${techList(c, m)}<a class="link text-small" href="${moduleHref(m)}">Open ${sentenceCase(m.title)} as a page</a>`);
}

function renderMap(c: Ctx): void {
  const mods = c.cat.catalog.modules.filter((m) => !m.bank);
  const allIds = mods.flatMap((m) => moduleIds(c, m));
  const all = tally(allIds, c.states, c.now);
  const lede = $("[data-lede]");
  if (lede && touched(all) > 0)
    lede.textContent = `${lede.dataset["count"]} modules, organized by interview pattern. You've started ${touched(all)} of ${all.total} problems and mastered ${all.mastered}`;

  const guide = c.cat.catalog.guide;
  let read = 0;
  for (const a of $$<HTMLAnchorElement>("[data-start] a[data-note]")) {
    const r = c.reads[a.dataset["note"] ?? ""];
    a.classList.toggle("read", !!r?.read);
    if (r?.read) read += 1;
  }
  const meta = $("[data-start-meta]");
  if (meta && read > 0) meta.textContent = `${read} of ${guide.length} read`;

  let weakN = 0;
  for (const m of mods) for (const t of m.techniques) if (c.weak.has(weakKey(m, t))) weakN += idsOf(c, t).filter((id) => pstatus(c.states[id]) !== "unseen").length;
  const n = (k: string, v: number) => { const el = $(`[data-n="${k}"]`); if (el) el.textContent = v ? String(v) : ""; };
  n("due", all.due);
  n("weak", weakN);
  for (const b of $$("[data-seg] button")) b.setAttribute("aria-pressed", String(b.dataset["mode"] === mode));

  const firstPaint = !sessionStorage.getItem("myleet:rails");
  let shown = 0;
  for (const m of mods) {
    const li = $(`[data-module="${m.id}"]`);
    if (!li) continue;
    const tl = tally(moduleIds(c, m), c.states, c.now);
    const visible = !filtering() || m.techniques.some((t) => matching(c, m, t).length > 0);
    li.hidden = !visible;
    if (visible) shown += 1;
    const rail = $("[data-rail]", li);
    if (rail) {
      rail.innerHTML = railBar(tl, railLabel(tl)).value.replace('class="bar"', 'class="bar" style="width:var(--w)"');
      rail.classList.toggle("fill", firstPaint && touched(tl) > 0);
    }
    const count = $("[data-count]", li);
    if (count)
      render(count, touched(tl) ? html`<b>${tl.mastered}</b> mastered<span class="line2">${touched(tl)} of ${tl.total} started</span>` : html`${tl.total} problems<span class="line2">not started</span>`);
    const weak = m.techniques.some((t) => c.weak.has(weakKey(m, t)));
    render($("[data-mod-tags]", li), html`${tl.due ? tag("due", `${tl.due} due`) : ""}${weak ? tag("weak", "Weak spot") : ""}`);
    renderBody(c, m);
  }
  try {
    sessionStorage.setItem("myleet:rails", "1");
  } catch {
    // Rails animate again next visit.
  }
  const empty = $("[data-empty]");
  if (empty) {
    empty.hidden = shown > 0;
    if (!shown) render(empty, emptyCopy(all.due));
  }
}

function emptyCopy(due: number): SafeHtml {
  if (query.trim()) return html`<h2>No problem matches “${query.trim()}”</h2><p>The filter matches problem titles, so try part of the name or clear it</p><div class="actions"><button class="btn btn-secondary" type="button" data-clear>Clear filter</button></div>`;
  if (mode === "weak")
    return html`<h2>No weak spots right now</h2><p>A technique becomes a weak spot when you've started its problems but mostly not passed them cleanly. Everything you've started is on track${due ? `. The Due filter has ${due} ${due === 1 ? "review" : "reviews"} waiting` : ""}</p>${due ? html`<div class="actions"><button class="btn btn-secondary" type="button" data-set-mode="due">Show due reviews</button></div>` : ""}`;
  if (mode === "due") return html`<h2>Nothing is due right now</h2><p>Every review is on schedule. Each clean pass levels a problem up, and it comes back after about 1, 3, 7, 14, then 30 days, sooner for topics that slip and later for ones you keep</p><div class="actions"><button class="btn btn-secondary" type="button" data-set-mode="all">Show all modules</button></div>`;
  return html`<h2>You've started every problem</h2><p>Your next reviews are waiting under the Due filter</p>`;
}

function toggleModule(id: string, force?: boolean): void {
  if (!ctx) return;
  const set = openModules(ctx);
  const open = force ?? !set.has(id);
  if (open) set.add(id);
  else set.delete(id);
  writeJson(OPEN_KEY, [...set]);
  const m = ctx.cat.catalog.modules.find((x) => x.id === id);
  if (m) renderBody(ctx, m);
}

function renderModulePage(c: Ctx): void {
  const root = $("[data-learn='module']");
  const m = c.cat.catalog.modules.find((x) => x.id === root?.dataset["module"]);
  if (!root || !m) return;
  const tl = tally(moduleIds(c, m), c.states, c.now);
  const n = Math.max(1, tl.total);
  const b = $("[data-mod-bar]");
  if (b) {
    b.innerHTML = [["m", tl.mastered], ["c", tl.climbing], ["s", tl.started]].map(([k, v]) => `<span class="${k}" style="width:${((Number(v) / n) * 100).toFixed(1)}%"></span>`).join("");
    b.setAttribute("aria-label", railLabel(tl));
  }
  render($("[data-stats]"), html`<span><b>${tl.mastered}</b>mastered</span><span><b>${tl.climbing}</b>leveling up</span><span><b>${tl.started}</b>started</span><span><b>${tl.total - touched(tl)}</b>not started</span>`);
  const techs = $("[data-techs]");
  if (techs) {
    techs.removeAttribute("aria-busy");
    render(techs, techList(c, m, true));
  }
  for (const a of $$<HTMLAnchorElement>(".notes-list a[data-note]")) {
    const r = c.reads[a.dataset["note"] ?? ""];
    const ic = $("[data-note-icon]", a);
    const meta = $("[data-note-meta]", a);
    if (r?.read) render(ic, icon("circle-check", { cls: "ok", label: "Read" }));
    else if (r && r.pct > 0.02) render(ic, icon("book-open", { cls: "reading", label: "In progress" }));
    else render(ic, raw(circle("unread").value.replace('aria-hidden="true"', 'role="img" aria-label="Not read"')));
    if (meta) meta.textContent = !r?.read && r && r.pct > 0.02 ? `${Math.round(r.pct * 100)}% read` : "";
  }
  render($("[data-next]"), nextPanel(c, m));
}

/** What the panel says for a technique's current step, and the label of its button. */
function stepCopy(c: Ctx, t: Technique, s: Step, steps: Step[]): { line: string; button: string } {
  const tech = midSentence(t.title);
  const noteTitle = c.cat.catalog.modules.flatMap((x) => x.notes).find((n) => n.path === t.note)?.title ?? "the note";
  const titleOf = (href: string) => c.cat.byId.get(href.replace(/^\/p\//, "").split(/[?#]/)[0] ?? "")?.title ?? "it";
  switch (s.kind) {
    case "note":
      if (s.missed || steps.some((x) => x.kind === "check" && x.missed)) return { line: `You missed a ${tech} problem in a pattern check, so read “${noteTitle}”${s.missed ? " again" : ""} before the next one`, button: s.missed ? "Read it again" : "Start reading" };
      if (s.detail.endsWith("% read")) return { line: `Finish “${noteTitle}”, the note for ${tech}`, button: "Continue reading" };
      return { line: noteTitle.toLowerCase() === sentenceCase(t.title).toLowerCase() ? `${sentenceCase(t.title)} begins with its note` : `${sentenceCase(t.title)} begins with its note, “${noteTitle}”`, button: "Start reading" };
    case "check":
      return { line: `Check that you can tell ${tech} problems apart from this module's other patterns`, button: "Spot the pattern" };
    case "warmup":
      if (s.detail === "Due for review") return { line: `Your ${tech} warm-up, ${titleOf(s.href)}, is due for review`, button: `Review ${titleOf(s.href)}` };
      return { line: `Warm up on ${titleOf(s.href)}, the first ${tech} problem`, button: `Practice ${titleOf(s.href)}` };
    case "core":
      if (s.count?.due) return { line: `${s.count.due === 1 ? "A review" : `${s.count.due} reviews`} in ${tech} ${s.count.due === 1 ? "is" : "are"} due`, button: `Review ${titleOf(s.href)}` };
      if (s.count?.passed) return { line: `Keep going with ${tech}. You've passed ${s.count.passed} of ${s.count.total} core problems`, button: `Practice ${titleOf(s.href)}` };
      return { line: `Move on to the core ${tech} problems`, button: `Practice ${titleOf(s.href)}` };
  }
}

function nextPanel(c: Ctx, m: Module): SafeHtml {
  const head = html`<h2 id="nx">Next in this module</h2>`;
  const due = moduleIds(c, m).find((id) => statusTag(c.states[id], c.now)?.[0] === "due");
  const dueTitle = due ? (c.cat.byId.get(due)?.title ?? due) : null;
  // The technique the page opened first, then the rest in module order. Signed out, nothing is
  // done, so the panel starts at the top.
  const open = openTechs(c, m);
  const order = [...m.techniques.filter((t) => open.has(t.id)), ...m.techniques.filter((t) => !open.has(t.id))];
  for (const t of signedIn() ? order : m.techniques.slice(0, 1)) {
    const steps = pathOf(c, m, t);
    const s = signedIn() ? currentStep(steps) : (steps[0] ?? null);
    if (!s) continue;
    const { line, button } = stepCopy(c, t, s, steps);
    return html`${head}<p class="text-small text-secondary" style="margin-top:var(--space-2)">${line}</p>
      <a class="btn btn-primary btn-block" style="margin-top:var(--space-4)" href="${s.href}">${button}</a>
      ${due && problemHref(due) !== s.href ? html`<a class="btn btn-ghost btn-block" style="margin-top:var(--space-2)" href="${problemHref(due)}">Review ${dueTitle}</a>` : ""}`;
  }
  if (due)
    return html`${head}<p class="text-small text-secondary" style="margin-top:var(--space-2)">You've finished every lesson here, and a review is due</p>
      <a class="btn btn-primary btn-block" style="margin-top:var(--space-4)" href="${problemHref(due)}">Review ${dueTitle}</a>`;
  return html`${head}<p class="text-small text-secondary" style="margin-top:var(--space-2)">You've finished every lesson in this module. Your reviews will show up on Today when they're due</p>`;
}

let unmountUpNext: (() => void) | null = null;
let unmountCheck: (() => void) | null = null;

/** "Spot the pattern" under the module's techniques, mounted once per page so a progress reload can't reset a round. */
async function showCheck(c: Ctx, t: TrainerApi): Promise<void> {
  const el = $("[data-check]");
  const m = c.cat.catalog.modules.find((x) => x.id === $("[data-learn='module']")?.dataset["module"]);
  if (!el || !m || el.dataset["mounted"]) return;
  if (!hasCheck(m)) {
    el.hidden = true;
    return;
  }
  el.dataset["mounted"] = "1";
  const { mountPatternCheck } = await import("../components/learn/PatternCheck");
  const focus = new URLSearchParams(location.search).get("check");
  const signed = signedIn();
  unmountCheck?.();
  unmountCheck = mountPatternCheck(el, {
    catalog: c.cat.catalog,
    module: m,
    problems: c.cat.byId,
    // Read through ctx, so a sync that lands after the mount still counts.
    started: (id) => pstatus((ctx ?? c).states[id]) !== "unseen",
    focus,
    signedIn: signed,
    record: async (q: CheckQuestion, picked: string) => {
      // Signed out, Learn keeps no progress, so the answer only shows on screen.
      if (!signed) return;
      await appendEvent(checkEvent(t, q, picked));
      // The lesson path above follows the answer without a reload.
      const cur = ctx ?? c;
      const k = `${m.id}/${q.technique}`;
      const was = cur.checks.get(k) ?? { right: 0, missed: 0, open: false };
      const right = picked === q.answer;
      cur.checks.set(k, right ? { ...was, right: was.right + 1, open: false } : { ...was, missed: was.missed + 1, open: true });
      renderModulePage(cur);
    },
  });
  // The section mounts after the page arrives, so a #check link has nothing to land on until now.
  if (location.hash === "#check") {
    requestAnimationFrame(() => {
      const sec = el.querySelector<HTMLElement>("#check:not([hidden])");
      if (!sec) return;
      sec.scrollIntoView({ block: "start" });
      sec.querySelector<HTMLElement>("h3")?.focus({ preventScroll: true });
    });
  }
}

let unmountMixed: (() => void) | null = null;

/** Modules with a problem the learner has opened, the ones a mixed round draws from. */
function startedModules(c: Ctx): string[] {
  const all = c.cat.catalog.problems;
  return c.cat.catalog.modules
    .filter((m) => m.techniques.some((t) => t.problems.some((i) => pstatus(c.states[all[i]?.id ?? ""]) !== "unseen")))
    .map((m) => m.id);
}

/** "Spot the pattern across modules" on the map, once two started modules can mix. Signed out the map keeps no progress, so it never shows. */
async function showMixed(c: Ctx, t: TrainerApi): Promise<void> {
  const el = $("[data-mixed]");
  if (!el || el.dataset["mounted"]) return;
  const mods = startedModules(c);
  if (!signedIn() || !hasMixed(c.cat.catalog, mods)) {
    el.hidden = true;
    return;
  }
  el.dataset["mounted"] = "1";
  const { mountPatternCheck } = await import("../components/learn/PatternCheck");
  unmountMixed?.();
  unmountMixed = mountPatternCheck(el, {
    catalog: c.cat.catalog,
    mixed: mods,
    problems: c.cat.byId,
    started: (id) => pstatus((ctx ?? c).states[id]) !== "unseen",
    signedIn: true,
    record: async (q: CheckQuestion, picked: string) => {
      await appendEvent(checkEvent(t, q, picked));
      const cur = ctx ?? c;
      const k = `${q.module}/${q.technique}`;
      const was = cur.checks.get(k) ?? { right: 0, missed: 0, open: false };
      cur.checks.set(k, picked === q.answer ? { ...was, right: was.right + 1, open: false } : { ...was, missed: was.missed + 1, open: true });
    },
  });
  el.hidden = false;
}

// Back restores scroll before the map renders, so the place is kept as the top module row and its offset.
type Place = { module: string; top: number };
const places = new Map<number, Place>();
let here: number | null = null;
let restore: Place | undefined;

document.addEventListener("astro:before-preparation", () => {
  const row = $$("[data-learn='map'] [data-module]").find((el) => el.getBoundingClientRect().bottom > 0);
  if (row && here !== null) places.set(here, { module: row.dataset["module"] ?? "", top: row.getBoundingClientRect().top });
});

document.addEventListener("astro:before-swap", (e) => {
  restore = e.navigationType === "traverse" ? places.get(history.state?.index) : undefined;
  unmountCheck?.();
  unmountCheck = null;
  unmountMixed?.();
  unmountMixed = null;
});

/** The lesson the plan needs next, at the top of the map. */
async function showUpNext(c: Ctx, plan: Plan | null, run: number): Promise<void> {
  const el = $("[data-upnext]");
  if (!el) return;
  const up = upNext({ catalog: c.cat.catalog, plan, next: signedIn() ? c.next : null, reads: c.reads, signedIn: signedIn(), fresh: !Object.keys(c.states).length, started: (id) => pstatus(c.states[id]) !== "unseen" });
  if (!up) {
    delete el.dataset["up"];
    el.hidden = true;
    $("[data-start]")?.removeAttribute("hidden");
    return;
  }
  // A sync that changes nothing on the card leaves it mounted, so an open step-through stays open.
  const key = JSON.stringify([up.note.path, up.module?.id, up.reason, up.then, up.thenNotes.map((n) => n.path), up.pct]);
  if (key === el.dataset["up"] && !el.hidden) return;
  const { mountUpNext } = await import("../components/learn/UpNext");
  // A newer load started while the card's code loaded; it paints instead.
  if (run !== loads) return;
  el.dataset["up"] = key;
  unmountUpNext?.();
  const d = new Date(c.now);
  const today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  unmountUpNext = mountUpNext(el, {
    up,
    minutes: c.minutes[up.note.path] ?? 10,
    today,
    problems: c.cat.byId,
    modIndex: up.module ? c.cat.catalog.modules.indexOf(up.module) : null,
    noteMinutes: c.minutes,
  });
  el.hidden = false;
  // A start-here note on the card lists the ones after it, so the row below would repeat them.
  const start = $("[data-start]");
  if (start) start.hidden = !up.module;
}

/** Bumped by every load, so a slower earlier load can't paint over a newer one. */
let loads = 0;

async function load(): Promise<void> {
  const root = $("[data-learn]");
  if (!root) return;
  const run = ++loads;
  const minutes = JSON.parse($("[data-minutes]")?.textContent ?? "{}") as Record<string, number>;
  try {
    // Signed out, the map is read-only: no progress, even if this browser has some.
    const [cat, t, events] = await Promise.all([loadCatalog(), loadTrainer(), readEvents()]);
    if (run !== loads) return;
    const now = Date.now();
    const states = events.trim() ? t.states(events) : {};
    let weak = new Set<string>();
    const checks = new Map<string, CheckRecord>();
    let next: string | null = null;
    if (events.trim()) {
      try {
        const skills = t.skills(events, planSettings()).techniques;
        weak = new Set(skills.filter((s) => s.weak).map((s) => `${s.module}/${s.technique}`));
        if (signedIn())
          for (const s of skills) if (s.checks) checks.set(`${s.module}/${s.technique}`, { right: s.checks.right, missed: s.checks.missed, open: !!s.checks.open_miss });
      } catch {
        // Weak spots need the skill model; without it the Weak filter is just empty.
      }
      recordStats(t.stats(events, { now }));
    }
    try {
      next = t.today(events, { now, newPerDay: readPrefs().newPerDay })[0]?.problem ?? null;
    } catch {
      next = null;
    }
    let plan: Plan | null = null;
    if (events.trim())
      try {
        plan = t.plan(events, planSettings(), { now });
      } catch {
        plan = null;
      }
    ctx = { cat, states, weak, next, now, reads: signedIn() ? allReads() : {}, minutes, checks };
    if (root.dataset["learn"] === "map") void showUpNext(ctx, plan, run);
    $("[data-error]")?.setAttribute("hidden", "");
    if (root.dataset["learn"] === "map") {
      renderMap(ctx);
      void showMixed(ctx, t);
    }
    else {
      renderModulePage(ctx);
      void showCheck(ctx, t);
    }
    const place = restore;
    restore = undefined;
    const row = place && $(`[data-module="${place.module}"]`);
    if (place && row) scrollBy({ top: row.getBoundingClientRect().top - place.top, behavior: "instant" });
  } catch {
    if (run !== loads) return;
    $("[data-error]")?.removeAttribute("hidden");
    $("[data-upnext]")?.setAttribute("hidden", "");
  }
}

function rerender(): void {
  if (!ctx) return;
  if ($("[data-learn='map']")) renderMap(ctx);
  else renderModulePage(ctx);
}

document.addEventListener("astro:page-load", () => {
  here = history.state?.index ?? null;
  ctx = null;
  mode = "all";
  query = "";
  void load();
});
// On a fresh browser the account's history arrives after the first paint ("myleet:synced"),
// so Learn repaints then instead of waiting for a visit to Today.
for (const ev of ["myleet:progress", "myleet:synced"]) window.addEventListener(ev, () => void ($("[data-learn]") && load()));

document.addEventListener("click", (e) => {
  if (!$("[data-learn]")) return;
  const t = e.target as Element;
  const modRow = t.closest<HTMLButtonElement>(".mod-row");
  const tech = t.closest<HTMLElement>("[data-tech]");
  const seg = t.closest<HTMLElement>("[data-seg] button");
  const set = t.closest<HTMLElement>("[data-set-mode]");
  if (modRow) toggleModule(modRow.closest<HTMLElement>("[data-module]")?.dataset["module"] ?? "");
  else if (tech) toggleTech(tech.dataset["techMod"] ?? "", tech.dataset["tech"] ?? "");
  else if (seg || set) setMode(((seg ?? set)?.dataset[seg ? "mode" : "setMode"] ?? "all") as FilterMode);
  else if (t.closest("[data-clear]")) {
    const f = $<HTMLInputElement>("[data-filter]");
    if (f) f.value = "";
    query = "";
    rerender();
  } else if (t.closest("[data-retry]")) void load();
});

document.addEventListener("input", (e) => {
  const f = (e.target as Element).closest<HTMLInputElement>("[data-filter]");
  if (!f) return;
  query = f.value;
  rerender();
});

function setMode(m: FilterMode): void {
  mode = m;
  rerender();
}

const rows = () => $$(".mod:not([hidden]) .mod-row, .tech-collapsed, .tech .qrow").filter((el) => el.offsetParent !== null);

function move(d: 1 | -1): void {
  const list = rows();
  if (!list.length) return;
  const cur = list.findIndex((el) => el.classList.contains("is-kbd"));
  const next = list[Math.max(0, Math.min(list.length - 1, cur < 0 ? 0 : cur + d))];
  for (const el of list) el.classList.remove("is-kbd");
  next?.classList.add("is-kbd");
  next?.focus({ preventScroll: true });
  next?.scrollIntoView({ block: "nearest" });
}

const focused = () => $(".is-kbd") ?? (document.activeElement as HTMLElement | null);

document.addEventListener("keydown", (e) => {
  if (!$("[data-learn]") || e.metaKey || e.ctrlKey || e.altKey || e.defaultPrevented || document.querySelector("dialog[open]")) return;
  const a = document.activeElement as HTMLElement | null;
  if (a && (/^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) || a.isContentEditable)) {
    if (e.key === "Escape" && a.matches("[data-filter]")) a.blur();
    return;
  }
  // The pattern check and the Up next viewer own their keys (1 to 4, k, arrows).
  if ((e.target as Element | null)?.closest?.("[data-check], [data-upnext]")) return;
  const el = focused();
  const modId = el?.closest<HTMLElement>("[data-module]")?.dataset["module"];
  const map = !!$("[data-learn='map']");
  const keys: Record<string, () => void> = {
    j: () => move(1),
    k: () => move(-1),
    "/": () => $<HTMLInputElement>("[data-filter]")?.focus(),
    "1": () => setMode("all"),
    "2": () => setMode("due"),
    "3": () => setMode("weak"),
    "4": () => setMode("new"),
    ArrowRight: () => map && modId && el?.matches(".mod-row") && toggleModule(modId, true),
    ArrowLeft: () => map && modId && el?.matches(".mod-row") && toggleModule(modId, false),
    o: () => {
      const href = el?.closest(".mod")?.querySelector<HTMLElement>(".mod-row")?.dataset["href"];
      if (href) location.assign(href);
    },
    n: () => {
      const sec = el?.closest(".tech") ?? el;
      const note = sec?.querySelector<HTMLAnchorElement>("[data-tech-note]");
      if (note) location.assign(note.href);
    },
  };
  const fn = keys[e.key];
  if (!fn) return;
  e.preventDefault();
  fn();
});
