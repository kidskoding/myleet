// Onboarding (/onboarding?step=...): role, your goals (the shared goals editor, filled here the
// first time), LeetCode, hours and the plan.
// Each step is a URL so Back works. Answers save as you go (lib/prefs). The placement
// diagnostic lives at /diagnostic. With `&return=<path>` (Today's "Finish setting up") a step
// shows on its own, and Continue goes back there.
import { brandIcon } from "../lib/ui/brand";
import { navigate } from "astro:transitions/client";
import { companySlug, loadCatalog, type LoadedCatalog } from "../lib/catalog";
import { daysUntil, planWeeks, shortDate, TIME_OPTIONS } from "../lib/plan";
import { sentenceCase } from "../lib/display";
import { aimsOf } from "../lib/goals";
import { planSettings, readPrefs, updatePrefs, type Goal } from "../lib/prefs";
import { DEFAULT_WINDOWS } from "../lib/schedule";
import { mountAvailability, type AvailabilityEditor } from "../lib/ui/availability";
import { openCalendarSync } from "../lib/ui/calendar-sync";
import { readEvents } from "../lib/progress";
import { ROUTES } from "../lib/routes";
import { localDay } from "../lib/streak";
import { loadTrainer, type TrainerApi } from "../lib/trainer";
import { kbd, plural, tag } from "../lib/ui/bits";
import { html, raw, render, type SafeHtml } from "../lib/ui/html";
import { icon } from "../lib/ui/icons";
import { prepChecklist } from "../lib/ui/prep-checklist";
import { goalsOf, mountGoalsEditor, planPatch } from "../lib/ui/goals-editor";
import { safeNext } from "../lib/gate";
import { ROLES, roleOf } from "../lib/setup";
import { mountLeetcodePanel } from "../lib/ui/leetcode-connect";

const STEPS = ["goal", "goals", "leetcode", "when", "plan"] as const;
type Step = (typeof STEPS)[number];
/** Steps from before the goals editor, folded into it. */
const OLD_STEPS = ["aims", "companies", "date", "topics", "time"];
const steps = (): Step[] => [...STEPS];

let cat: LoadedCatalog | undefined;
let trainer: TrainerApi | undefined;

const root = () => document.querySelector<HTMLElement>("[data-onboarding]");

function stepOf(search: string): Step {
  const s = new URLSearchParams(search).get("step") ?? "";
  if (OLD_STEPS.includes(s)) return "goals";
  if (s === "role") return "goal";
  return (STEPS as readonly string[]).includes(s) ? (s as Step) : "goal";
}
const currentStep = (): Step => stepOf(location.search);

/** Back goes to the previous step, by history only when that entry is it, so a step opened directly never leaves the site. */
function stepBack(): void {
  const all = steps();
  const prev = all[all.indexOf(currentStep()) - 1];
  const nav = window.navigation;
  const before = nav?.canGoBack ? nav.entries()[(nav.currentEntry?.index ?? 0) - 1]?.url : null;
  const url = before ? new URL(before) : null;
  const sameStep = url?.pathname.replace(/\/$/, "") === ROUTES.onboarding && stepOf(url.search) === prev;
  if (prev ? sameStep : url) history.back();
  else if (prev) go(prev, true);
}

function go(step: Step, replace = false): void {
  const url = `${ROUTES.onboarding}?step=${step}`;
  if (replace) history.replaceState(history.state, "", url);
  else history.pushState(history.state, "", url);
  void paint();
}

/** Where a single step returns to, or null in the full flow. */
const returnTo = (): string | null => safeNext(new URLSearchParams(location.search).get("return"), "") || null;

function head(step: Step, opts: { skip?: boolean } = {}): SafeHtml {
  if (returnTo()) return html`<div class="steps"><button class="icon-btn back" type="button" data-return aria-label="Back">${icon("arrow-left")}</button><span class="count">Finish setting up</span></div>`;
  const all = steps();
  const i = all.indexOf(step);
  const back = i > 0 ? html`<button class="icon-btn back" type="button" data-back aria-label="Back">${icon("arrow-left")}</button>` : "";
  return html`<div class="steps">${back}<span class="count">Step ${i + 1} of ${all.length}</span>${
    opts.skip === false ? "" : html`<button class="btn btn-ghost btn-sm skip" type="button" data-skip>Skip setup</button>`
  }</div>
  <div class="track" style="--n:${all.length}" aria-hidden="true">${all.map((_, j) => html`<i class="${j <= i ? "on" : ""}"></i>`)}</div>`;
}

function radios(name: string, label: string, opts: { id: string; label: string; detail: string }[], value: string | null): SafeHtml {
  return html`<fieldset class="options" role="radiogroup" aria-labelledby="${label}">${opts.map(
    (o, i) =>
      html`<label class="opt"><input type="radio" name="${name}" value="${o.id}" ${o.id === value ? "checked" : ""} /><strong>${o.label}</strong><span>${o.detail}</span>${kbd(String(i + 1))}</label>`,
  )}</fieldset>`;
}

function goalStep(): SafeHtml {
  const g = roleOf(readPrefs().plan.goal);
  return html`${head("goal")}<section class="q" aria-labelledby="q1">
    <h1 id="q1">What kind of job are you looking for?</h1>
    <p class="sub">Pick the one that fits you best. You can change it any time in Settings</p>
    ${radios("goal", "q1", ROLES, g)}
    <div class="next"><button class="btn btn-primary btn-lg" type="button" data-continue ${g ? "" : "disabled"}>Continue</button><span class="hint">Press ${kbd("1")} to ${kbd("3")} to pick and ${kbd("enter")} to continue</span></div>
  </section>`;
}

function goalsStep(error?: string): SafeHtml {
  const any = aimsOf(readPrefs().plan).length > 0;
  return html`${head("goals")}<section class="q ob-goals" aria-labelledby="q2">
    <h1 id="q2">What are you working toward?</h1>
    <p class="sub">Turn on as many as fit you. We'll blend them into one plan, and you can change them any time</p>
    <div class="panel ob-goals-panel" data-goals-host></div>
    <p class="err field" id="ge-err" role="alert" ${error ? "" : "hidden"} style="margin-top:var(--space-3)">${error ?? ""}</p>
    <div class="next"><button class="btn btn-primary btn-lg" type="button" data-continue ${any ? "" : "disabled"}>Continue</button><span class="hint" data-goals-hint>${any ? html`Keys ${kbd("1")} to ${kbd("4")} turn goals on or off` : "Turn on at least one goal to continue"}</span></div>
  </section>`;
}

function leetcodeStep(): SafeHtml {
  return html`${head("leetcode")}<section class="q" aria-labelledby="q3b">
    <h1 id="q3b">Connect your <span class="co-inline">${raw(brandIcon("leetcode", 30))}LeetCode</span></h1>
    <p class="sub">This step is optional. If you already practice on LeetCode, we'll start your plan with the topics you've done least there and bring your recent solves back as quick reviews</p>
    <div class="ob-lc" data-lc-host></div>
    <div class="next"><button class="btn btn-primary btn-lg" type="button" data-continue>Continue</button></div>
  </section>`;
}

let planEvents = "";
let whenEditor: AvailabilityEditor | null = null;

/** First run starts from two common patterns, already pressed; painting adjusts them. */
function seedWindows(): void {
  if (!readPrefs().plan.availability.length) updatePrefs({ plan: { availability: DEFAULT_WINDOWS } });
}

function whenStep(): SafeHtml {
  seedWindows();
  return html`${head("when")}<section class="q ob-when" aria-labelledby="q5w">
    <h1 id="q5w">When can you practice?</h1>
    <p class="sub">Pick a pattern below, or drag across the grid to mark the hours you're usually free. We'll only schedule practice inside those hours, and you can change them any time</p>
    <div data-when-editor></div>
    <div class="next"><button class="btn btn-primary btn-lg" type="button" data-continue>Build my plan ${kbd("enter")}</button><span class="hint">Need a day off? You can add days off in Settings</span></div>
  </section>`;
}

function planStep(): SafeHtml {
  const c = cat?.catalog;
  const t = trainer;
  if (!c || !t) return html`${head("plan", { skip: false })}<div class="q"><div class="skel" style="height:44px;width:60%"></div><div class="weeks">${[1, 2, 3].map(() => html`<div class="skel" style="height:52px;margin-top:8px"></div>`)}</div></div>`;
  const p = readPrefs().plan;
  const plan = t.plan(planEvents, planSettings());
  const named = (slugs: string[]) => slugs.map((slug) => ({ slug, name: c.playlists.find((pl) => companySlug(pl.id) === slug)?.title ?? slug }));
  const weeks = planWeeks(plan);
  const title = p.interviewDate && daysUntil(p.interviewDate) > 0 ? `Your plan to ${shortDate(p.interviewDate)}` : "Your next 4 weeks";
  const later = plan.summary.behind.slice(0, 6);
  const gloss = new Map(c.modules.flatMap((m) => m.techniques.flatMap((x) => (x.gloss ? [[x.title, x.gloss] as const] : []))));
  // This is where most people first meet these names, so every one shown gets a visible line.
  const glossed = [...new Set(weeks.flatMap((w) => (w.reviewsOnly ? [] : w.techniques.slice(0, 5))).filter((x) => gloss.has(x)))];
  return html`${head("plan", { skip: false })}<section class="q" aria-labelledby="q5">
    <h1 id="q5">${title}</h1>
    ${plan.prep?.topics.length
      ? html`<p class="sub">${plan.summary.headline} Until your interview, each day goes to the ${plan.prep.company} topic you're least ready for, so every topic gets practice before any of them gets a second pass</p>${prepChecklist(plan.prep, named(p.interviews.filter((i) => i.date === plan.prep?.date && i.company).map((i) => i.company as string)))}`
      : html`<p class="sub">${plan.summary.headline} We'll bring in techniques in order of how often interviewers ask them${p.companies.length ? ", weighted toward what your companies lean on" : ""}${p.focusTopics.length ? `${p.companies.length ? " and" : ","} with extra time on your focus topics` : ""}, and fit them around your daily time</p>${plan.dream?.topics.length ? prepChecklist(plan.dream, named([...new Set([...p.interviews.flatMap((i) => (i.company ? [i.company] : [])), ...p.companies])]), true) : ""}`}
    <ol class="weeks" aria-label="Week by week">${weeks.map(
      (w) =>
        html`<li class="week"><div class="when">${w.label}<small>${shortDate(w.from)}${w.from !== w.to ? ` to ${shortDate(w.to)}` : ""}</small></div><div class="tech">${
          w.reviewsOnly
            ? html`${tag("due", "Reviews only")}${w.mocks ? tag("outline", plural(w.mocks, "mock interview"), { dot: false }) : ""}`
            : html`${w.techniques.slice(0, 5).map((x) => tag("new", sentenceCase(x), { title: gloss.get(x) }))}${w.techniques.length > 5 ? html`<span class="text-muted text-small">and ${w.techniques.length - 5} more</span>` : ""}${w.techniques.length === 0 ? html`<span class="text-muted text-small">Reviews and the techniques above</span>` : ""}`
        }</div><span class="n">${plural(w.problems, "problem")}</span></li>`,
    )}</ol>
    ${glossed.length ? html`<div class="glossary"><h2>What these mean</h2><ul>${glossed.map((x) => html`<li><strong>${sentenceCase(x)}</strong> means ${gloss.get(x)}</li>`)}</ul></div>` : ""}
    ${later.length ? html`<p class="later-list">At this pace, these won't reach the plan's goal in time: ${later.join(", ")}${plan.summary.behind.length > later.length ? ", and a few more" : ""}. A little more daily time, or an earlier start on them, closes the gap</p>` : ""}
    ${plan.prep?.topics.length ? "" : html`<div class="how">
      <p><strong>On track</strong> means a technique should reach the plan's goal by your date at this pace</p>
      <p><strong>Behind</strong> means we'll move that technique to the front of Today, without going past your daily time. We never skip a review to catch up</p>
    </div>`}
    <div class="next"><button class="btn btn-primary btn-lg" type="button" data-finish-plan>${placeNext() ? "Find your level" : "Go to Today"}</button><button class="btn btn-secondary" type="button" data-add-cal>${icon("calendar-plus")}Add to calendar</button><button class="btn btn-ghost" type="button" data-change>Change answers</button></div>
  </section>`;
}

async function paint(): Promise<void> {
  const el = root();
  if (!el) return;
  const step = currentStep();
  el.classList.toggle("wide", step === "plan" || step === "when");
  const body = step === "goal" ? goalStep() : step === "goals" ? goalsStep() : step === "leetcode" ? leetcodeStep() : step === "when" ? whenStep() : planStep();
  whenEditor?.destroy();
  whenEditor = null;
  render(el, body);
  mountGoals();
  const lc = el.querySelector<HTMLElement>("[data-lc-host]");
  // Skipping here hides the optional LeetCode row on Today's "Finish setting up".
  if (lc)
    mountLeetcodePanel(lc, {
      onSkip: () => {
        if (!readPrefs().setupHidden.includes("leetcode")) updatePrefs({ setupHidden: [...readPrefs().setupHidden, "leetcode"] });
        if (!finishStep()) go("when");
      },
    });
  const host = el.querySelector<HTMLElement>("[data-when-editor]");
  if (host) whenEditor = mountAvailability(host, { sections: ["presets", "paint", "session"], headings: false, id: "ob-av" });
  document.title = "Set up your plan · myleet";
  const focus = el.querySelector<HTMLElement>(".options input:checked, [data-ge-aim]") ?? el.querySelector<HTMLElement>("h1");
  if (focus?.tagName === "H1") focus.setAttribute("tabindex", "-1");
  focus?.focus({ preventScroll: true });
}

/** The goals step: the same editor as Settings and Plan, saving as you go. */
function mountGoals(): void {
  const host = root()?.querySelector<HTMLElement>("[data-goals-host]");
  if (!host || !cat) return;
  // The editor starts from an hour a day, the planner's default.
  if (readPrefs().plan.dailyMinutes === null) updatePrefs({ plan: { dailyMinutes: 60 } });
  mountGoalsEditor(host, {
    id: "ob-goals",
    catalog: cat.catalog,
    get: () => goalsOf(readPrefs().plan),
    set: (g) => {
      updatePrefs({ plan: planPatch(g) });
      const any = aimsOf(readPrefs().plan).length > 0;
      const btn = root()?.querySelector<HTMLButtonElement>("[data-continue]");
      if (btn) btn.disabled = !any;
      const hint = root()?.querySelector<HTMLElement>("[data-goals-hint]");
      if (hint) render(hint, any ? html`Keys ${kbd("1")} to ${kbd("4")} turn goals on or off` : html`Turn on at least one goal to continue`);
    },
    availability: () => go("when"),
  });
}

function advance(): void {
  const step = currentStep();
  if (step === "goals" && readPrefs().plan.interviews.some((i) => i.date <= localDay())) {
    render(root(), goalsStep("Give each interview a date after today"));
    mountGoals();
    root()?.querySelector<HTMLElement>("[data-iv-date]")?.focus();
    return;
  }
  if (finishStep()) return;
  const all = steps();
  const next = all[all.indexOf(step) + 1];
  if (next) go(next);
}

/** A single step (from "Finish setting up") goes back where it came from; true when it did. */
function finishStep(): boolean {
  const back = returnTo();
  if (back) void navigate(back);
  return back !== null;
}

/** Setup ends in the diagnostic until it's done, so Today opens on a placed plan. */
const placeNext = (): boolean => trainer?.placement(planEvents).needs ?? false;

/** New problems a day for the daily time picked: the nearest of the usual budgets. */
const newPerDayFor = (m: number) => TIME_OPTIONS.reduce((a, b) => (Math.abs(b.minutes - m) < Math.abs(a.minutes - m) ? b : a)).newPerDay;

function onClick(e: MouseEvent): void {
  if (!root()) return;
  const t = e.target as Element;
  if (t.closest("[data-continue]")) advance();
  if (t.closest("[data-add-cal]") && trainer) {
    const tr = trainer;
    void openCalendarSync(() => {
      const plan = tr.plan(planEvents, planSettings());
      const next = plan.days.find((d) => d.sessions.length);
      return next ? tr.planIcs({ ...plan, days: [{ ...next, sessions: next.sessions.slice(0, 1) }] }, { site: location.origin, alarm_minutes: readPrefs().plan.reminderMinutes }) : null;
    });
  } else if (t.closest("[data-back]")) stepBack();
  else if (t.closest("[data-return]")) finishStep();
  else if (t.closest("[data-skip]")) {
    updatePrefs({ plan: { onboarded: true } });
    void navigate(ROUTES.today);
  } else if (t.closest("[data-change]")) go("goal");
  else if (t.closest("[data-finish-plan]")) {
    const minutes = readPrefs().plan.dailyMinutes ?? 60;
    updatePrefs({ newPerDay: newPerDayFor(minutes), plan: { dailyMinutes: minutes, startedAt: localDay(), onboarded: true } });
    void navigate(placeNext() ? ROUTES.diagnostic : ROUTES.today);
  }
}

function onChange(e: Event): void {
  const input = e.target as HTMLInputElement;
  if (input.name !== "goal") return;
  updatePrefs({ plan: { goal: input.value as Goal } });
  const btn = root()?.querySelector<HTMLButtonElement>("[data-continue]");
  if (btn) btn.disabled = false;
}

function onKey(e: KeyboardEvent): void {
  if (!root() || e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || document.querySelector("dialog[open]")) return;
  const a = document.activeElement as HTMLElement | null;
  const step = currentStep();
  const typing = a && (/^(TEXTAREA|SELECT)$/.test(a.tagName) || (a.tagName === "INPUT" && !["radio", "checkbox"].includes((a as HTMLInputElement).type)));
  if (typing && e.key !== "Enter") return;
  const radiosEl = [...(root()?.querySelectorAll<HTMLInputElement>('input[type="radio"], input[type="checkbox"]') ?? [])];
  const n = Number(e.key);
  if (radiosEl.length && n >= 1 && n <= radiosEl.length) {
    e.preventDefault();
    const r = radiosEl[n - 1];
    if (r) {
      r.checked = r.type === "checkbox" ? !r.checked : true;
      r.focus();
      r.dispatchEvent(new Event("change", { bubbles: true }));
    }
  } else if (e.key === "Enter") {
    if (a?.tagName === "BUTTON" || a?.tagName === "A") return;
    e.preventDefault();
    if (step === "plan") root()?.querySelector<HTMLButtonElement>("[data-finish-plan]")?.click();
    else {
      const b = root()?.querySelector<HTMLButtonElement>("[data-continue]");
      if (b && !b.disabled) advance();
    }
  } else if (e.key === "Escape" && returnTo()) finishStep();
  else if (e.key === "Escape") stepBack();
}

async function init(): Promise<void> {
  if (!root()) return;
  // Old links to the warm-up step land on the diagnostic, which replaced it.
  if (new URLSearchParams(location.search).get("step") === "warm-up") return location.replace(ROUTES.diagnostic);
  void paint();
  const [c, t] = await Promise.all([loadCatalog(), loadTrainer()]).catch(() => [undefined, undefined] as const);
  cat = c;
  trainer = t;
  planEvents = await readEvents();
  if (!cat) {
    render(
      root(),
      html`<div class="panel state-note" role="alert"><h2>We couldn't load the problem list</h2><p>Setup needs to download it once. Your answers so far are saved on this device, so check your connection and try again</p><div class="actions"><button class="btn btn-primary" type="button" onclick="location.reload()">Try again</button></div></div>`,
    );
    return;
  }
  void paint();
}

document.addEventListener("click", onClick);
document.addEventListener("change", onChange);
document.addEventListener("keydown", onKey);
addEventListener("popstate", () => root() && void paint());
document.addEventListener("astro:page-load", () => void init());
// On a fresh load the account's settings land after the step painted and replace its first-run
// default, so it goes back and saves to the account: leaving setup early still keeps it.
addEventListener("myleet:account-prefs", () => {
  if (!root()) return;
  const step = currentStep();
  if (step === "when") {
    seedWindows();
    whenEditor?.refresh();
  } else if (step === "goals" && readPrefs().plan.dailyMinutes === null) void paint();
});
