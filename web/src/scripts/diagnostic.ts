// The diagnostic (/diagnostic, no account needed): intro, eight pattern questions, two or
// three coding problems in the workspace (mode=placement), then results. The run lives in
// localStorage; the finish writes one placement_done line that Today and the plan read.
import { brandIcon } from "../lib/ui/brand";
import { cachedMe } from "../lib/account";
import { parseEvents, runProgress } from "../lib/attempts";
import { loadCatalog, type LoadedCatalog } from "../lib/catalog";
import {
  CODING_MAX,
  codingLead,
  gradeAnswer,
  stepBack,
  topicOf,
  type Answer,
  findings,
  findingText,
  type Finding,
  startCopy,
  summaryLine,
  countsLine,
  gradeCoding,
  nextCoding,
  placementItems,
  QUESTIONS,
  questions,
  type DiagnosticState,
  type Grade,
  type Question,
} from "../lib/diagnostic";
import { gateSteps, signupToToday } from "../lib/ui/guest-gate";
import { sentenceCase } from "../lib/display";
import { daysUntil, planWeeks } from "../lib/plan";
import { companySlug } from "../lib/catalog";
import { planSettings, readPrefs } from "../lib/prefs";
import { appendEvent, readEvents } from "../lib/progress";
import { moduleHref, noteHref, problemHref, ROUTES } from "../lib/routes";
import { midSentence } from "../lib/schedule";
import { loadTrainer, type TrainerApi } from "../lib/trainer";
import type { Level } from "../lib/types";
import { diff, kbd, modChip, plural, tag } from "../lib/ui/bits";
import { html, raw, render, type SafeHtml } from "../lib/ui/html";
import { icon } from "../lib/ui/icons";
import { placementTag } from "../lib/ui/personal";
import { statementExcerpt } from "../lib/statement-excerpt";
import { mountTarget } from "../components/diagnostic/Target";
import { localDay } from "../lib/streak";
import { targetOf } from "../lib/target";

const KEY = "myleet:diagnostic";

let cat: LoadedCatalog | undefined;
let trainer: TrainerApi | undefined;
let qs: Question[] = [];
let shownAt = 0;
let picked: string | null = null;
/** Answers taken back with Back, newest last, so going forward again shows them picked. */
let ahead: Answer[] = [];
let unmountTarget: (() => void) | null = null;
const statements = new Map<string, string | null>();

const root = () => document.querySelector<HTMLElement>("[data-diagnostic]");

function readState(): DiagnosticState | null {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "null") as DiagnosticState | null;
    return v && Array.isArray(v.answers) && Array.isArray(v.coding) ? v : null;
  } catch {
    return null;
  }
}

function saveState(s: DiagnosticState | null): void {
  try {
    if (s) localStorage.setItem(KEY, JSON.stringify(s));
    else localStorage.removeItem(KEY);
  } catch {
    // Without storage the run lasts as long as the tab.
  }
  memory = s;
}
let memory: DiagnosticState | null = null;
const state = (): DiagnosticState | null => readState() ?? memory;

function start(): void {
  const company = targetCompany();
  const s: DiagnosticState = { seed: Math.floor(Math.random() * 2 ** 31), started: Date.now() - 1000, answers: [], coding: [], company: company ? companySlug(company.id) : null };
  saveState(s);
  ahead = [];
  picked = null;
  qs = cat ? questions(cat.catalog, s.seed, company) : [];
  void paint();
}

const title = (id: string) => cat?.byId.get(id)?.title ?? id;
const target = (id: string) => cat?.byId.get(id)?.time_target_secs ?? 900;
const label = (topic: string) => topicOf(topic)?.label ?? topic;

async function codingRuns(s: DiagnosticState) {
  const evs = parseEvents(await readEvents());
  const progress = runProgress(evs, s.coding.map((c) => c.problem), "placement", s.started);
  return {
    grades: progress.map((p) => gradeCoding(p, target(p.problem))),
    mins: progress.map((p) => (p.finished?.elapsedMs == null ? null : Math.max(1, Math.round(p.finished.elapsedMs / 60_000)))),
  };
}
const codingGrades = async (s: DiagnosticState) => (await codingRuns(s)).grades;

const playlistOf = (slug: string | null | undefined) => (slug ? (cat?.catalog.playlists.find((p) => companySlug(p.id) === slug) ?? null) : null);
/** The target company's playlist: the next interview's company, else the first dream company. */
const targetCompany = () => playlistOf(targetOf(readPrefs().plan, localDay()).company);
/** The company a run was started for; runs from before this was saved use today's target. */
const runCompany = (s: DiagnosticState) => (s.company === undefined ? targetCompany() : playlistOf(s.company));
/** The company the run's questions lean on; runs from before this was saved were asked without one. */
const questionCompany = (s: DiagnosticState) => (s.company === undefined ? null : playlistOf(s.company));

const FINDINGS_KEY = "myleet:diagnostic:findings";
function readFindings(): Record<string, Finding> {
  try {
    return JSON.parse(localStorage.getItem(FINDINGS_KEY) ?? "{}") as Record<string, Finding>;
  } catch {
    return {};
  }
}

async function loadStatement(id: string): Promise<void> {
  if (statements.has(id)) return;
  statements.set(id, null);
  statements.set(id, await statementExcerpt(id, cat?.byId.get(id)?.url ?? ""));
  const slot = root()?.querySelector<HTMLElement>(`[data-statement="${CSS.escape(id)}"]`);
  if (slot) render(slot, statementBody(id));
}

function statementBody(id: string): SafeHtml {
  const s = statements.get(id);
  const url = cat?.byId.get(id)?.url;
  if (s === undefined || s === null) return html`<div class="skel" style="height:18px;width:92%"></div><div class="skel" style="height:18px;width:70%;margin-top:8px"></div>`;
  if (s) return raw(s);
  return html`<p>The problem statement didn't load here, but you can read it on LeetCode</p>${url ? html`<a class="btn btn-secondary btn-sm" href="${url}" target="_blank" rel="noopener">${raw(brandIcon("leetcode", 16))}Read it on LeetCode${icon("external-link")}</a>` : ""}`;
}

/** The whole run as one bar: the warm-up questions, then the problems, the last of which only comes after a clean pass. */
function steps(text: string, answered: number, coded: number, stop: boolean, maybe = 1, back = ""): SafeHtml {
  const inProblems = answered >= qs.length;
  const phase = (label: string, n: number, done: number, now: boolean, maybe = 0) =>
    html`<div class="phase ${now ? "now" : ""}" style="--n:${n}"><div class="segs">${Array.from(
      { length: n },
      (_, i) => html`<i class="${i < done ? "on" : now && i === done ? "cur" : i >= n - maybe ? "maybe" : ""}"></i>`,
    )}</div><span class="lbl">${label}</span></div>`;
  return html`<div class="steps">${back ? html`<button class="icon-btn back" type="button" data-prev aria-label="${back}">${icon("arrow-left")}</button>` : ""}<span class="count">${text}</span>${
    stop ? html`<button class="btn btn-ghost btn-sm skip" type="button" data-finish>Stop and see results</button>` : ""
  }</div><div class="track phases" aria-hidden="true">${phase("Warm-up", qs.length, answered, !inProblems)}${phase("Problems", CODING_MAX, coded, inProblems, maybe)}</div>`;
}

function intro(): SafeHtml {
  return html`<section class="q gate" aria-labelledby="d-h" style="margin-top:var(--space-4)">
    <h1 id="d-h" tabindex="-1">Find your level</h1>
    <p class="lede">Let's see what you already know. You'll answer ${QUESTIONS} quick warm-up questions, then code two or three real interview problems. It takes about 15 minutes, and you <strong>don't need an account</strong></p>
    <div data-target-slot></div>
    ${gateSteps([
      [`${QUESTIONS} quick warm-up questions`, "Each one shows a real problem and asks which pattern fits. There's no penalty for guessing, since your answers only pick which problems you get next"],
      ["Then two or three real problems", "You code them in the editor and run the tests, the way you would in an interview. This is what sets your starting point"],
      ["Your starting point", "Nothing here counts against you or goes on your review schedule. It only decides what you study first"],
    ])}
    <div class="gate-actions"><button class="btn btn-primary btn-lg" type="button" data-start>Start ${kbd("enter")}</button><a class="link" href="${ROUTES.howItWorks}">How myleet works</a></div>
  </section>`;
}

function questionView(s: DiagnosticState, q: Question, i: number): SafeHtml {
  const p = cat?.byId.get(q.problem);
  return html`${steps(`Question ${i + 1} of ${qs.length}`, i, 0, s.answers.length > 0, 1, i > 0 ? "Back to the previous question" : "Back to the intro")}
    <section class="q" aria-labelledby="dq-h">
      <h1 id="dq-h" tabindex="-1">Which pattern fits this problem?</h1>
      <div class="dq-problem">
        <div class="head"><h2>${title(q.problem)}</h2>${p ? diff(p.difficulty) : ""}</div>
        <div class="statement" data-statement="${q.problem}">${statementBody(q.problem)}</div>
      </div>
      <fieldset class="options dq" role="radiogroup" aria-labelledby="dq-h">${q.options.map(
        (o, j) => html`<label class="opt"><input type="radio" name="dq" value="${o}" ${picked === o ? "checked" : ""} /><strong>${o}</strong>${kbd(String(j + 1))}</label>`,
      )}</fieldset>
      <div class="next${i + 1 < qs.length ? "" : " stack"}"><button class="btn btn-primary btn-lg" type="button" data-answer ${picked ? "" : "disabled"}>${i + 1 < qs.length ? "Next" : "On to the problems"} ${kbd("enter")}</button><button class="btn btn-ghost dk" type="button" data-dont-know>I don't know this yet</button></div>
    </section>`;
}

const GRADE_TAG: Record<Grade, SafeHtml> = {
  clean: tag("pass", "Clean pass"),
  hinted: tag("progress", "Passed with help or extra time"),
  failed: tag("fail", "Missed"),
  skipped: tag("outline", "Not yet", { dot: false }),
};

/** Why the problem on screen was picked; the company line only ever sits above the company's problem. */
function lead(s: DiagnosticState, i: number): string {
  const c = s.coding[i];
  if (!c) return "It comes from a pattern you weren't sure about";
  const a = s.answers.find((x) => x.topic === c.topic);
  const q = qs.find((x) => x.topic === c.topic);
  return codingLead(c, a && q ? gradeAnswer(q, a) : null, runCompany(s)?.title ?? null);
}

function codingView(s: DiagnosticState, grades: (Grade | null)[]): SafeHtml {
  const nowIdx = grades.findIndex((g) => g === null);
  const done = grades.filter((g) => g !== null).length;
  return html`${steps(`Problem ${Math.min(done + 1, s.coding.length)} of up to ${CODING_MAX}`, qs.length, done, true, s.coding.length < CODING_MAX ? 1 : 0)}
    <section class="q" aria-labelledby="dc-h">
      <h1 id="dc-h" tabindex="-1">${done ? "Next problem" : "Now a real problem"}</h1>
      <p class="sub">${lead(s, nowIdx)}. Solve it the way you would in an interview, with the timer on and no notes. Submit when you're done, or choose <strong>I don't know this yet</strong> in the editor if it's new to you</p>
      <ol class="warm">${s.coding.map((c, i) => {
        const g = grades[i];
        const p = cat?.byId.get(c.problem);
        if (g) return html`<li class="wrow done"><span class="num">${i + 1}</span><div><div class="title">${title(c.problem)}</div><div class="sub">${GRADE_TAG[g]}<span>${label(c.topic)}</span></div></div><span></span></li>`;
        const now = i === nowIdx;
        return html`<li class="wrow ${now ? "now" : "later"}"><span class="num">${i + 1}</span><div><div class="title">${title(c.problem)}</div><div class="sub"><span>${label(c.topic)}</span>${c.company ? tag("outline", `${runCompany(s)?.title ?? "Company"} set`, { dot: false }) : ""}${p ? diff(p.difficulty) : ""}<span>${Math.round(target(c.problem) / 60)} min target</span></div></div>${
          now ? html`<a class="btn btn-primary" href="${problemHref(c.problem, "placement")}" data-solve>Start ${kbd("enter")}</a>` : html`<span></span>`
        }</li>`;
      })}</ol>
    </section>`;
}

function resultsView(t: TrainerApi, events: string): SafeHtml {
  const c = cat as LoadedCatalog;
  const pl = t.placement(events);
  const fmap = readFindings();
  // Grouped by verdict, "Start here" first, then by module so the numbered chips read in order.
  const modIdx = (topic: string) => c.catalog.modules.findIndex((m) => m.id === topicOf(topic)?.module);
  const byLevel: Level[] = ["start here", "shaky", "spotted", "strong"];
  const items = [...(pl.result?.items ?? [])].sort((a, b) => byLevel.indexOf(a.level) - byLevel.indexOf(b.level) || modIdx(a.topic) - modIdx(b.topic));
  const count = (l: Level) => items.filter((i) => i.level === l).length;
  const rec = pl.recommend ? c.catalog.modules.find((m) => m.id === pl.recommend) : undefined;
  const plan = t.plan(events, planSettings());
  const week = planWeeks(plan)[0];
  const firstNew = plan.days.flatMap((d) => d.sessions.flatMap((x) => x.items))
    .filter((x) => x.kind === "new" && x.problem)
    .slice(0, 3);
  const next = (plan.interviews ?? []).find((i) => i.date === plan.interview_date);
  const lead = startCopy({ company: next?.name ?? null, days: plan.interview_date ? daysUntil(plan.interview_date) : null, module: rec ? sentenceCase(rec.title) : null });
  const me = cachedMe();
  const cta = !me
    ? html`<a class="btn btn-primary btn-lg" href="${signupToToday()}">Create your free account to start your plan</a>`
    : readPrefs().plan.onboarded
      ? html`<a class="btn btn-primary btn-lg" href="${ROUTES.today}">Go to Today</a>`
      : html`<a class="btn btn-primary btn-lg" href="${ROUTES.onboarding}">Set up your plan</a>`;
  const [strong, spotted, shaky, start] = [count("strong"), count("spotted"), count("shaky"), count("start here")];
  const counts = countsLine({ strong, spotted, shaky, start });
  // The mesh is the result: each verdict's light pool grows with its count.
  const pool = (n: number) => `${Math.round(12 + (22 * n) / Math.max(1, items.length))}%`;
  const split = ([["strong", strong, "Strong"], ["spotted", spotted, "Spotted"], ["shaky", shaky, "Shaky"], ["start", start, "Start here"]] as const).filter(([, n]) => n > 0);
  return html`<section class="dres" aria-labelledby="dr-h">
    <header class="dres-head">
      <div class="mesh" aria-hidden="true" style="--mesh-1: var(--pass-solid); --mesh-2: var(--due-solid); --mesh-3: var(--ctp-accent); --mesh-a: ${pool(strong)}; --mesh-b: ${pool(shaky)}; --mesh-c: ${pool(start)}"></div>
      <div class="dres-sum">
        <h1 id="dr-h" tabindex="-1">Your starting point</h1>
        <p class="sub">${summaryLine(items.flatMap((i) => (fmap[i.problem] ? [fmap[i.problem] as Finding] : [])))}${items.some((i) => fmap[i.problem]) ? ". " : ""}${counts}.${spotted ? " Spotted means you named the pattern but haven't coded it yet." : ""} None of this goes on your review schedule. It only sets where we start</p>
        <div class="split" role="img" aria-label="${counts}">${split.map(([k, n]) => html`<span class="${k}" style="flex:${n}"></span>`)}</div>
        <ul class="split-key">${split.map(([k, n, name]) => html`<li class="${k}"><span class="num">${n}</span>${name}</li>`)}</ul>
      </div>
    </header>
    <section class="dres-sec" aria-labelledby="dr-topics">
      <h2 class="sec" id="dr-topics">By topic</h2>
      <ul class="topics">${items.map((it, i) => {
        const f = fmap[it.problem];
        const how = f ? findingText(f, label(it.topic)) : ({ skipped: `you chose "I don't know this yet"`, failed: "missed", hinted: "solved with help or extra time", spotted: "spotted the pattern right away", clean: "" }[it.outcome] ?? "");
        const mi = c.catalog.modules.findIndex((m) => m.id === topicOf(it.topic)?.module);
        // A topic to work on links straight to the note that teaches it.
        const meta = cat?.byId.get(it.problem);
        const tech = meta ? c.catalog.modules[meta.module]?.techniques[meta.technique] : undefined;
        const read = (it.level === "shaky" || it.level === "start here") && tech?.note ? html`<a class="read" href="${noteHref(tech.note)}">${icon("book-open")}Read the ${midSentence(tech.title)} note</a>` : "";
        return html`<li class="rise" style="--i:${i}">${mi >= 0 ? modChip(mi) : html`<span></span>`}<span class="name">${label(it.topic)}</span><span class="src">${title(it.problem)}${how ? (f ? `. ${how}` : `, ${how}`) : ""}</span>${read}${placementTag(it.level)}</li>`;
      })}</ul>
    </section>
    <section class="dres-sec start-at" aria-labelledby="dr-week">
      <h2 class="sec" id="dr-week">${lead.heading}</h2>
      <p>${lead.body}${rec ? html`. <a class="link" href="${moduleHref(rec)}">Read its notes</a>` : ""}</p>
      ${week ? html`<p>Your first week has ${plural(week.problems, "problem")}, planned around ${plural(readPrefs().plan.dailyMinutes ?? 60, "minute")} a day. You can change the time after you sign up. Each new pattern starts with a note that teaches it, so you'll never face one cold</p><div class="tech">${week.techniques.slice(0, 5).map((x) => tag("new", sentenceCase(x)))}</div>` : ""}
      ${firstNew.length ? html`<ol>${firstNew.map((x) => html`<li>${x.title}</li>`)}</ol>` : ""}
    </section>
    <div class="next"><button class="btn btn-secondary" type="button" data-retake>${icon("rotate-ccw")}Take it again</button>${me ? html`<a class="link" href="${ROUTES.skills}">See it on Skills</a>` : ""}</div>
    <aside class="l2 save" aria-labelledby="dr-save">
        <h2 id="dr-save">${me ? "Your plan is ready" : "Save this plan"}</h2>
        <p>${me ? "It starts with the patterns that need the most work, so your practice counts from day one" : "A free account keeps this plan and your progress on every device"}</p>
        ${cta}
        ${me ? "" : html`<p class="fine">Until then, your answers stay in this browser</p>`}
      </aside>
  </section>`;
}

async function finish(s: DiagnosticState): Promise<void> {
  if (!trainer || !cat) return;
  const { grades, mins } = await codingRuns(s);
  const items = placementItems(s, qs, grades);
  try {
    if (items.length) localStorage.setItem(FINDINGS_KEY, JSON.stringify(findings(s, qs, grades, mins)));
  } catch {
    // Rows then fall back to the plain outcome text.
  }
  // Stopping before any answer leaves the earlier result (if any) in place.
  if (items.length) await appendEvent(trainer.placementDone(items));
  ahead = [];
  saveState(null);
  await paint();
}

async function paint(): Promise<void> {
  const el = root();
  if (!el || !cat || !trainer) return;
  const s = state();
  const events = await readEvents();
  let body: SafeHtml;
  let focusSel = "h1";
  let results = false;
  if (!s) {
    const pl = trainer.placement(events);
    results = !!(pl.done && pl.result && !pl.result.skipped && pl.result.items.length);
    body = results ? resultsView(trainer, events) : intro();
  } else {
    if (!qs.length) qs = questions(cat.catalog, s.seed, questionCompany(s));
    const i = s.answers.length;
    const q = qs[i];
    if (q) {
      shownAt = Date.now();
      const back = ahead.at(-1);
      if (back?.problem === q.problem && picked === null) picked = back.choice;
      body = questionView(s, q, i);
      void loadStatement(q.problem);
      focusSel = "input:checked, h1";
    } else {
      const grades = await codingGrades(s);
      const next = nextCoding(cat.catalog, s, qs, grades, runCompany(s));
      if (next) {
        s.coding.push(next);
        saveState(s);
        grades.push(null);
      }
      if (!grades.includes(null)) return finish(s);
      body = codingView(s, grades);
    }
  }
  el.classList.toggle("is-results", results);
  unmountTarget?.();
  unmountTarget = null;
  render(el, body);
  const slot = el.querySelector<HTMLElement>("[data-target-slot]");
  if (slot) unmountTarget = mountTarget(slot, cat.catalog.playlists, () => {});
  document.title = "Find your level · myleet";
  el.querySelector<HTMLElement>(focusSel)?.focus({ preventScroll: true });
}

function answer(choice: string | null): void {
  const s = state();
  const q = s ? qs[s.answers.length] : undefined;
  if (!s || !q) return;
  // A question answered before Back keeps the time already spent on it.
  const before = ahead.at(-1)?.problem === q.problem ? (ahead.pop()?.ms ?? 0) : 0;
  s.answers.push({ topic: q.topic, problem: q.problem, choice, ms: before + Date.now() - shownAt });
  picked = null;
  saveState(s);
  void paint();
}

function back(): void {
  const s = state();
  if (s && !s.answers.length && !s.coding.length) {
    saveState(null);
    ahead = [];
    picked = null;
    return void paint();
  }
  const step = s ? stepBack(s) : null;
  if (!step) return;
  // The time spent on the question being left counts toward it when it comes back.
  const cur = qs[step.state.answers.length + 1];
  const top = ahead.at(-1);
  if (cur && top?.problem === cur.problem) top.ms += Date.now() - shownAt;
  ahead.push(step.previous);
  picked = step.previous.choice;
  saveState(step.state);
  void paint();
}

function onClick(e: MouseEvent): void {
  if (!root()) return;
  const t = e.target as Element;
  if (t.closest("[data-start]")) start();
  else if (t.closest("[data-answer]")) answer(picked);
  else if (t.closest("[data-dont-know]")) answer(null);
  else if (t.closest("[data-prev]")) back();
  else if (t.closest("[data-finish]")) {
    const s = state();
    if (s) void finish(s);
  } else if (t.closest("[data-retake]")) start();
}

function onChange(e: Event): void {
  const input = e.target as HTMLInputElement;
  if (!root() || input.name !== "dq") return;
  picked = input.value;
  const b = root()?.querySelector<HTMLButtonElement>("[data-answer]");
  if (b) b.disabled = false;
}

function onKey(e: KeyboardEvent): void {
  const el = root();
  if (!el || e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || document.querySelector("dialog[open]")) return;
  const a = document.activeElement as HTMLElement | null;
  if (a && (a.tagName === "BUTTON" || a.tagName === "A") && e.key === "Enter") return;
  // Typing a date in the intro's target card isn't a shortcut.
  if (a instanceof HTMLInputElement && a.type !== "radio") return;
  const radios = [...el.querySelectorAll<HTMLInputElement>('input[name="dq"]')];
  const n = Number(e.key);
  if (radios.length && n >= 1 && n <= radios.length) {
    e.preventDefault();
    const r = radios[n - 1];
    if (r) {
      r.checked = true;
      r.focus();
      r.dispatchEvent(new Event("change", { bubbles: true }));
    }
  } else if (e.key === "Enter") {
    const b = el.querySelector<HTMLElement>("[data-start], [data-answer]:not([disabled]), [data-solve]");
    if (b) {
      e.preventDefault();
      b.click();
    }
  }
}

async function init(): Promise<void> {
  const el = root();
  if (!el) return;
  qs = [];
  try {
    [cat, trainer] = await Promise.all([loadCatalog(), loadTrainer()]);
  } catch {
    render(
      el,
      html`<div class="panel state-note" role="alert"><h2>We couldn't load the problems</h2><p>The diagnostic needs to download the problem list once. Check your connection and try again</p><div class="actions"><button class="btn btn-primary" type="button" onclick="location.reload()">Try again</button></div></div>`,
    );
    return;
  }
  await paint();
}

document.addEventListener("click", onClick);
document.addEventListener("change", onChange);
document.addEventListener("keydown", onKey);
document.addEventListener("astro:page-load", () => void init());
// Back from the workspace in the same tab (bfcache) shows the finished attempt.
addEventListener("pageshow", (e: PageTransitionEvent) => e.persisted && root() && void paint());
