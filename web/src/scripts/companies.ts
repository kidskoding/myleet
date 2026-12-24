// Companies: the index (/companies) and prep pages (/companies/<slug>), filled from the
// trainer and local progress. Pins are the plan's target companies (prefs.plan.companies).
import { setRow, SET_FOLD } from "../components/companies/rows";
import { parseEvents } from "../lib/attempts";
import { companySlug, loadCatalog, type LoadedCatalog } from "../lib/catalog";
import { companyLogo } from "../lib/company-logos";
import { dropShared, entryState, FOCUS_TEXT, focusNext, focusOrder, lastCleanSet, leans, perDay, readiness, topicReadiness, upcomingByCompany, type Readiness } from "../lib/companies";
import { sentenceCase } from "../lib/display";
import { isDue, statusTag } from "../lib/learn";
import { daysUntil, shortDate } from "../lib/plan";
import { pacingInterview, planSettings, readPrefs, updatePrefs } from "../lib/prefs";
import { requireAccount } from "../lib/access";
import { readEvents } from "../lib/progress";
import { companyProblemHref } from "../lib/practice-context";
import { moduleHref, ROUTES, sessionHref } from "../lib/routes";
import { clock, minuteOf } from "../lib/schedule";
import { addDays, localDay, recordStats } from "../lib/streak";
import { loadTrainer, type TrainerApi } from "../lib/trainer";
import type { Playlist, Skill, State } from "../lib/types";
import { bar, plural, tag } from "../lib/ui/bits";
import { html, raw, render, type SafeHtml } from "../lib/ui/html";
import { paceStatus } from "../lib/ui/personal";
import { toast } from "../lib/ui/overlay";

interface Ctx {
  cat: LoadedCatalog;
  t: TrainerApi | null;
  events: string;
  states: Record<string, State>;
  clean: Set<string>;
  skills: Skill[];
  /** Module id to LeetCode solves, from a connected profile. */
  leetcode: Record<string, number>;
  now: number;
  /** problem id to reporter count, from "I was asked this" reports. */
  reported: Map<string, number>;
}

let ctx: Ctx | null = null;
let technique: string | null = null;
let show: "all" | "notready" | "due" = "all";

const $ = <T extends HTMLElement = HTMLElement>(sel: string, root: ParentNode = document) => root.querySelector<T>(sel);
const $$ = <T extends HTMLElement = HTMLElement>(sel: string, root: ParentNode = document) => [...root.querySelectorAll<T>(sel)];
const root = () => $("[data-cos]");

const pins = (): string[] => readPrefs().plan.companies;
const bySlug = (c: Ctx, slug: string) => c.cat.catalog.playlists.find((p) => companySlug(p.id) === slug);

function readyBar(r: Readiness, label: string): SafeHtml {
  const n = Math.max(1, r.tracked);
  return bar(
    [
      { value: r.mastered / n, kind: "m" },
      { value: r.climbing / n, kind: "c" },
      { value: r.started / n, kind: "s" },
    ],
    label,
  );
}

const readyLabel = (r: Readiness) => `${r.ready} of ${r.tracked} problems ready: ${r.mastered} mastered, ${r.climbing} leveling up, ${r.started} started`;

// Readiness needs the trainer: without it every count would be a false zero.
const topicsOf = (c: Ctx, p: Playlist) => (c.t ? topicReadiness(p, c.cat.catalog, c.skills, c.leetcode) : { ready: 0, total: 0 });
const NO_TRAINER = "Your progress didn't load, so readiness can't be shown. Reload the page to try again";
const topicBar = (t: { ready: number; total: number }) => bar([{ value: t.ready / Math.max(1, t.total) }], `${t.ready} of ${t.total} topics ready`);

/** This company's techniques in the order your plan picks them: what you need most, weighted by how much the set uses it. */
const focusOf = (c: Ctx, p: Playlist) => focusOrder(leans(p, c.cat.catalog, c.states, c.clean, c.skills), c.skills);

/** The problem your plan would pick next from this set: the top focus technique's first one that isn't ready. */
function nextEntry(c: Ctx, p: Playlist): string | null {
  return focusNext(p, c.cat.catalog, focusOf(c, p), (id) => entryState(c.states[id], c.clean.has(id)) === "ready");
}

/** One of the learner's companies: readiness, the next problem, and the interview countdown if it has one. */
function pinRow(c: Ctx, p: Playlist, date?: string): SafeHtml {
  const r = readiness(p, c.cat.catalog, c.states, c.clean, c.now);
  const tp = topicsOf(c, p);
  const next = nextEntry(c, p);
  const nm = next ? c.cat.byId.get(next) : undefined;
  const mod = nm ? c.cat.catalog.modules[nm.module] : undefined;
  const top = nm && mod ? focusOf(c, p).find((f) => f.module === mod.id && f.technique === mod.techniques[nm.technique]?.id) : undefined;
  const left = date ? daysUntil(date) : 0;
  const end = date ? tag("outline", left === 0 ? "Today" : left === 1 ? "Tomorrow" : `${shortDate(date)}, in ${plural(left, "day")}`, { dot: false }) : html`<span></span>`;
  return html`<li><a class="pin" href="${ROUTES.companies}/${companySlug(p.id)}">
        <div><div class="name">${companyLogo(companySlug(p.id), "", p.title)}<span>${p.title}</span></div><div class="grp">${p.group}, ${plural(p.entries.length, "problem")}</div></div>
        <div class="ready">${
          tp.total
            ? html`<b>${tp.ready}</b> of ${plural(tp.total, "topic")} ready${topicBar(tp)}<small>${r.ready} of ${r.tracked} problems ready</small>`
            : c.t
              ? html`<b>${r.ready}</b> of ${r.tracked} problems ready${readyBar(r, readyLabel(r))}`
              : html`<small>Progress didn't load</small>`
        }</div>
        <div class="next">${next ? html`Next for you<strong>${c.cat.byId.get(next)?.title ?? next}</strong>${top ? html`<small>${sentenceCase(top.title)}, ${FOCUS_TEXT[top.tag].toLowerCase()}</small>` : ""}` : "Every problem is ready"}</div>
        ${end}</a></li>`;
}

function renderPinned(c: Ctx): void {
  const fill = (section: string, list: string, rows: { p: Playlist; date?: string }[]) => {
    const sec = $(section);
    if (sec) sec.hidden = rows.length === 0;
    render($(list), html`${rows.slice(0, 5).map((x) => pinRow(c, x.p, x.date))}${rows.length > 5 ? html`<li class="pin-more">and ${rows.length - 5} more</li>` : ""}`);
  };
  const interviews = upcomingByCompany(readPrefs().plan.interviews, localDay()).flatMap(({ company, date }) => {
    const p = bySlug(c, company);
    return p ? [{ p, date }] : [];
  });
  // A dream company with an interview coming up shows once, under its interview.
  const dreams = pins().flatMap((s) => {
    const p = bySlug(c, s);
    return p && !interviews.some((iv) => iv.p === p) ? [{ p }] : [];
  });
  fill("[data-interviews]", "[data-interview-list]", interviews);
  fill("[data-pinned]", "[data-pin-list]", dreams);
}

function renderBars(c: Ctx): void {
  for (const a of $$<HTMLAnchorElement>("[data-co]")) {
    const p = bySlug(c, a.dataset["co"] ?? "");
    const el = $("[data-co-bar]", a);
    if (!p || !el) continue;
    const r = readiness(p, c.cat.catalog, c.states, c.clean, c.now);
    const started = r.tracked - r.unseen;
    el.setAttribute("role", "img");
    el.setAttribute("aria-label", `${started} of ${r.tracked} started`);
    el.removeAttribute("aria-hidden");
    el.innerHTML = started ? `<span class="c" style="width:${((started / Math.max(1, r.tracked)) * 100).toFixed(1)}%"></span>` : "";
  }
}

let group = "all";
let query = "";

function applyIndexFilter(): void {
  const groups = $(".groups");
  if (!groups) return;
  const q = query.trim().toLowerCase();
  groups.dataset["view"] = group === "all" ? "all" : "group";
  for (const b of $$("[role=tab][data-group]")) b.setAttribute("aria-selected", String(b.dataset["group"] === group));
  let any = false;
  for (const sec of $$("[data-grp]")) {
    let hits = 0;
    for (const li of $$<HTMLElement>("li[data-name]", sec)) {
      const name = li.dataset["name"] ?? "";
      const hit = !q || name.includes(q);
      li.hidden = !hit;
      if (hit) hits += 1;
      const el = $(".cname", li);
      if (el) {
        const title = el.textContent ?? "";
        const i = q ? title.toLowerCase().indexOf(q) : -1;
        render(el, i < 0 ? html`${title}` : html`${title.slice(0, i)}<mark class="hit">${title.slice(i, i + q.length)}</mark>${title.slice(i + q.length)}`);
      }
    }
    sec.classList.toggle("is-search", !!q);
    sec.hidden = (group !== "all" && sec.dataset["grp"] !== group) || hits === 0;
    if (!sec.hidden) any = true;
  }
  const empty = $("[data-search-empty]");
  if (empty) {
    empty.hidden = any;
    if (!any)
      render(
        empty,
        html`<h2>No set for “${query.trim()}”</h2><p>We don't have a practice set with that name yet. Try a similar company, or keep building the core topics in Learn</p><div class="actions"><button class="btn btn-secondary" type="button" data-clear-find>Clear search</button></div>`,
      );
  }
}

function setStatus(c: Ctx, id: string): [ReturnType<typeof statusTag>, State | undefined] {
  const st = c.states[id];
  return [statusTag(st, c.now), st];
}

function renderSet(c: Ctx, p: Playlist): void {
  const list = $("[data-set]");
  if (!list) return;
  const rows: string[] = [];
  let notReady = 0;
  let due = 0;
  // Reported problems first, most reported first; the sort is stable so the rest keep curated order.
  const count = (e: Playlist["entries"][number]) => (e.problem === null ? 0 : (c.reported.get(c.cat.catalog.problems[e.problem]?.id ?? "") ?? 0));
  [...p.entries].sort((a, b) => count(b) - count(a)).forEach((e, i) => {
    const meta = e.problem === null ? undefined : c.cat.catalog.problems[e.problem];
    if (meta) {
      const module = c.cat.catalog.modules[meta.module];
      const key = `${module?.id}/${module?.techniques[meta.technique]?.id}`;
      if (technique && key !== technique) return;
      const ready = entryState(c.states[meta.id], c.clean.has(meta.id)) === "ready";
      if (!ready) notReady += 1;
      if (isDue(c.states[meta.id], c.now)) due += 1;
      const keep = show === "all" || (show === "notready" && !ready) || (show === "due" && isDue(c.states[meta.id], c.now));
      if (!keep) return;
      const [status, st] = setStatus(c, meta.id);
      rows.push(setRow(c.cat.catalog, e, i + 1, st, status, count(e), companySlug(p.id)).value);
    } else if (show === "all" && !technique) rows.push(setRow(c.cat.catalog, e, i + 1).value);
  });
  list.innerHTML = rows.join("") || html`<li class="tech-empty" style="padding:var(--space-4);color:var(--ink-3);font-size:var(--text-sm)">${show === "due" ? "Nothing from this set is due" : "Every problem in this set is ready"}</li>`.value;
  // Filters show every match; only the full list folds.
  list.classList.toggle("show-all", technique !== null || show !== "all" || list.dataset["expanded"] === "1");
  const n = (k: string, v: number) => {
    const el = $(`[data-n="${k}"]`);
    if (el) el.textContent = String(v);
  };
  n("all", technique ? leans(p, c.cat.catalog, c.states, c.clean).find((x) => `${x.module}/${x.technique}` === technique)?.count ?? 0 : p.entries.length);
  n("notready", notReady);
  n("due", due);
  for (const b of $$("[data-set-seg] button")) b.setAttribute("aria-pressed", String(b.dataset["show"] === show));
  const more = $("[data-show-all]");
  if (more) more.hidden = technique !== null || show !== "all" || list.dataset["expanded"] === "1";
  const untracked = p.entries.filter((e) => e.problem === null).length;
  const foot = $("[data-set-foot]");
  if (foot) {
    foot.hidden = untracked === 0 || technique !== null || show !== "all";
    foot.textContent = `${plural(untracked, "problem")} ${untracked === 1 ? "opens" : "open"} on LeetCode and ${untracked === 1 ? "isn't" : "aren't"} tracked or counted in readiness`;
  }
}

function renderReadiness(c: Ctx, p: Playlist): void {
  const r = readiness(p, c.cat.catalog, c.states, c.clean, c.now);
  const date = readPrefs().plan.interviewDate;
  const left = date ? daysUntil(date) : null;
  const pace = perDay(r.tracked - r.ready, left);
  const all = r.ready === r.tracked && r.tracked > 0;
  const tp = topicsOf(c, p);
  // Topics lead, as on Today and Plan; problems are the detail under them.
  const problems = html`<div class="big"><b>${r.ready}</b><span class="text-secondary">of ${r.tracked} problems ready</span></div>`;
  if (!c.t) {
    render($("[data-readiness]"), html`<h2 id="rd">Readiness</h2><p class="sub">${NO_TRAINER}</p>`);
    return;
  }
  render(
    $("[data-readiness]"),
    html`<h2 id="rd">Readiness</h2>
      ${nextEntry(c, p) ? html`<a class="btn btn-primary" href="${companyProblemHref(nextEntry(c, p)!, companySlug(p.id))}">${r.unseen === r.tracked ? "Start practicing" : "Continue practicing"}</a>` : ""}
      ${tp.total ? html`<div class="big"><b>${tp.ready}</b><span class="text-secondary">of ${plural(tp.total, "topic")} ready</span></div>${topicBar(tp)}` : ""}
      <div class="${tp.total ? "probs" : ""}">${tp.total ? html`<p class="sub"><b>${r.ready}</b> of ${r.tracked} problems ready</p>` : problems}
      ${readyBar(r, readyLabel(r))}
      <div class="keys"><span><i style="background:var(--pass-solid)"></i>${r.mastered} mastered</span><span><i style="background:var(--ink)"></i>${r.climbing} leveling up</span><span><i style="background:var(--line-strong)"></i>${r.started} started</span><span>${r.unseen} not started</span></div></div>
      <p class="f">${
        all
          ? `Every problem in this set is ready. Keep it sharp with a ${p.title} mock`
          : `${tp.total ? `A topic is ready once you're solid on every technique ${p.title} uses in it. ` : ""}A problem is ready when it's mastered, or leveling up with a clean last pass${pace !== null && date && left !== null ? `. You have ${plural(left, "day")} until ${shortDate(date)}, and about ${plural(pace, `${p.title} problem`)} a day gets every problem in the set ready` : ""}`
      }</p>`,
  );
}

function renderLeans(c: Ctx, p: Playlist): void {
  const l = focusOf(c, p);
  const row = (x: (typeof l)[number]) => {
    const key = `${x.module}/${x.technique}`;
    const label = `${x.ready} of ${x.count} ready`;
    return html`<li><button type="button" class="technique-filter" data-technique="${key}" aria-label="${sentenceCase(x.title)}, ${FOCUS_TEXT[x.tag]}, ${plural(x.count, "problem")}, ${label}. Filter practice problems" aria-pressed="${technique === key}"><span>${sentenceCase(x.title)}<small class="focus-tag ft-${x.tag}">${FOCUS_TEXT[x.tag]} · ${plural(x.count, "problem")}</small></span><span class="st">${label}</span>${bar([{ value: x.ready / x.count, kind: "m" }], `${sentenceCase(x.title)}: ${label}`)}</button></li>`;
  };
  render(
    $("[data-leans]"),
    html`<h2 id="ln">Your focus for ${p.title}</h2>
      <p class="text-small text-muted">Your plan takes these in order, starting with what you need most and weighting each by how much ${p.title} uses it. Pick one to filter the problems</p>
      <ol>${l.slice(0, 5).map(row)}</ol>
      ${l.length > 5 ? html`<details><summary class="link">Show all ${l.length} techniques</summary><ol>${l.slice(5).map(row)}</ol></details>` : ""}`,
  );
}

/** "Today", "Tomorrow", else "Mon, Nov 23": a bare weekday can't tell this Wednesday from next. */
function sessionDay(ms: number): string {
  const day = localDay(new Date(ms));
  if (day === localDay()) return "Today";
  if (day === addDays(localDay(), 1)) return "Tomorrow";
  return new Date(ms).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });
}
const sessionTime = (ms: number) => clock(minuteOf(ms));

/** "In your plan": upcoming sessions with this set's problems and the forecast for its techniques. */
function renderInPlan(c: Ctx, p: Playlist): void {
  const el = $("[data-inplan]");
  if (!el) return;
  const pinned = pins().includes(companySlug(p.id));
  el.hidden = false;
  if (!pinned || !c.t) {
    render(el, html`<h2 id="ip">In your plan</h2><p class="text-small text-secondary" style="margin-top:var(--space-2)">Add ${p.title} to your goals and your plan schedules its problems into your sessions, with a forecast for the techniques it leans on</p>`);
    return;
  }
  let plan;
  try {
    plan = c.t.plan(c.events, planSettings());
  } catch {
    render(el, html`<h2 id="ip">In your plan</h2><p class="text-small text-secondary" style="margin-top:var(--space-2)">We couldn't build your plan just now. Open it to try again</p><div class="foot"><a class="btn btn-secondary btn-sm" href="${ROUTES.plan}">Open plan</a></div>`);
    return;
  }
  const ids = new Set(p.entries.map((e) => (e.problem === null ? "" : (c.cat.catalog.problems[e.problem]?.id ?? ""))));
  const sessions = plan.days
    .flatMap((d) => d.sessions)
    .map((s) => ({ s, picks: s.items.filter((it): it is typeof it & { problem: string } => !!it.problem && ids.has(it.problem)) }))
    .filter((x) => x.picks.length > 0)
    .slice(0, 4);
  const fc = plan.forecast.filter((f) => f.companies.includes(p.title)).slice(0, 4);
  // This page is the company's list, and the foot gives the date, so neither repeats per entry.
  const whys = dropShared(
    sessions.map(({ picks }) => picks[0]?.reason ?? ""),
    (s) => s.startsWith(`It's on the ${p.title} list`),
  );
  const by = plan.interview_date ? shortDate(plan.interview_date) : "the end of the plan";
  render(
    el,
    html`<h2 id="ip">In your plan</h2>
      ${
        sessions.length
          ? html`<ol class="ses">${sessions.map(
              ({ s, picks }, k) =>
                html`<li><span class="d">${sessionDay(s.start_ms)}<span class="tm">${sessionTime(s.start_ms)}</span></span><span>${picks.map((x, i) => html`${i ? ", " : ""}<a class="ti" href="${sessionHref(x.problem, localDay(new Date(s.start_ms)))}">${x.title}</a>`)}<span class="why">${whys[k] ?? ""}</span></span></li>`,
            )}</ol>`
          : html`<p class="text-small text-secondary" style="margin-top:var(--space-2)">Your next sessions don't have ${p.title} problems yet, because reviews and other techniques come first right now</p>`
      }
      ${
        fc.length
          ? html`<h3 class="fc-h">Problems started per technique</h3><p class="fc-k">The solid part is where you are now, and the lighter part is what the plan adds by ${by}</p><div class="fc">${fc.map((f) => {
              const goal = Math.max(1, f.goal);
              return html`<div class="fc-row"><span class="nm">${sentenceCase(f.title)}</span>
                ${paceStatus(f)}
                <div class="bar" role="img" aria-label="${sentenceCase(f.title)}: ${f.started_now} started now, ${f.projected} by ${by}, ${f.goal} planned">${raw(
                  `<span class="c" style="width:${Math.min(100, (f.started_now / goal) * 100).toFixed(1)}%"></span><span class="p" style="width:${Math.max(0, Math.min(100, ((f.projected - f.started_now) / goal) * 100)).toFixed(1)}%"></span>`,
                )}</div>
                <span class="detail">${f.started_now} started. ${f.projected >= f.goal ? `Plan goal of ${f.goal} reached` : `${f.projected} of ${f.goal} by ${by}`}</span></div>`;
            })}</div>`
          : ""
      }
      <div class="foot"><span class="text-muted">${plan.summary.headline.replace(/\.$/, "")}</span><a class="btn btn-secondary btn-sm" href="${ROUTES.plan}">Open plan</a></div>`,
  );
}

function renderPin(p: Playlist): void {
  const pinned = pins().includes(companySlug(p.id));
  const b = $("[data-pin]");
  if (b) {
    b.setAttribute("aria-pressed", String(pinned));
    b.className = `btn ${pinned ? "btn-secondary" : "btn-primary"}`;
    b.textContent = pinned ? "Remove from goals" : "Add to my goals";
  }
  const note = $("[data-pinned-note]");
  if (note) {
    // This company's own upcoming interview if it has one, else the date the plan paces to.
    const ivs = readPrefs().plan.interviews;
    const slug = p.id.replace(/^\d+_/, "");
    const date = ivs.filter((i) => i.company === slug && i.date >= localDay()).sort((a, b) => a.date.localeCompare(b.date))[0]?.date ?? pacingInterview(ivs)?.date ?? null;
    note.hidden = !pinned;
    note.textContent = `This is one of your dream companies, so your plan leans toward ${p.title}'s problems and techniques${date ? ` until ${shortDate(date)}` : ""}`;
  }
}

function togglePin(p: Playlist): void {
  const slug = companySlug(p.id);
  const before = pins();
  const pinned = before.includes(slug);
  updatePrefs({ plan: { companies: pinned ? before.filter((s) => s !== slug) : [...before, slug] } });
  rerender();
  toast(pinned ? `${p.title} removed from your dream companies` : `${p.title} added to your dream companies`, {
    action: {
      label: "Undo",
      run: () => {
        updatePrefs({ plan: { companies: before } });
        rerender();
      },
    },
  });
}

function rerender(): void {
  const c = ctx;
  const r = root();
  if (!c || !r) return;
  if (r.dataset["cos"] === "index") {
    renderPinned(c);
    renderBars(c);
    applyIndexFilter();
    return;
  }
  const p = c.cat.catalog.playlists.find((x) => x.id === r.dataset["playlist"]);
  if (!p) return;
  renderPin(p);
  renderSet(c, p);
  renderReadiness(c, p);
  renderLeans(c, p);
  renderInPlan(c, p);
}

/** Fills in report counts after first paint; any failure leaves the curated order. */
async function loadReported(): Promise<void> {
  const mine = ctx;
  const slug = root()?.dataset["slug"];
  if (!mine || !slug) return;
  try {
    const res = await fetch(`/api/reports/company?company=${encodeURIComponent(slug)}`);
    if (!res.ok) return;
    const body = (await res.json()) as { problems?: { problem: string; count: number }[] };
    if (ctx !== mine || !body.problems?.length) return;
    mine.reported = new Map(body.problems.map((r) => [r.problem, r.count]));
    rerender();
  } catch {
    // Offline or blocked: the curated order stays.
  }
}

async function load(): Promise<void> {
  if (!root()) return;
  // Signed out, the sets are read-only: no progress, even if this browser has some.
  const [cat, events] = await Promise.all([loadCatalog(), readEvents().catch(() => "")]);
  let t: TrainerApi | null = null;
  let states: Record<string, State> = {};
  let skills: Skill[] = [];
  let leetcode: Record<string, number> = {};
  const now = Date.now();
  try {
    t = await loadTrainer();
    if (events.trim()) {
      states = t.states(events);
      recordStats(t.stats(events, { now }));
      skills = t.skills(events, planSettings()).techniques;
      leetcode = Object.fromEntries((t.leetcode(events)?.modules ?? []).map((m) => [m.id, m.solved]));
    }
  } catch {
    // Without the trainer the pages still list every set; progress fills in on the next load.
  }
  const target = (id: string) => cat.byId.get(id)?.time_target_secs ?? 1500;
  ctx = { cat, t, events, states, clean: lastCleanSet(parseEvents(events), target), skills, leetcode, now, reported: new Map() };
  rerender();
  void loadReported();
}

document.addEventListener("astro:page-load", () => {
  ctx = null;
  show = "all";
  technique = null;
  // /companies#big-tech opens on that group's tab (the landing's "See all" links)
  const h = decodeURIComponent(location.hash.slice(1));
  group = h && document.querySelector(`[role=tab][data-group="${CSS.escape(h)}"]`) ? h : "all";
  query = "";
  void load();
});
// A sync from the account brings this device its history, so it reloads like a local solve.
for (const ev of ["myleet:progress", "myleet:synced"]) window.addEventListener(ev, () => void (root() && load()));

document.addEventListener("click", (e) => {
  const r = root();
  if (!r) return;
  const t = e.target as Element;
  const p = ctx?.cat.catalog.playlists.find((x) => x.id === r.dataset["playlist"]);
  const groupBtn = t.closest<HTMLElement>("[data-group]");
  if (groupBtn) {
    group = groupBtn.dataset["group"] ?? "all";
    applyIndexFilter();
    if (groupBtn.classList.contains("more")) $(".groups")?.scrollIntoView({ block: "start" });
  } else if (t.closest("[data-clear-find]")) {
    const f = $<HTMLInputElement>("[data-find]");
    if (f) f.value = "";
    query = "";
    applyIndexFilter();
  } else if (t.closest("[data-technique]") && ctx && p) {
    technique = t.closest<HTMLElement>("[data-technique]")?.dataset["technique"] || null;
    renderSet(ctx, p);
    for (const button of $$("[data-technique]")) button.setAttribute("aria-pressed", String((button.dataset["technique"] || null) === technique));
    const filter = $("[data-active-technique]");
    if (filter) {
      filter.hidden = !technique;
      const selected = leans(p, ctx.cat.catalog, ctx.states, ctx.clean).find((x) => `${x.module}/${x.technique}` === technique);
      const module = ctx.cat.catalog.modules.find((m) => m.id === selected?.module);
      render(filter, html`${leans(p, ctx.cat.catalog, ctx.states, ctx.clean).find((x) => `${x.module}/${x.technique}` === technique)?.title ?? ""}<button type="button" class="link" data-technique="">Clear filter</button>${module && !module.bank && selected ? html`<a class="link" href="${moduleHref(module)}?technique=${encodeURIComponent(selected.technique)}">Learn this technique</a>` : ""}`);
    }
    $("#ps")?.scrollIntoView({ block: "start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  } else if (t.closest("[data-pin]") && p) requireAccount("pin-company") && togglePin(p);
  else if (t.closest("[data-set-seg] button")) {
    show = (t.closest<HTMLElement>("[data-set-seg] button")?.dataset["show"] ?? "all") as typeof show;
    if (ctx && p) renderSet(ctx, p);
  } else if (t.closest("[data-show-all]")) {
    const list = $("[data-set]");
    if (list) {
      list.dataset["expanded"] = "1";
      list.classList.add("show-all");
      $$<HTMLAnchorElement>(`li:nth-child(${SET_FOLD + 1}) a`, list)[0]?.focus();
    }
    const more = $("[data-show-all]");
    if (more) more.hidden = true;
  }
});

document.addEventListener("input", (e) => {
  const f = (e.target as Element).closest<HTMLInputElement>("[data-find]");
  if (!f) return;
  query = f.value;
  applyIndexFilter();
});

function move(d: 1 | -1): void {
  const list = $$(".pin, .co, [data-set] .qrow").filter((el) => el.offsetParent !== null);
  if (!list.length) return;
  const cur = list.findIndex((el) => el.classList.contains("is-kbd"));
  const next = list[Math.max(0, Math.min(list.length - 1, cur < 0 ? 0 : cur + d))];
  for (const el of list) el.classList.remove("is-kbd");
  next?.classList.add("is-kbd");
  next?.focus({ preventScroll: true });
  next?.scrollIntoView({ block: "nearest" });
}

document.addEventListener("keydown", (e) => {
  const r = root();
  if (!r || e.metaKey || e.ctrlKey || e.altKey || e.defaultPrevented || document.querySelector("dialog[open]")) return;
  const a = document.activeElement as HTMLElement | null;
  if (a && (/^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) || a.isContentEditable)) {
    if (e.key === "Escape") a.blur();
    return;
  }
  const p = ctx?.cat.catalog.playlists.find((x) => x.id === r.dataset["playlist"]);
  const tabs = ["all", ...$$("[role=tab][data-group]").map((b) => b.dataset["group"] ?? "").filter((g) => g !== "all")];
  const keys: Record<string, () => void> = {
    j: () => move(1),
    k: () => move(-1),
    "/": () => $<HTMLInputElement>("[data-find]")?.focus(),
    p: () => p && requireAccount("pin-company") && togglePin(p),
    m: () => p && location.assign(`${ROUTES.mock}?company=${companySlug(p.id)}`),
  };
  const n = Number(e.key);
  if (r.dataset["cos"] === "index" && n >= 1 && n <= tabs.length) {
    e.preventDefault();
    group = tabs[n - 1] ?? "all";
    applyIndexFilter();
    return;
  }
  const fn = keys[e.key];
  if (!fn) return;
  e.preventDefault();
  fn();
});
