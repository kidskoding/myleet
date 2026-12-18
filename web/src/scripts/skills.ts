// Skills (/progress/skills): weak spots with their evidence and one next step each, what
// the diagnostic found per pattern, and the skill map of every technique. Weak spots come
// from the wasm skill model; the diagnostic read comes from lib/skills-diagnostic.
import { sentenceCase } from "../lib/display";
import { habitLink } from "../lib/learn-links";
import { planSettings } from "../lib/prefs";
import { readEvents } from "../lib/progress";
import { parseEvents } from "../lib/attempts";
import { countsLine } from "../lib/diagnostic";
import { diagnosticRead, UNSTARTED_PLACED, readFor, readForModule, showRead, sinceText, type DiagnosticRead, type TopicRead } from "../lib/skills-diagnostic";
import { problemHref, ROUTES } from "../lib/routes";
import { loadCatalog } from "../lib/catalog";
import { bold } from "../lib/ui/emphasis";
import { dateOf, isoDay, midSentence, weekdayIndex, DAY_LONG } from "../lib/schedule";
import { actionHref, CARDS_SHOWN, causeCounts, CAUSE_WORD, inPlanOn, skillsState, spotList } from "../lib/skills-view";
import { loadTrainer, type TrainerApi } from "../lib/trainer";
import type { HabitStat, MistakeProfile, PatternDrill, Plan, Skill, SkillAction } from "../lib/types";
import { drillEvent, drillKey, drillNextHref, isRunning, startDrill, streakSentence } from "../lib/pattern-drill";
import { bar, plural, tag } from "../lib/ui/bits";
import { html, render, type SafeHtml } from "../lib/ui/html";
import { errorPanel } from "../lib/ui/overlay";
import { icon, type IconName } from "../lib/ui/icons";
import { confidence, LEVEL_WORD, LEVELS, levelIndex, placementTag, trend } from "../lib/ui/personal";

interface Ctx {
  skills: Skill[];
  plan: Plan | null;
  today: string;
  mistakes: MistakeProfile | null;
  /** Problem id to title, for the problems a mistake showed up in. */
  titles: Map<string, string>;
  /** The latest diagnostic, and `read` once paint decides the page should show it. */
  all: DiagnosticRead | null;
  read: DiagnosticRead | null;
  t: TrainerApi;
  events: string;
  /** The pattern drill in progress, if any. */
  drill: PatternDrill | null;
  /** Each technique's drill as it would start now, filled as cards first paint. */
  previews: Map<string, PatternDrill | null>;
}

const MODE_KEY = "myleet:skills-mode";
let ctx: Ctx | undefined;
let showAll = false;
let openKey: string | null = null;

const $ = <T extends HTMLElement = HTMLElement>(sel: string, root: ParentNode = document) => root.querySelector<T>(sel);
const root = () => $("[data-skills]");
const keyOf = (s: Skill) => `${s.module}/${s.technique}`;
const fmtDay = (d: string) => dateOf(d).toLocaleDateString(undefined, { month: "short", day: "numeric" });

function mode(): "weak" | "module" {
  try {
    return localStorage.getItem(MODE_KEY) === "module" ? "module" : "weak";
  } catch {
    return "weak";
  }
}

const MARK_ICON: Record<string, IconName> = { clean: "check", missed: "x", hint: "lightbulb", over: "clock-3" };
const MARK_WORD: Record<string, string> = { clean: "clean pass", missed: "missed", hint: "passed with help", over: "passed over time" };
const ACTION_ICON: Record<SkillAction["kind"], IconName> = {
  read_note: "book-open",
  warmup: "footprints",
  edge_case_redo: "crosshair",
  timed_rep: "timer",
  spaced_redo: "repeat",
  next: "arrow-right",
};

function whenPlanned(c: Ctx, a: SkillAction): string | null {
  const d = inPlanOn(c.plan, a.problem);
  return d ? plannedText(c, d) : null;
}

function plannedText(c: Ctx, d: string): string {
  const diff = Math.round((dateOf(d).getTime() - dateOf(c.today).getTime()) / 86_400_000);
  const when = diff === 0 ? "for tonight" : diff === 1 ? "for tomorrow" : `for ${DAY_LONG[weekdayIndex(d)]}`;
  return diff === 0 ? `It's planned ${when}, so starting it here counts as that session` : `It's planned ${when}. Starting it now moves it up`;
}

function attemptStrip(s: Skill): SafeHtml {
  const h = s.history;
  return html`<ol class="attempts" aria-label="Attempts, oldest first">${h.map(
    (a, i) =>
      html`<li class="att ${a.mark}${i === h.length - 1 ? " newest" : ""}"><span class="mk" role="img" aria-label="${fmtDay(a.date)}: ${a.title}, ${a.detail}, ${MARK_WORD[a.mark] ?? a.mark}">${icon(MARK_ICON[a.mark] ?? "check")}</span><span>${dateOf(a.date).getDate()}</span></li>`,
  )}</ol>`;
}

function spotCard(c: Ctx, s: Skill, i: number, compact: boolean): SafeHtml {
  const first = !s.weak_spot && s.watch;
  const tags = html`${first ? html`<span class="tag watch">Early sign</span>` : tag("weak", "Weak spot")}${s.cause ? html`<span class="tag cause">${CAUSE_WORD[s.cause]}</span>` : ""}${trend(s.trend, s.recent, !!s.weak_spot)}${confidence(s)}`;
  const title = html`<h3 id="sp-${i}"><button type="button" data-open="${keyOf(s)}">${sentenceCase(s.technique_title)}</button><small>${sentenceCase(s.module_title)}</small></h3>${s.gloss ? html`<p class="gloss">${s.gloss.charAt(0).toUpperCase()}${s.gloss.slice(1)}</p>` : ""}`;
  if (compact) {
    return html`<li><article class="panel spot compact${first ? " lowconf" : ""}" aria-labelledby="sp-${i}" tabindex="-1" data-spot="${keyOf(s)}"><div><div class="spot-top">${tags}</div>${title}</div><button type="button" class="btn btn-ghost btn-sm" data-open="${keyOf(s)}">Details</button></article></li>`;
  }
  const [step, ...alts] = s.actions;
  const range = s.history.length ? `${fmtDay(s.history[0]!.date)} to ${fmtDay(s.history.at(-1)!.date)}` : "";
  const counts = causeCounts(s).filter(([, n]) => n > 0);
  return html`<li><article class="panel spot${first ? " lowconf" : ""}" aria-labelledby="sp-${i}" tabindex="-1" data-spot="${keyOf(s)}">
    <div>
      <div class="spot-top">${tags}</div>${title}
      <p class="diag">${s.diagnosis.replace(/\.$/, "")}</p>
      <div class="evid">${attemptStrip(s)}<div class="counts"><span class="range">${range}, oldest first</span>${counts.map(([k, n]) => html`<span><b>${n}</b> ${CAUSE_WORD[k].toLowerCase()}</span>`)}</div></div>
    </div>
    <div class="act"><h4>Next step</h4>
      ${step
        ? html`<div class="step"><a class="btn ${i === 0 ? "btn-primary" : "btn-secondary"}" href="${actionHref(s, step)}" data-step-link>${icon(ACTION_ICON[step.kind])}<span>${step.title}<small>${step.minutes} min. ${step.reason}</small></span></a>${
            whenPlanned(c, step) ? html`<p>${whenPlanned(c, step)}</p>` : ""
          }</div>`
        : html`<p class="fineprint">Keep going. Each attempt makes this read a little sharper</p>`}
      ${altList(s, alts, drillRow(c, s))}
    </div>
  </article></li>`;
}

function altList(s: Skill, alts: SkillAction[], drill: SafeHtml | null): SafeHtml | "" {
  const shown = alts.slice(0, 2);
  if (!shown.length && !drill) return "";
  return html`<ul class="alts" aria-label="Other options">${shown.map((a) => html`<li>${icon(ACTION_ICON[a.kind])}<a href="${actionHref(s, a)}">${a.title}<small>${a.reason}</small></a><span class="m">${a.minutes}m</span></li>`)}${drill ?? ""}</ul>`;
}

/** Problems from this technique until three clean passes in a row, or the drill already running on it. */
function drillRow(c: Ctx, s: Skill): SafeHtml | null {
  const key = drillKey(s);
  const running = isRunning(c.drill) ? c.drill : null;
  if (running && drillKey(running) === key) {
    const href = drillNextHref(running);
    return href && running.next
      ? html`<li>${icon("target")}<a href="${href}">Continue the drill<small>${streakSentence(running)}. Next is ${running.next.problem.title}</small></a><span class="m"></span></li>`
      : null;
  }
  if (!c.previews.has(key)) {
    try {
      c.previews.set(key, c.t.patternDrill(`${c.events}${drillEvent(c.t, key, "start")}\n`));
    } catch {
      c.previews.set(key, null);
    }
  }
  const preview = c.previews.get(key) ?? null;
  const href = preview && drillNextHref(preview);
  if (!preview?.next || !href) return null;
  const swap = running ? `. This replaces your ${midSentence(running.technique_title)} drill` : "";
  return html`<li>${icon("target")}<a href="${href}" data-drill="${key}">Drill this pattern<small>You'll work through this pattern's problems until you pass ${preview.need} clean in a row, starting with ${preview.next.problem.title}${swap}</small></a><span class="m"></span></li>`;
}

function mapCell(s: Skill, low: boolean): SafeHtml {
  const tries = s.recent;
  const faint = tries > 0 && tries < 4;
  const lvl = (s.evidence.attempts ?? 0) > 0 ? Math.max(1, levelIndex(s.level)) : 0;
  const weak = s.weak_spot && !low;
  const label = `${sentenceCase(s.technique_title)}: ${lvl ? LEVEL_WORD[s.level] : "not started"}${faint ? `, only ${tries} ${tries === 1 ? "try" : "tries"}` : ""}${s.trend === "improving" ? ", improving" : s.trend === "slipping" ? ", slipping" : ""}${weak ? ", weak spot" : ""}`;
  return html`<button type="button" role="gridcell" class="cell${faint ? " faint" : ""}${lvl ? "" : " new"}" data-l="${lvl}" data-open="${keyOf(s)}" aria-label="${label}" aria-pressed="${openKey === keyOf(s) ? "true" : "false"}" tabindex="-1">
    <span class="n">${sentenceCase(s.technique_title)}</span>
    <span class="l">${lvl ? html`<span class="pips" aria-hidden="true"><b></b><b></b><b></b><b></b></span>${LEVEL_WORD[s.level]}` : "New"}${faint ? `, ${tries} ${tries === 1 ? "try" : "tries"}` : ""}${
      s.trend === "improving" ? icon("trending-up") : s.trend === "slipping" ? icon("trending-down") : ""
    }${weak ? html`<span class="wkw">Weak spot</span>` : ""}</span>
  </button>`;
}

function skillMap(c: Ctx, low: boolean): SafeHtml {
  const mods: { id: string; title: string; ts: Skill[] }[] = [];
  for (const s of c.skills) {
    const last = mods.at(-1);
    if (last?.id === s.module) last.ts.push(s);
    else mods.push({ id: s.module, title: s.module_title, ts: [s] });
  }
  return html`<div class="panel map" role="grid" aria-label="Skill map: every technique by module" data-map>${mods.map((m) => {
    const started = m.ts.filter((s) => (s.evidence.attempts ?? 0) > 0).length;
    const placed = started ? undefined : readForModule(c.read, m.id);
    return html`<div class="mrow" role="row"><h3 role="rowheader">${sentenceCase(m.title)}<small>${started ? `${started} of ${m.ts.length} started` : placed ? UNSTARTED_PLACED[placed.level] : "Not started"}</small></h3><div class="cells">${m.ts.map((s) => mapCell(s, low))}</div></div>`;
  })}</div>`;
}

function detail(c: Ctx, s: Skill): SafeHtml {
  const li = levelIndex(s.level);
  const max = Math.max(1, ...causeCounts(s).map(([, n]) => n));
  const weeks = s.clean_per_week;
  const wmax = Math.max(1, ...weeks);
  const start = dateOf(c.today);
  start.setDate(start.getDate() - 7 * (weeks.length - 1) - 6);
  const weekLabel = (i: number) => {
    const d = new Date(start);
    d.setDate(start.getDate() + i * 7);
    return i === 0 || d.getDate() <= 7 ? d.toLocaleDateString(undefined, { month: "short", day: "numeric" }) : String(d.getDate());
  };
  return html`<div class="dr-head"><div><h2 id="dt-h">${sentenceCase(s.technique_title)}</h2><p>${s.gloss ? `${s.gloss.charAt(0).toUpperCase()}${s.gloss.slice(1)}. ` : ""}Technique ${s.technique_number} of ${s.techniques_in_module} in ${midSentence(s.module_title)}. You've started ${s.seen} of its ${s.total} problems</p></div><button type="button" class="icon-btn" data-close aria-label="Close (Esc)">${icon("x")}</button></div>
    <div class="lvlrow" aria-label="Level: ${LEVEL_WORD[s.level]}">${LEVELS.map((l, i) => html`<span class="${i === li ? "on" : ""}" style="--lvl:var(--lvl-${i})">${LEVEL_WORD[l]}</span>`)}</div>
    <div class="dmeta">${trend(s.trend, s.recent)}${confidence(s)}</div>
    ${diagnosticNote(readFor(c.read, s))}
    ${s.diagnosis ? html`<div class="dsec"><h3>Diagnosis</h3><p class="diag">${s.diagnosis.replace(/\.$/, "")}</p></div>` : html`<div class="dsec"><p class="fineprint">After a few attempts, we'll show you which parts need practice</p></div>`}
    <div class="dsec"><h3>Where attempts went wrong</h3><div class="causes">${causeCounts(s).map(
      ([k, n]) => html`<div><span>${CAUSE_WORD[k]}</span>${bar([{ value: n / max, kind: "c" }])}<b>${n}</b></div>`,
    )}</div></div>
    <div class="dsec"><h3>Clean passes per week</h3><div class="weeks" role="img" aria-label="Clean passes per week, last 6 weeks: ${weeks.join(", ")}">${weeks.map(
      (n, i) => html`<div><i class="${n ? "c" : "x"}" style="height:${n ? Math.max(8, (n / wmax) * 52) : 4}px"></i><span>${weekLabel(i)}</span></div>`,
    )}</div></div>
    ${s.history.length
      ? html`<div class="dsec"><h3>Attempts</h3><table class="att-tbl"><tbody>${[...s.history].reverse().map(
          (a) => html`<tr><td>${a.title}</td><td>${a.mark === "clean" ? tag("pass", "Clean") : a.mark === "missed" ? tag("fail", "Missed") : tag("outline", a.mark === "hint" ? "With help" : "Over time")} ${a.cause ? CAUSE_WORD[a.cause] : ""}</td><td>${fmtDay(a.date)}</td></tr>`,
        )}</tbody></table></div>`
      : ""}
    ${s.actions.length
      ? html`<div class="dsec"><h3>Recommended practice</h3><ul class="alts">${s.actions.map(
          (a) => html`<li>${icon(ACTION_ICON[a.kind])}<a href="${actionHref(s, a)}">${a.title}<small>${a.reason.replace(/\.$/, "")}${whenPlanned(c, a) ? `. ${whenPlanned(c, a)}` : ""}</small></a><span class="m">${a.minutes}m</span></li>`,
        )}</ul></div>`
      : ""}`;
}

function diagnosticNote(r: TopicRead | undefined): SafeHtml {
  if (!r) return html``;
  const since = sinceText(r.since);
  return html`<div class="dsec"><h3>Your diagnostic ${placementTag(r.level)}</h3><p class="diag">${r.text}, on ${r.problemTitle}</p>${since ? html`<p class="fineprint">${since}</p>` : ""}</div>`;
}

function diagnosticRow(c: Ctx, r: TopicRead): SafeHtml {
  const s = r.step;
  const since = sinceText(r.since);
  return html`<li><div class="hb-main"><div class="spot-top">${placementTag(r.level)}</div><h3>${r.topic.label}<small>${r.problemTitle}</small></h3><p class="diag">${r.text}</p>${since ? html`<p class="hb-tip">${icon("repeat")}<span>${since}</span></p>` : ""}</div>
    <div class="hb-probs"><h4>Next step</h4>${
      s
        ? html`<ul class="alts"><li>${icon(s.kind === "note" ? "book-open" : "arrow-right")}<a href="${s.href}">${s.title}<small>${s.planned ? plannedText(c, s.planned) : s.reason}</small></a><span class="m">${s.minutes}m</span></li></ul>`
        : html`<p class="fineprint">You've tried every problem in this pattern, and your reviews will keep it fresh</p>`
    }</div></li>`;
}

/** What the diagnostic found per pattern: a first read before practice says more. */
function diagnosticSection(c: Ctx): SafeHtml {
  const r = c.read;
  if (!r) return html``;
  const n = (l: TopicRead["level"]) => r.topics.filter((t) => t.level === l).length;
  const counts = countsLine({ strong: n("strong"), spotted: n("spotted"), shaky: n("shaky"), start: n("start here") });
  return html`<section class="sec" id="diagnostic" aria-labelledby="dg-h"><div class="section-head"><h2 id="dg-h">From your diagnostic</h2><span class="meta">You took it on ${fmtDay(isoDay(new Date(r.at)))}, with ${counts}</span></div>
    <ul class="panel habits">${r.topics.map((t) => diagnosticRow(c, t))}</ul></section>`;
}

/** The section of the guide that teaches what the habit keeps missing. */
function habitReading(h: HabitStat): SafeHtml {
  const l = habitLink(h.habit);
  return l ? html`<a class="hb-read" href="${l.href}">${icon("book-open")}${l.text}</a>` : html``;
}

function habitRow(c: Ctx, h: HabitStat): SafeHtml {
  const more = h.week && h.week !== h.month ? `${h.month} problems in four weeks` : "";
  return html`<li><div class="hb-main"><h3>${h.label}${more ? html`<small>${more}</small>` : ""}</h3><p class="diag">${bold(h.text)}</p><p class="hb-tip">${icon("lightbulb")}<span>${h.tip}</span></p>${habitReading(h)}</div>
    <div class="hb-probs"><h4>Recent problems</h4><ul class="alts">${h.problems.slice(0, 3).map(
      (id) => html`<li>${icon("repeat")}<a href="${problemHref(id)}">${c.titles.get(id) ?? id}</a><span></span></li>`,
    )}</ul></div></li>`;
}

/** Test cases that failed in two or more problems lately, from the names of the failed tests. */
function mistakesSection(c: Ctx): SafeHtml {
  const habits = c.mistakes?.habits ?? [];
  if (!habits.length) return html``;
  return html`<section class="sec" id="mistakes" aria-labelledby="mk-h"><div class="section-head"><h2 id="mk-h">Mistakes you repeat</h2><span class="meta">Test cases that failed in at least two problems over the last four weeks</span></div>
    <ul class="panel habits">${habits.map((h) => habitRow(c, h))}</ul></section>`;
}

function paint(): void {
  const el = root();
  const c = ctx;
  if (!el || !c) return;
  const state = skillsState(c.skills);
  c.read = showRead(c.all, state === "empty" || state === "low-data", Date.now()) ? c.all : null;
  const recent = c.skills.reduce((n, s) => n + s.recent, 0);
  const total = c.skills.reduce((n, s) => n + (s.evidence.attempts ?? 0), 0);
  const back = html`<a class="back" href="${ROUTES.progress}">${icon("arrow-left")}Progress</a>`;
  if (state === "empty") {
    render(
      el,
      html`${back}<header class="head"><div><h1>Skills</h1>${c.read ? html`<p class="lede">Your diagnostic gave a first read on ${plural(c.read.topics.length, "pattern")}. Every attempt from here adds to it</p>` : ""}</div></header>
      ${diagnosticSection(c)}
      <div class="panel empty"><div><h2>Weak spots show up after about 10 attempts</h2><p>You've made ${total} so far, so keep practicing and this page will fill in. Each attempt records how it went (clean, a hint, over time, or a miss) and where it went wrong. Once a technique has a few, we'll tell you what's holding it back and what to do about it</p><div style="margin-top:var(--space-5)"><a class="btn btn-primary" href="${ROUTES.today}">Practice on Today</a></div></div>
        <div><h3>What it looks for</h3><ol><li><b>Stuck at the start.</b> No test passed before you stopped</li><li><b>Wrong approach.</b> You needed a hint or a restart to find the idea, or your answer passed but was slower than expected on big inputs</li><li><b>Edge cases.</b> Most tests passed, but an empty input or a boundary failed</li><li><b>Too slow.</b> The solve was clean, but it went past the time target</li><li><b>Forgetting.</b> You solved it cleanly once, then missed it on a later review</li></ol></div></div>
      ${mistakesSection(c)}
      <section class="sec" aria-labelledby="map-h"><div class="section-head"><h2 id="map-h">Skill map</h2><span class="meta">${new Set(c.skills.map((s) => s.module)).size} modules, ${c.skills.length} techniques. Each fills in as you practice it</span></div>
      ${skillMap(c, true)}</section>`,
    );
    return;
  }
  const low = state === "low-data";
  const spots = spotList(c.skills);
  const m = mode();
  const shown = showAll ? spots : spots.slice(0, CARDS_SHOWN);
  const ordered = m === "module" ? [...shown].sort((a, b) => c.skills.indexOf(a) - c.skills.indexOf(b)) : shown;
  const confirmed = spots.filter((s) => s.weak_spot).length;
  const watching = spots.length - confirmed;
  const planned = spots.filter((s) => s.actions[0] && inPlanOn(c.plan, s.actions[0].problem)).length;
  const meta = low
    ? `Nothing is confirmed yet, but ${watching} ${watching === 1 ? "is" : "are"} worth watching`
    : `You have ${confirmed} ${confirmed === 1 ? "weak spot" : "weak spots"}${watching ? ` and ${watching} more to watch` : ""}${planned ? `. Your plan already has the first step for ${planned === 1 ? "one of them" : `${planned} of them`}` : ""}`;
  render(
    el,
    html`${back}
    <header class="head"><div><h1>Skills</h1><p class="lede">${
      low
        ? `This comes from your ${recent} recent attempts. A technique needs at least 4 attempts before it can count as a weak spot, so the ones with fewer look faded`
        : `What to practice next, from your ${recent} attempts over the last 6 weeks. It updates after every attempt`
    }</p></div>
      <div class="seg" role="group" aria-label="Show"><button type="button" data-mode="weak" aria-pressed="${m === "weak"}">Weak spots first</button><button type="button" data-mode="module" aria-pressed="${m === "module"}">By module</button></div></header>
    ${state === "none-weak"
      ? html`<div class="panel calm">${icon("circle-check")}<div><h2>No weak spots right now</h2><p>Your latest attempt on every technique you've started was a clean pass, so your plan keeps going with new topics and reviews</p></div><a class="btn btn-secondary" href="${ROUTES.plan}">See the plan</a></div>`
      : html`<section class="sec" aria-labelledby="ws-h"><div class="section-head"><h2 id="ws-h">Your weak spots</h2><span class="meta">${meta}</span></div>
        <ol class="spots">${ordered.map((s, i) => spotCard(c, s, i, m === "module"))}</ol>
        ${spots.length > CARDS_SHOWN && !showAll ? html`<button type="button" class="btn btn-ghost spots-more" data-more>Show ${spots.length - CARDS_SHOWN} more</button>` : ""}</section>`}
    ${mistakesSection(c)}
    ${diagnosticSection(c)}
    <section class="sec" aria-labelledby="map-h"><div class="section-head"><h2 id="map-h">Skill map</h2><span class="meta">${new Set(c.skills.map((s) => s.module)).size} modules, ${c.skills.length} techniques. Select a technique to see its attempt history</span></div>
      <div class="map-legend" aria-label="How to read the map"><span><i style="background:var(--lvl-0)"></i>New</span><span><i style="background:var(--lvl-1)"></i>Shaky</span><span><i style="background:var(--lvl-2)"></i>Building</span><span><i style="background:var(--lvl-3)"></i>Solid</span><span><i style="background:var(--lvl-4)"></i>Strong</span><span><i class="faint"></i>Fewer than 4 attempts: limited history</span><span class="weakw"><i class="wk"></i>Weak spot</span><span>${icon("trending-up")}Improving</span><span>${icon("trending-down")}Slipping</span></div>
      ${skillMap(c, low)}</section>`,
  );
  // Roving tabindex: the map is one tab stop.
  const cells = [...el.querySelectorAll<HTMLElement>(".map .cell")];
  const current = cells.find((x) => x.dataset.open === openKey) ?? cells.find((x) => !x.classList.contains("new")) ?? cells[0];
  if (current) current.tabIndex = 0;
}

function openDetail(key: string): void {
  const c = ctx;
  const d = $<HTMLElement>("[data-detail]");
  const s = c?.skills.find((x) => keyOf(x) === key);
  if (!c || !d || !s) return;
  openKey = key;
  render(d, detail(c, s));
  d.hidden = false;
  d.classList.remove("is-leaving");
  for (const cell of document.querySelectorAll<HTMLElement>(".map .cell")) cell.setAttribute("aria-pressed", cell.dataset.open === key ? "true" : "false");
  history.replaceState(history.state, "", `#${key}`);
  d.querySelector<HTMLElement>("[data-close]")?.focus();
}

function closeDetail(): void {
  const d = $<HTMLElement>("[data-detail]");
  if (!d || d.hidden) return;
  const key = openKey;
  openKey = null;
  history.replaceState(history.state, "", location.pathname);
  const done = () => {
    d.hidden = true;
    d.classList.remove("is-leaving");
    for (const cell of document.querySelectorAll<HTMLElement>(".map .cell")) cell.setAttribute("aria-pressed", "false");
    document.querySelector<HTMLElement>(`.map .cell[data-open="${key}"]`)?.focus();
  };
  if (matchMedia("(prefers-reduced-motion: reduce)").matches || document.documentElement.dataset.motion === "reduce") return done();
  d.classList.add("is-leaving");
  setTimeout(done, 240);
}

function onClick(e: MouseEvent): void {
  if (!root()) return;
  const t = e.target as Element;
  const open = t.closest<HTMLElement>("[data-open]");
  const m = t.closest<HTMLElement>("[data-mode]");
  if (t.closest("[data-detail] [data-close]")) return closeDetail();
  if (open?.dataset.open) return openDetail(open.dataset.open);
  const drill = t.closest<HTMLAnchorElement>("a[data-drill]");
  if (drill && ctx && (e.metaKey || e.ctrlKey || e.shiftKey)) {
    void startDrill(ctx.t, drill.dataset.drill ?? "").catch(() => undefined);
    return;
  }
  if (drill && ctx && e.button === 0) {
    e.preventDefault();
    const c = ctx;
    void startDrill(c.t, drill.dataset.drill ?? "")
      .then((d) => {
        location.href = (d && drillNextHref(d)) ?? drill.href;
      })
      .catch(() => {
        location.href = drill.href;
      });
    return;
  }
  if (m) {
    try {
      localStorage.setItem(MODE_KEY, m.dataset.mode ?? "weak");
    } catch {
      // This visit only.
    }
    return paint();
  }
  if (t.closest("[data-more]")) {
    showAll = true;
    return paint();
  }
}

function onKey(e: KeyboardEvent): void {
  if (!root() || e.metaKey || e.ctrlKey || e.altKey || document.querySelector("dialog[open]")) return;
  if (e.key === "Escape") return closeDetail();
  const a = document.activeElement as HTMLElement | null;
  if (a && (/^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) || a.isContentEditable)) return;
  const cell = a?.closest<HTMLElement>(".map .cell");
  if (cell && e.key.startsWith("Arrow")) {
    e.preventDefault();
    const cells = [...document.querySelectorAll<HTMLElement>(".map .cell")];
    const r = cell.getBoundingClientRect();
    let next: HTMLElement | undefined;
    if (e.key === "ArrowRight" || e.key === "ArrowLeft") next = cells[cells.indexOf(cell) + (e.key === "ArrowRight" ? 1 : -1)];
    else {
      const down = e.key === "ArrowDown";
      const rows = cells.filter((x) => (down ? x.getBoundingClientRect().top > r.bottom - 2 : x.getBoundingClientRect().bottom < r.top + 2));
      const rowTop = down ? Math.min(...rows.map((x) => x.getBoundingClientRect().top)) : Math.max(...rows.map((x) => x.getBoundingClientRect().top));
      next = rows.filter((x) => x.getBoundingClientRect().top === rowTop).sort((x, y) => Math.abs(x.getBoundingClientRect().left - r.left) - Math.abs(y.getBoundingClientRect().left - r.left))[0];
    }
    if (next) {
      cell.tabIndex = -1;
      next.tabIndex = 0;
      next.focus();
    }
    return;
  }
  const cards = [...document.querySelectorAll<HTMLElement>(".spot")];
  const card = a?.closest<HTMLElement>(".spot");
  if (e.key === "j" || e.key === "k") {
    e.preventDefault();
    const i = card ? cards.indexOf(card) : -1;
    cards[i < 0 ? 0 : Math.max(0, Math.min(cards.length - 1, i + (e.key === "j" ? 1 : -1)))]?.focus();
  } else if (card && e.key === "Enter" && a === card) {
    card.querySelector<HTMLAnchorElement>("[data-step-link]")?.click();
  } else if (card && e.key === "o") {
    openDetail(card.dataset.spot ?? "");
  }
}

async function init(): Promise<void> {
  if (!root()) return;
  showAll = false;
  try {
    const [t, events, cat] = await Promise.all([loadTrainer(), readEvents(), loadCatalog().catch(() => null)]);
    const now = new Date();
    let mistakes: MistakeProfile | null = null;
    try {
      mistakes = t.mistakes(events, { now: now.getTime() });
    } catch {
      mistakes = null;
    }
    const titles = new Map((cat?.catalog.problems ?? []).map((p) => [p.id, p.title]));
    const skills = t.skills(events, planSettings(), { now: now.getTime() }).techniques;
    let plan: Plan | null = null;
    try {
      plan = t.plan(events, planSettings(), { now: now.getTime() });
    } catch {
      plan = null;
    }
    let all: DiagnosticRead | null = null;
    try {
      all = cat ? diagnosticRead(cat.catalog, t.placement(events).result?.items, parseEvents(events), plan) : null;
    } catch {
      all = null;
    }
    let drill: PatternDrill | null = null;
    try {
      drill = t.patternDrill(events, { now: now.getTime() });
    } catch {
      drill = null;
    }
    ctx = { skills, plan, today: isoDay(now), mistakes, titles, all, read: null, t, events, drill, previews: new Map() };
    paint();
    const hash = decodeURIComponent(location.hash.slice(1));
    if (hash.includes("/")) openDetail(hash);
    else if (hash === "mistakes" || hash === "diagnostic") document.getElementById(hash)?.scrollIntoView({ block: "start" });
  } catch {
    render(
      root(),
      html`<a class="back" href="${ROUTES.progress}">${icon("arrow-left")}Progress</a><header class="head"><div><h1>Skills</h1></div></header>
      ${errorPanel("We couldn't load your attempts", "Your progress is safe. Try again in a moment")}`,
    );
    root()?.querySelector("[data-retry]")?.addEventListener("click", () => void init());
  }
}

document.addEventListener("click", onClick);
// A middle click opens the drill's link in a new tab, so the drill starts here first.
document.addEventListener("auxclick", (e) => {
  const drill = (e.target as Element).closest<HTMLAnchorElement>("a[data-drill]");
  if (drill && ctx && e.button === 1) void startDrill(ctx.t, drill.dataset.drill ?? "").catch(() => undefined);
});
document.addEventListener("keydown", onKey);
document.addEventListener("astro:page-load", () => void init());
for (const ev of ["myleet:synced", "myleet:progress", "myleet:prefs"]) addEventListener(ev, () => root() && void init());

