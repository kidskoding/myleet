// Today (/app): built live from the wasm trainer and local progress.
import { editGoalsLabel, editGoalsLink } from "../lib/ui/goals-editor";
import { navigate } from "astro:transitions/client";
import { cachedMe } from "../lib/account";
import { awaitingFirstPull } from "../lib/sync";
import { signedIn } from "../lib/account";
import { signupHref } from "../lib/access";
import { moduleOneStart, topicOf } from "../lib/diagnostic";
import { sentenceCase } from "../lib/display";
import { companyLogo } from "../lib/company-logos";
import { guestMode, resultsLine, todayInvite, todayResults, WELCOME_KEY, type GuestFirst } from "../lib/ui/guest-gate";
import { viewEvents } from "../lib/sample";
import { attempts as toAttempts, checkpointResults, doneToday, parseEvents, runProgress, type DoneItem, type Ev } from "../lib/attempts";
import { loadCatalog, type LoadedCatalog } from "../lib/catalog";
import { MOCK_LEAD_MIN, mockState } from "../lib/mock-today";
import { mockHref, readHistory, syncHistory, type MockResult } from "../lib/mock";
import { dayStart, eventsBefore, gains, lastSessionDay, sinceLine, snapshot } from "../lib/since";
import { addMove, andList, clock, fmtM, midSentence, minuteOf, moveFor } from "../lib/schedule";
import { daysUntil, shortDate } from "../lib/plan";
import { dropPastInterviews, nextInterview, planSettings, readPrefs, updatePrefs } from "../lib/prefs";
import { appendEvent, readEvents } from "../lib/progress";
import { drillKey, drillLine, drillNextHref, drillNoteHref, isRunning, justStuck, startDrill, stopDrill, streakText } from "../lib/pattern-drill";
import { enablePush, pushSupported } from "../lib/push";
import { readRemindPlan, reminderSupport, requestReminderPermission, saveRemindPlan } from "../lib/reminders";
import { readState } from "../lib/annotations";
import { noteHref, planDayHref, problemHref, ROUTES, skillHref } from "../lib/routes";
import { actionHref, inPlanOn } from "../lib/skills-view";
import { addDays, localDay, readStreak, recordStats, streakNow } from "../lib/streak";
import { forecastLead, planStatus, spreadDays, weekFocus } from "../lib/plan-copy";
import { backlogLine, reviewCount, milestone, milestoneLine, momentum, onThisDay, personalCards, reviewWhy, todaySummary, wrapUp, type Card } from "../lib/coach";
import {
  BUDGETS,
  EXTRA_NEW_FOR_LONG_DAY,
  fitBudget,
  greeting,
  plannedNotes,
  plannedToday,
  readBudget,
  readSkipped,
  reasonTag,
  sessionExtras,
  weekStrip,
  writeBudget,
  writeSkipped,
  type Budget,
  UNSEEN,
} from "../lib/today";
import { setupCard } from "../lib/setup";
import { loadTrainer, type TrainerApi } from "../lib/trainer";
import type { HabitStat, LeetcodeImport, PatternDrill, Plan, PlanItem, PlanNote, PlanSession, PrepCover, PrepTopic, ProblemMeta, Skill, State, TodayEntry } from "../lib/types";
import { arrive, diff, keepArriving, formatDuration, formatMinutes, kbd, modChip, plural, queueRow, tag } from "../lib/ui/bits";
import { bold, companyMarks, emphasize, markCompanies, type Marks } from "../lib/ui/emphasis";
import { goalLine, goalReadiness, goalTitle, topicName, type GoalReady } from "../lib/goals";
import { lastCleanSet, topicReadiness } from "../lib/companies";
import { html, render, type SafeHtml } from "../lib/ui/html";
import { icon } from "../lib/ui/icons";
import { displayRung, ladder, RUNG_DAYS } from "../lib/ui/ladder";
import { bannerDismissed, errorPanel, hideBanner, showBanner, toast } from "../lib/ui/overlay";
import { dismissNote, noteDismissed, replanNote, restoreNote, trend, whyChips } from "../lib/ui/personal";

const CHECKIN_KEY = "myleet:checkin";
/** Above this many due reviews, Today shows only the most overdue ones. */
const BACKLOG_AT = 40;
const BACKLOG_SHOW = 12;


interface Ctx {
  t: TrainerApi;
  cat: LoadedCatalog;
  events: string;
  now: Date;
  /** A guest with no practice yet: events are a labelled example. */
  sample?: boolean;
  /** Computed per paint; null if the planner failed (Today still works without it). */
  plan?: Plan | null;
  skills?: Skill[] | null;
  /** The LeetCode import, when connected. */
  leetcode?: LeetcodeImport | null;
}

/** The pattern drill running, or the one that finished in the last day; null for a guest's example. */
function currentDrill(c: Ctx): PatternDrill | null {
  if (c.sample) return null;
  try {
    const d = c.t.patternDrill(c.events, { now: c.now.getTime() });
    return isRunning(d) || justStuck(d, c.now.getTime()) ? d : null;
  } catch {
    return null;
  }
}

/** Today's plan item for a problem: its reason, tag and why chips. */
function planItem(c: Ctx, problem: string): PlanItem | undefined {
  return c.plan?.days[0]?.sessions.flatMap((s) => s.items).find((i) => i.problem === problem);
}

/** A queue entry in the plan's item shape, for when the plan has nothing left today. */
function queueItem(c: Ctx, e: TodayEntry): Pick<PlanItem, "kind" | "tag" | "technique" | "chips"> | undefined {
  const p = meta(c.cat, e.problem);
  if (!p) return undefined;
  return { kind: e.kind === "review" ? "review" : "new", tag: e.kind === "review" ? "review" : "new", technique: c.cat.catalog.modules[p.module]?.techniques[p.technique]?.title ?? null, chips: [] };
}

const $ = <T extends HTMLElement = HTMLElement>(sel: string) => document.querySelector<T>(sel);

function meta(cat: LoadedCatalog, id: string): ProblemMeta | undefined {
  return cat.byId.get(id);
}

function where(cat: LoadedCatalog, p: ProblemMeta): string {
  const m = cat.catalog.modules[p.module];
  const tech = m?.techniques[p.technique];
  return [m ? sentenceCase(m.title) : "", tech ? midSentence(tech.title) : ""].filter(Boolean).join(", ");
}

const sentence = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

const targetMins = (p: ProblemMeta | undefined) => Math.round((p?.time_target_secs ?? 1500) / 60);

function ago(ms: number, now: Date): string {
  const days = Math.round((new Date(localDay(now)).getTime() - new Date(localDay(new Date(ms))).getTime()) / 86_400_000);
  return days <= 0 ? "today" : days === 1 ? "yesterday" : `${days} days ago`;
}

interface ActiveCheckin {
  through: number;
  ids: string[];
  since: number;
}

function readCheckin(): ActiveCheckin | null {
  try {
    return JSON.parse(localStorage.getItem(CHECKIN_KEY) ?? "null") as ActiveCheckin | null;
  } catch {
    return null;
  }
}
function writeCheckin(v: ActiveCheckin | null): void {
  try {
    if (v) localStorage.setItem(CHECKIN_KEY, JSON.stringify(v));
    else localStorage.removeItem(CHECKIN_KEY);
  } catch {
    // Check-in lasts this visit only.
  }
}

function checkinPanel(c: Ctx): SafeHtml {
  const active = readCheckin();
  if (active) {
    const progress = runProgress(parseEvents(c.events), active.ids, "checkpoint", active.since);
    const finished = progress.filter((p) => p.finished).length;
    return html`<section class="panel checkin" aria-labelledby="ci-h">
      <div class="section-head"><h2 id="ci-h">Check-in</h2><span class="meta">${finished} of ${active.ids.length} done</span></div>
      <p>These cover modules 1 to ${active.through}. Solve them cold, the way you would in a real interview. Anything you don't finish counts as skipped</p>
      <ol class="queue">${progress.map((p) => {
        const m = meta(c.cat, p.problem);
        const f = p.finished;
        const t = f ? (f.passed && !f.hints && !f.peeks ? tag("pass", "Clean pass") : f.passed ? tag("progress", "With help") : tag("fail", "Missed")) : p.started ? tag("progress", "Started") : undefined;
        return queueRow({ href: problemHref(p.problem, "checkpoint"), title: m?.title ?? p.problem, ...(t ? { tag: t } : {}), sub: m ? where(c.cat, m) : "", mins: `${targetMins(m)}m` });
      })}</ol>
      <div class="actions"><button class="btn btn-primary btn-sm" type="button" data-checkin-finish ${finished ? "" : "disabled"}>Finish check-in</button><button class="btn btn-ghost btn-sm" type="button" data-checkin-cancel>Cancel</button></div>
    </section>`;
  }
  return html``;
}

/** The check-in offer, as a row in Extra practice; null while one runs or none is due. */
function checkinOffer(c: Ctx): SafeHtml | null {
  if (readCheckin()) return null;
  const cp = c.t.checkpoint(c.events);
  if (cp.suggest_through <= 0) return null;
  return html`<li class="checkin"><span class="t">Check-in on modules 1 to ${cp.suggest_through}</span>
    <p>Let's see how everything you've covered holds up when it's all mixed together. The set takes about 45 minutes, and the results show what needs more practice without changing your review schedule</p>
    <div class="actions"><button class="btn btn-secondary btn-sm" type="button" data-checkin-start="${cp.suggest_through}">Start the check-in</button><button class="btn btn-ghost btn-sm" type="button" data-checkin-snooze="${cp.suggest_through}">Not now</button></div></li>`;
}

function companyName(cat: LoadedCatalog, slug: string | undefined): string | null {
  if (!slug) return null;
  return cat.catalog.playlists.find((p) => p.id.replace(/^\d+_/, "") === slug)?.title ?? null;
}

function planInfo(c: Ctx): { panel: SafeHtml } {
  const p = readPrefs().plan;
  const who = companyName(c.cat, companySlugNow());
  const title = who ? `${who} interview` : "Your interview";
  const today = localDay(c.now);
  if (!p.interviewDate) {
    const cos = companyNames(c);
    const topics = topicNames(c);
    const rows = cos.length || topics.length ? goalRows(c) : [];
    return {
      panel: html`<section class="panel" aria-labelledby="cd"><div class="section-head"><h2 id="cd">${markCompanies(goalTitle(cos, topics), marks(c))}</h2><a class="link text-small" href="${ROUTES.plan}">Open plan</a></div>
        <p class="plan-note">${emphasize(goalLine(cos, topics), [...cos, ...topics], marks(c))}</p>
        ${rows.length ? html`<ul class="goal-ready" aria-label="Readiness for your goals">${rows.map((r) => {
          // A company counts topics, as Plan and Companies do; a focus topic counts its problems.
          const set = r.kind === "company" ? c.cat.catalog.playlists.find((p) => p.id.replace(/^\d+_/, "") === r.id) : undefined;
          const tp = set && c.skills ? topicReadiness(set, c.cat.catalog, c.skills, Object.fromEntries((c.leetcode?.modules ?? []).map((m) => [m.id, m.solved]))) : null;
          const [ready, of, unit] = tp?.total ? [tp.ready, tp.total, "topics"] : [r.ready, r.tracked, "problems"];
          const pct = Math.round((ready / Math.max(1, of)) * 100);
          return html`<li><span class="gr-name">${r.kind === "company" ? companyLogo(r.id, "ready-logo") : ""}${r.name}</span><span class="gr-n"><b>${ready}</b> of ${of} ${unit} ready</span><span class="ready-bar" role="meter" aria-label="${r.name}: ${ready} of ${of} ${unit} ready" aria-valuemin="0" aria-valuemax="${of}" aria-valuenow="${ready}"><span style="width:${pct}%"></span></span></li>`;
        })}</ul>` : ""}
        <div class="goal-actions">${editGoalsLink()}</div></section>`,
    };
  }
  const left = daysUntil(p.interviewDate, today);
  if (left < 0) {
    return {
      panel: html`<section class="panel" aria-labelledby="cd"><h2 id="cd">${markCompanies(title, marks(c))}</h2>
        <p class="plan-note">${markCompanies(`Your ${who ? `${who} ` : ""}interview was on ${shortDate(p.interviewDate)}, and we hope it went well! You can keep practicing, or set a date for your next interview`, marks(c))}</p>
        <div class="goal-actions"><a class="btn btn-secondary btn-sm" href="${ROUTES.goals}">${editGoalsLabel()}</a><button class="btn btn-ghost btn-sm" type="button" data-remove-date>Keep practicing without a date</button></div></section>`,
    };
  }
  if (left === 0) {
    // The day itself: no countdown or forecast, which by now pace toward the next interview.
    const after = p.interviews.filter((i) => i.date > today).sort((a, b) => a.date.localeCompare(b.date))[0];
    const then = after ? ` After it, your plan builds toward ${companyName(c.cat, after.company ?? undefined) ?? "your next interview"} on ${shortDate(after.date)}` : "";
    return {
      panel: html`<section class="panel" aria-labelledby="cd"><div class="section-head"><h2 id="cd">${markCompanies(title, marks(c))}</h2><a class="link text-small" href="${ROUTES.plan}">Open plan</a></div>
        <p class="plan-note">${markCompanies(`Good luck today!${then}`, marks(c))}</p>
        <div class="goal-actions">${editGoalsLink()}</div></section>`,
    };
  }
  // The countdown and pace are said once, here.
  const measured = !!c.plan?.readiness?.some((r) => r.date === p.interviewDate && r.topics.length) || !!c.plan?.forecast.length;
  return {
    panel: html`<section class="panel" aria-labelledby="cd">
      <div class="section-head"><h2 id="cd">${markCompanies(title, marks(c))}</h2><a class="link text-small" href="${ROUTES.plan}">Open plan</a></div>
      <p class="countdown"><span class="count-num">${left}</span><span class="text-secondary">${left === 1 ? "day" : "days"} left, ${shortDate(p.interviewDate)}</span></p>
      ${readiness(c, p.interviewDate)}
      ${measured ? "" : html`<p class="fineprint">${c.plan?.summary.headline.replace(/\.$/, "") ?? ""}</p>`}
      <div class="goal-actions">${editGoalsLink()}</div>
    </section>`,
  };
}

/** A topic counts once it's ready now or the plan gets it ready before the interview. */
const onPace = (t: PrepTopic) => t.status === "ready" || !!t.ready_by;

const upFirst = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/**
 * Whether the plan gets an interview's checklist ready by its date, as pace sentences:
 * how many topics will be ready, which need more time, what today does about it, and when prep starts.
 * This is the one place Today says the pace, so the greeting and weak-spot cards don't repeat it.
 */
function paceLine(c: Ctx, pc: PrepCover): string {
  const n = pc.topics.length;
  const when = shortDate(pc.date);
  const ready = pc.topics.filter(onPace).length;
  const now = pc.topics.filter((t) => t.status === "ready").length;
  const behind = pc.topics.filter((t) => !onPace(t));
  const short = behind.map((t) => midSentence(t.title));
  const named = short.length > 3 ? [...short.slice(0, 2), plural(short.length - 2, "other")] : short;
  const sentences =
    now === n
      ? [`All ${n} of ${pc.company}'s topics are ready`]
      : ready === n
        ? [`At your pace, all ${n} of ${pc.company}'s topics will be ready by ${when}`]
        : [
            ready === 0 ? `At your pace, none of ${pc.company}'s ${n} topics will be ready by ${when}` : `At your pace, ${ready} of ${pc.company}'s ${n} topics will be ready by ${when}`,
            ready === 0 ? "They all need more time than the plan has left" : `${upFirst(andList(named))} ${short.length === 1 ? "needs" : "need"} more work`,
          ];
  const today = c.plan?.prep?.company === pc.company ? c.plan.prep.today : null;
  // On a reviews-only day the topic's work is its note, so the line says that and not "new work".
  const newToday = plannedToday(c.plan, localDay(c.now))?.some((i) => i.kind === "new") ?? false;
  if (today && behind.some((t) => t.title === today)) sentences.push(newToday ? `Today's new work goes to ${midSentence(today)}` : `Today you'll read a note on ${midSentence(today)}`);
  if (pc.starts && pc.starts > localDay(c.now)) sentences.push(`New work turns to these topics on ${shortDate(pc.starts)}${pc.early ? ". That's earlier than usual, because three weeks at your pace wouldn't get them all ready" : ""}`);
  else if (pc.early && now < n) sentences.push("The plan started on them early because three weeks at your pace wouldn't get them all ready");
  return sentences.join(". ");
}

/** An interview's checklist on Today: topics ready now, as Plan and Companies count them, and the pace sentences for the date. */
function companyReadiness(c: Ctx, pc: PrepCover): SafeHtml {
  const n = pc.topics.length;
  const ready = pc.topics.filter((t) => t.status === "ready").length;
  return html`<div class="ready"><div class="ready-head"><h3>Ready for ${markCompanies(pc.company, marks(c))}</h3><span class="ready-pct">${ready} of ${n}</span></div>
    <p class="ready-line">${paceLine(c, pc)}</p>
    <div class="ready-bar" role="meter" aria-label="${pc.company} topics ready now" aria-valuemin="0" aria-valuemax="${n}" aria-valuenow="${ready}"><span style="width:${((ready / n) * 100).toFixed(0)}%"></span></div></div>`;
}

/** Interviews after the nearest one, each with how many of its topics the plan gets ready by its date. */
function laterInterviews(c: Ctx, date: string): SafeHtml {
  const later = (c.plan?.readiness ?? []).filter((r) => r.date > date && r.topics.length);
  if (!later.length) return html``;
  return html`<ul class="goal-ready" aria-label="Readiness for your later interviews">${later.map((r) => {
    const n = r.topics.length;
    const ready = r.topics.filter((t) => t.status === "ready").length;
    const by = r.topics.filter(onPace).length;
    return html`<li><span class="gr-name">${r.slug ? companyLogo(r.slug, "ready-logo") : ""}${r.company}, ${shortDate(r.date)}</span><span class="gr-n"><b>${ready}</b> of ${n} topics ready${by > ready ? `, ${by} by then` : ""}</span><span class="ready-bar" role="meter" aria-label="${r.company}: ${ready} of ${n} topics ready now" aria-valuemin="0" aria-valuemax="${n}" aria-valuenow="${ready}"><span style="width:${((ready / n) * 100).toFixed(0)}%"></span></span></li>`;
  })}</ul>`;
}

/** How ready you'll be for the interview on `date`: its company's checklist when it has one, else the plan's core topics. */
function readiness(c: Ctx, date: string): SafeHtml {
  const pc = c.plan?.readiness?.find((r) => r.date === date && r.topics.length);
  if (pc) return html`${companyReadiness(c, pc)}${laterInterviews(c, date)}`;
  return html`${coreReadiness(c, date)}${laterInterviews(c, date)}`;
}

/** How many of the plan's core topics are on pace for the date: the Plan page's forecast sentence and a meter. */
function coreReadiness(c: Ctx, date: string): SafeHtml {
  const fc = c.plan?.forecast ?? [];
  if (!fc.length || !c.plan) return html``;
  const ready = fc.filter((f) => f.behind_by === 0).length;
  const lead = forecastLead({ forecast: fc, date, companies: [...new Set(fc.flatMap((f) => f.companies))], weekday: readPrefs().plan.dailyMinutes ?? 60, closeAll: null });
  const focus = weekFocus(c.plan);
  const co = targetCompany(c);
  const pct = Math.round((ready / fc.length) * 100);
  return html`<div class="ready"><div class="ready-head"><h3>Ready for ${co ? markCompanies(co, marks(c)) : "your interview"}</h3><span class="ready-pct">${pct}%</span></div>
    <p class="ready-line">${lead}</p>
    <div class="ready-bar" role="meter" aria-label="Core topics on pace" aria-valuemin="0" aria-valuemax="${fc.length}" aria-valuenow="${ready}"><span style="width:${((ready / fc.length) * 100).toFixed(0)}%"></span></div>
    ${focus && ready < fc.length ? html`<p class="fineprint">Clean passes in ${midSentence(focus)} move this the most</p>` : ""}</div>`;
}

/** The pattern drill: where the streak stands, what comes next and why, or that it stuck. */
function drillPanel(c: Ctx, d: PatternDrill | null): SafeHtml {
  if (!d) return html``;
  const pct = Math.round((d.streak / Math.max(1, d.need)) * 100);
  const n = d.next;
  const href = drillNextHref(d);
  const note = drillNoteHref(d);
  const mins = n ? Math.round((meta(c.cat, n.problem.id)?.time_target_secs ?? 1500) / 60) : 0;
  return html`<section class="panel drillp" aria-labelledby="tpd">
    <div class="section-head"><h2 id="tpd">Pattern drill</h2><span class="meta">${n ? streakText(d) : "Done"}</span></div>
    <ul class="wsmini"><li><span class="t"><a href="${skillHref(d.module, d.technique)}">${sentenceCase(d.technique_title)}</a></span>
      <p>${drillLine(d)}</p>
      <div class="ready-bar" role="meter" aria-label="${streakText(d)}" aria-valuemin="0" aria-valuemax="${d.need}" aria-valuenow="${d.streak}"><span style="width:${pct}%"></span></div>
      ${
        n && href
          ? html`<p class="tip">${note ? "Your last two tries weren't clean, so the note is worth a reread before the next one" : `Next is ${n.problem.title}. ${n.reason}`}</p>
          <div class="actions">${note ? html`<a class="btn btn-secondary btn-sm" href="${note}">Read the note</a>` : ""}<a class="btn ${note ? "btn-ghost" : "btn-secondary"} btn-sm" href="${href}">${n.problem.title}, ${mins} min</a><button class="btn btn-ghost btn-sm" type="button" data-drill-stop="${drillKey(d)}">Stop the drill</button></div>`
          : html`<div class="actions"><a class="btn btn-secondary btn-sm" href="${ROUTES.skills}">Pick another pattern</a></div>`
      }</li></ul></section>`;
}

/**
 * Extra practice: up to two weak spots (never the one next-up or the pattern drill already works on)
 * and the check-in offer, folded into one closed disclosure so Start stays the one thing to do.
 */
function extraPanel(c: Ctx, skip: string | null, drill: PatternDrill | null, open: boolean): SafeHtml {
  const list = (c.skills ?? [])
    .filter((s) => s.weak_spot && `${s.module}/${s.technique}` !== skip && !(drill && drillKey(drill) === drillKey(s)))
    .sort((a, b) => b.priority - a.priority)
    .slice(0, 2);
  const checkin = checkinOffer(c);
  if (!list.length && !checkin) return html``;
  const what = andList([list.length ? plural(list.length, "weak spot") : "", checkin ? "a check-in" : ""].filter(Boolean));
  // The diagnosis's first two sentences: how the tries went, then what went wrong in them.
  const line = (s: Skill) => s.diagnosis.split(/(?<=\.) /).slice(0, 2).join(" ").replace(/\.$/, "");
  return html`<details class="panel extra" data-extra${open ? " open" : ""}>
    <summary><span class="extra-h"><span class="extra-t">Extra practice</span><span class="extra-m">${sentence(what)}, for after today's plan</span></span>${icon("chevron-down")}</summary>
    <ul class="wsmini">${list.map((s, i) => {
      const step = s.actions[0];
      const planned = step && inPlanOn(c.plan ?? null, step.problem) === localDay(c.now);
      // One offer to drill, on the top weak spot, while no drill runs.
      const offer = i === 0 && !drill && !c.sample ? html`<button class="btn btn-ghost btn-sm" type="button" data-drill-start="${drillKey(s)}">Drill this pattern</button>` : "";
      return html`<li><span class="t"><a href="${skillHref(s.module, s.technique)}">${sentenceCase(s.technique_title)}</a>${trend(s.trend, s.recent, true)}</span>${s.gloss ? html`<p class="tip gloss">${upFirst(s.gloss)}</p>` : ""}<p>${line(s)}</p>${
        planned
          ? html`<span class="text-muted text-small">The next step is in today's plan</span>${offer}`
          : step
            ? html`<div class="actions"><a class="btn btn-secondary btn-sm" href="${actionHref(s, step)}">${step.title}, ${step.minutes} min</a>${offer}</div>`
            : offer
      }</li>`;
    })}${checkin ?? ""}</ul>${list.length ? html`<a class="link text-small extra-all" href="${ROUTES.skills}">All skills</a>` : ""}</details>`;
}

/** The test cases this learner keeps failing, from their recent runs, with what to check next time. */
function mistakesPanel(c: Ctx): SafeHtml {
  if (c.sample) return html``;
  let habits: HabitStat[] = [];
  try {
    habits = c.t.mistakes(c.events, { now: c.now.getTime() }).habits.slice(0, 2);
  } catch {
    return html``;
  }
  if (!habits.length) return html``;
  return html`<section class="panel" aria-labelledby="tmk">
    <div class="section-head"><h2 id="tmk">Mistakes you repeat</h2><a class="link text-small" href="${ROUTES.skills}#mistakes">All mistakes</a></div>
    <ul class="wsmini">${habits.map((h) => html`<li><span class="t">${h.label}</span><p>${bold(h.text)}</p><p class="tip">${h.tip}</p></li>`)}</ul></section>`;
}

function weekPanel(c: Ctx): SafeHtml {
  // Planned reviews per day when there is a plan, so a backlog spread over the week shows
  // spread; due dates alone would pile every overdue review onto today.
  const planned = new Map((c.plan?.days ?? []).map((d) => [d.date, d.sessions.flatMap((s) => s.items).filter((i) => i.kind === "review").length]));
  const days = weekStrip(c.t.states(c.events), c.now).map((d) => (c.plan ? { ...d, count: planned.get(d.day) ?? 0 } : d));
  const fmt = (d: string, long: boolean) => new Date(`${d}T12:00:00`).toLocaleDateString(undefined, { weekday: long ? "long" : "short" });
  return html`<section class="panel rail-minor" aria-labelledby="wk">
    <div class="section-head"><h2 id="wk">${c.plan ? "Reviews planned this week" : "Reviews due this week"}</h2><a class="link text-small" href="${ROUTES.plan}">Plan</a></div>
    <ol class="week">${days.map(
      (d) =>
        html`<li class="day${d.today ? " is-today" : ""}${d.count <= 1 && !d.today ? " light" : ""}"><a href="${planDayHref(d.day)}" aria-label="${fmt(d.day, true)}${d.today ? ", today" : ""}, ${d.count ? `${d.count} ${c.plan ? "planned" : "due"}` : c.plan ? "none planned" : "none due"}. Open in the plan"><span class="n" aria-hidden="true">${d.count}</span><span aria-hidden="true">${fmt(d.day, false)}</span></a></li>`,
    )}</ol></section>`;
}

/** Minutes the "Time today" buttons give today's plan; "plan" clears the one-day change. */
const PLAN_BUDGET_MIN: Partial<Record<Budget, number>> = { "30": 30, "60": 60, "120": 120 };

/** A usual day's minutes, before any one-day change. */
function usualMinutes(now: Date): number {
  const p = readPrefs().plan;
  const weekend = now.getDay() === 0 || now.getDay() === 6;
  return (weekend ? (p.weekendMinutes ?? p.dailyMinutes) : p.dailyMinutes) ?? 60;
}

function budgetPanel(b: Budget, planned: number, planMode: boolean, now: Date): SafeHtml {
  // With a plan, these change today's plan itself, so Today and Plan stay the same list.
  const opts = planMode
    ? [{ id: "plan" as Budget, label: `Usual, ${formatMinutes(usualMinutes(now))}` }, ...BUDGETS.filter((o) => o.id in PLAN_BUDGET_MIN).map((o) => (o.id === "120" ? { ...o, label: "2 h" } : o))]
    : planned > 0
      ? [{ id: "plan" as Budget, label: `Your plan, ${formatMinutes(planned)}` }, ...BUDGETS]
      : BUDGETS;
  return html`<section class="panel rail-minor" aria-labelledby="tb"><h2 id="tb">Time today</h2>
    <div class="budget"><div class="seg seg-block" role="group" aria-labelledby="tb">${opts.map(
      (o) => html`<button type="button" data-budget="${o.id}" aria-pressed="${o.id === b ? "true" : "false"}">${o.label}</button>`,
    )}</div></div>
    <p class="fineprint">${planMode ? "This only changes today's plan. With less time, new problems drop off before reviews do, and practicing even one problem keeps your streak going" : "With less time, new problems drop off before reviews do. Practicing even one problem keeps your streak going"}</p></section>`;
}

/** `planned` is the plan's minutes for it, shown beside the time target when they differ, so the day's total adds up. */
function nextUp(c: Ctx, e: TodayEntry, day = "", planned?: number): SafeHtml {
  const m = meta(c.cat, e.problem);
  const item = planItem(c, e.problem);
  const [k, label] = reasonTag(e, true);
  const rung = displayRung(e.state.rung);
  const cap =
    e.state.last_ms !== null
      ? `You last solved it ${ago(e.state.last_ms, c.now)}`
      : e.state.attempts > 0
        ? "You've started this one but haven't solved it yet"
        : "You haven't tried this one yet";
  return html`<article class="l2 nextup" aria-labelledby="nu-title">
    <div>
      ${day ? html`<p class="day">${day}</p>` : ""}<div class="tags">${tag(k, label)}</div>
      <h2 id="nu-title"><a href="${problemHref(e.problem, e.kind === "practice" ? "drill" : undefined)}" style="view-transition-name:p-${e.problem}">${m?.title ?? e.problem}</a></h2>
      <div class="meta"><span class="mod-name">${m ? html`${modChip(m.module)}${where(c.cat, m)}` : ""}</span>${m ? diff(m.difficulty) : ""}<span>${icon("timer")} ${planned !== undefined && planned !== targetMins(m) ? html`<span class="fig">${planned} min</span> planned, ` : ""}<span class="fig">${targetMins(m)}:00</span> target</span></div>
      ${whyChips(item?.chips)}
    </div>
    <div class="rail">${ladder({ rung, size: "xl", due: e.kind === "review", draw: true, w: 340, h: 156 })}<p class="cap">${cap}</p></div>
    <div class="why">
      <p><strong class="why-lead">Why this one:</strong> ${markCompanies((e.kind === "review" ? reviewWhy(e, c.skills ?? null, c.now) : item ? item.reason : e.kind === "practice" ? "Extra practice on a topic you've worked on, and it doesn't change your review schedule" : e.why ? sentence(e.why) : "It's next in your curriculum").replace(/\.$/, ""), marks(c))}</p>
      <button class="btn btn-ghost" type="button" data-skip="${e.problem}" aria-keyshortcuts="x">Skip for today ${kbd("x")}</button>
      <a class="btn btn-primary btn-lg" href="${problemHref(e.problem, e.kind === "practice" ? "drill" : undefined)}" data-start aria-keyshortcuts="s">Start ${kbd("s")}</a>
    </div>
  </article>`;
}

function entryRow(c: Ctx, e: TodayEntry): SafeHtml {
  const m = meta(c.cat, e.problem);
  const [k, label] = reasonTag(e);
  const item = planItem(c, e.problem);
  const why = (item?.reason ?? (e.why ? sentence(e.why) : "")).replace(/\.$/, "");
  return queueRow({
    href: problemHref(e.problem, e.kind === "practice" ? "drill" : undefined),
    title: m?.title ?? e.problem,
    ...(m ? { mod: m.module } : {}),
    tag: tag(k, label),
    sub: m ? where(c.cat, m) : "",
    ...(why ? { why } : {}),
    ladder: { rung: displayRung(e.state.rung), due: e.kind === "review" },
    ...(m ? { difficulty: m.difficulty } : {}),
    mins: `${item?.minutes ?? targetMins(m)}m`,
    vt: `p-${e.problem}`,
  });
}

/** A planned note on Today, linking to the note itself. */
function noteRow(c: Ctx, i: PlanItem): SafeHtml {
  const mod = c.cat.catalog.modules.findIndex((m) => m.techniques.some((t) => t.note === i.note));
  const m = c.cat.catalog.modules[mod];
  return queueRow({
    href: i.note ? noteHref(i.note) : ROUTES.learn,
    title: i.title,
    ...(m ? { mod } : {}),
    tag: tag("new", "Note"),
    sub: m ? sentenceCase(m.title) : "",
    ...(i.reason ? { why: i.reason.replace(/\.$/, "") } : {}),
    mins: `${i.minutes}m`,
  });
}

/** "Also today": the rest of today's problems and its unread notes, in the plan's order. */
function alsoRows(c: Ctx, rest: TodayEntry[], notes: PlanItem[]): SafeHtml[] {
  const byId = new Map(rest.map((e) => [e.problem, e]));
  const out: SafeHtml[] = [];
  for (const i of c.plan?.days[0]?.date === localDay(c.now) ? c.plan.days[0].sessions.flatMap((s) => s.items) : []) {
    const e = i.problem ? byId.get(i.problem) : undefined;
    if (e) (out.push(entryRow(c, e)), byId.delete(e.problem));
    else if (notes.includes(i)) out.push(noteRow(c, i));
  }
  return [...out, ...[...byId.values()].map((e) => entryRow(c, e))];
}

/** Read today, or read at all for a first read; a re-read counts once it's read again today. */
function noteDone(c: Ctx, i: PlanItem): boolean {
  const r = i.note ? readState(i.note) : undefined;
  return !!r?.read && (!i.title.startsWith("Re-read") || r.at >= new Date(`${localDay(c.now)}T00:00:00`).getTime());
}

function doneRow(c: Ctx, d: DoneItem, states: Record<string, State>): SafeHtml {
  const m = meta(c.cat, d.problem);
  const s = states[d.problem];
  const rung = displayRung(s?.rung ?? -1);
  const time = d.elapsedMs !== null ? formatDuration(d.elapsedMs) : "";
  const next = rung ? `${RUNG_DAYS[rung - 1]} ${RUNG_DAYS[rung - 1] === 1 ? "day" : "days"}` : "";
  const t = d.finish === "clean" ? tag("pass", "Clean pass") : d.finish === "assisted" ? tag("progress", "Passed with help") : tag("fail", "Not solved yet");
  const sub = d.finish === "clean" ? `Comes back in ${next}${time ? `, ${time}` : ""}` : `Comes back tomorrow${time ? `, ${time}` : ""}`;
  return queueRow({
    href: problemHref(d.problem),
    title: m?.title ?? d.problem,
    ...(m ? { mod: m.module } : {}),
    tag: t,
    sub,
    ladder: { rung },
    mins: d.elapsedMs !== null ? `${Math.max(1, Math.round(d.elapsedMs / 60000))}m` : "",
    done: true,
    vt: `p-${d.problem}`,
  });
}

function firstRun(c: Ctx): SafeHtml {
  const name = cachedMe()?.user.display_name?.trim().split(/\s+/)[0] || null;
  return todayInvite(`Welcome to myleet${name ? `, ${name}` : ""}`, targetCompany(c), companySlugNow() ?? null);
}

/**
 * "Finish setting up": the setup answers still open, each opening just that question. Painted
 * twice, in the side column on wide screens and under the next problem on narrow ones.
 */
function setupPanel(card: ReturnType<typeof setupCard>, where: "side" | "main" | "first"): SafeHtml {
  if (!card) return html``;
  const pct = Math.round((card.done / card.total) * 100);
  return html`<section class="panel setup-card setup-${where}" aria-labelledby="su-${where}">
    <div class="su-head"><h2 id="su-${where}">Finish setting up</h2><button type="button" class="icon-btn" data-setup-hide aria-label="Hide this checklist">${icon("x")}</button></div>
    <div class="su-progress"><span>${card.done} of ${card.total} done</span><span class="su-bar" role="progressbar" aria-label="Setup" aria-valuemin="0" aria-valuemax="${card.total}" aria-valuenow="${card.done}"><span style="width:${pct}%"></span></span></div>
    <ul class="su-list">${card.open.map(
      (i) => html`<li><span class="su-label">${i.label}${i.optional ? html`<small>Optional</small>` : ""}</span><a class="btn btn-ghost btn-sm" href="${i.href}">${i.action}</a></li>`,
    )}</ul>
  </section>`;
}

/** "For you": up to three cards built from the learner's own data. */
function cardsRow(cards: Card[]): SafeHtml {
  if (!cards.length) return html``;
  return html`<ul class="foryou" aria-label="For you">${cards.map(
    (k) => html`<li class="panel"><span class="foryou-label">${k.label}</span><a class="foryou-title" href="${k.problem ? problemHref(k.problem) : ROUTES.skills}">${k.kind === "weak" ? sentenceCase(k.title) : k.title}</a><p>${k.body}</p></li>`,
  )}</ul>`;
}

const MILESTONE_KEY = "myleet:milestone";

/** A clean-pass milestone shows on the day it is reached, then never again. */
function milestoneNote(states: Record<string, State>, now: Date): string | null {
  try {
    const v = JSON.parse(localStorage.getItem(MILESTONE_KEY) ?? "null") as { seen: number; day: string } | null;
    // First visit on this device: record milestones already passed silently, so only new ones are celebrated.
    if (!v) {
      localStorage.setItem(MILESTONE_KEY, JSON.stringify({ seen: milestone(states, 0) ?? 0, day: "" }));
      return null;
    }
    const m = milestone(states, v.seen);
    if (m !== null) {
      localStorage.setItem(MILESTONE_KEY, JSON.stringify({ seen: m, day: localDay(now) }));
      return milestoneLine(m);
    }
    return v && v.day === localDay(now) ? milestoneLine(v.seen) : null;
  } catch {
    return null;
  }
}

let ctx: Ctx | undefined;
/** The plan note Today is showing, so its dismiss button dismisses that note and no other. */
let shownNote: PlanNote | null = null;

async function load(): Promise<Ctx> {
  const [t, cat, real] = await Promise.all([loadTrainer(), loadCatalog(), readEvents()]);
  return { t, cat, ...viewEvents(t, cat, real), now: new Date() };
}

/** Titles of the learner's pinned companies, for bolding in the coaching note. */
function companyNames(c: Ctx): string[] {
  return readPrefs().plan.companies.flatMap((slug) => c.cat.catalog.playlists.find((p) => p.id.replace(/^\d+_/, "") === slug)?.title ?? []);
}

/** Logos for the learner's target and interview companies, for the copy that names them. */
function marks(c: Ctx): Marks {
  const p = readPrefs().plan;
  return companyMarks(c.cat.catalog.playlists, [...p.companies, ...p.interviews.map((i) => i.company)]);
}

/** Focus topics mid-sentence ("graphs"), in the order picked. */
function topicNames(c: Ctx): string[] {
  return readPrefs().plan.focusTopics.flatMap((t) => topicName(c.cat.catalog, t) ?? []);
}

/** Technique title to its focus topic, for the coaching paragraph. */
function focusByTechnique(c: Ctx): Record<string, string> {
  const ids = readPrefs().plan.focusTopics;
  return Object.fromEntries(c.cat.catalog.modules.filter((m) => ids.includes(m.id)).flatMap((m) => m.techniques.map((t) => [t.title, midSentence(m.title)])));
}

/** Readiness for each target company and focus topic; up to four rows. */
function goalRows(c: Ctx): GoalReady[] {
  const p = readPrefs().plan;
  const target = (id: string) => c.cat.byId.get(id)?.time_target_secs ?? 1500;
  return goalReadiness(c.cat.catalog, { companies: p.companies, topics: p.focusTopics }, c.t.states(c.events), lastCleanSet(parseEvents(c.events), target), c.now.getTime()).slice(0, 4);
}

/** The next interview's company slug, or the first target company: the same rule as the Plan page. */
function companySlugNow(): string | undefined {
  const p = readPrefs().plan;
  return nextInterview(p.interviews)?.company ?? p.companies[0];
}

function targetCompany(c: Ctx): string | null {
  return companyName(c.cat, companySlugNow());
}

/**
 * The problem a guest's plan opens with, picked by the same rule as a signed-in Today: today's
 * planned problems, then the queue, then the plan's next day. Their solves stay in this browser
 * and upload with the diagnostic when they sign up. Without a row the results still show.
 */
function guestFirst(c: Ctx): GuestFirst | null {
  try {
    return pickGuestFirst(c);
  } catch {
    return null;
  }
}

function pickGuestFirst(c: Ctx): GuestFirst | null {
  try {
    c.plan = c.t.plan(c.events, planSettings(), { now: c.now.getTime() });
  } catch {
    c.plan = null;
  }
  const states = c.t.states(c.events);
  const done = new Set(doneToday(parseEvents(c.events), (id) => meta(c.cat, id)?.time_target_secs ?? 0, c.now).map((d) => d.problem));
  let entries: TodayEntry[] = [];
  try {
    entries = c.t.today(c.events, { newPerDay: readPrefs().newPerDay }).filter((e) => !done.has(e.problem));
  } catch {
    entries = [];
  }
  const later = c.plan?.days.flatMap((d) => d.sessions.flatMap((s) => s.items)).find((i) => i.problem && (i.kind === "new" || i.kind === "review") && !done.has(i.problem))?.problem;
  const id = queueFirst(planQueue(c, entries, states, done) ?? entries, new Set()) ?? later ?? moduleOneStart(c.cat.catalog);
  const m = id ? meta(c.cat, id) : undefined;
  if (!id || !m) return null;
  const e = entries.find((x) => x.problem === id) ?? { problem: id, index: 0, kind: "new" as const, reason: null, overdue_days: 0, state: states[id] ?? UNSEEN };
  return { title: m.title, row: entryRow(c, e), started: Object.values(states).some((s) => s.attempts > 0) };
}

/** A guest sees the diagnostic invitation or their results, never a personal Today. */
function paintGuest(c: Ctx, main: HTMLElement, aside: HTMLElement): void {
  const pl = c.t.placement(c.events);
  const items = pl.result && !pl.result.skipped ? pl.result.items : [];
  const greet = greeting(c.now, null, c.events.trim() !== "");
  const mode = guestMode(false, pl.done && items.length > 0);
  if (mode === "results") {
    try {
      localStorage.setItem(WELCOME_KEY, "1");
    } catch {
      // The welcome line is a nicety.
    }
  }
  render(main, mode === "results" ? todayResults(greet, resultsLine(items, (t) => topicOf(t)?.label ?? t), guestFirst(c)) : todayInvite(greet, targetCompany(c), companySlugNow() ?? null));
  main.removeAttribute("aria-busy");
  main.removeAttribute("aria-label");
  main.closest(".today-layout")?.classList.add("is-first-run");
  render(aside, html``);
  hideBanner("sample");
  hideBanner("local");
}

/** One welcome line, the first time a guest who took the diagnostic lands here signed in. */
function welcome(main: HTMLElement, hasDiagnostic: boolean): void {
  let flag: string | null = null;
  try {
    flag = localStorage.getItem(WELCOME_KEY);
    if (flag) localStorage.removeItem(WELCOME_KEY);
  } catch {
    // Nothing to show.
  }
  if (!flag || !hasDiagnostic) return;
  const name = cachedMe()?.user.display_name?.trim().split(/\s+/)[0];
  const p = document.createElement("p");
  p.className = "plan-note";
  p.textContent = `Welcome${name ? `, ${name}` : ""}! Your diagnostic is saved and your plan is ready`;
  main.querySelector(".greet")?.append(p);
}

let sinceCache: { key: string; line: { text: string; topics: string[] } | null } | null = null;

/** How things stood at `cutoff`, replayed from the events before it. */
function snapAt(c: Ctx, cutoff: number) {
  const before = eventsBefore(c.events, cutoff);
  return snapshot(c.t.skills(before, planSettings(), { now: cutoff }).techniques, c.t.states(before));
}

/** What moved up on the last practice day, or failing that over the past week. Cached per events and day. */
function sinceLast(c: Ctx, evs: Ev[], mocks: MockResult[]): { text: string; topics: string[] } | null {
  const today = localDay(c.now);
  const key = `${today}|${c.events.length}`;
  if (sinceCache?.key === key) return sinceCache.line;
  let line: { text: string; topics: string[] } | null = null;
  try {
    const day = lastSessionDay(toAttempts(evs), today);
    if (day) {
      const title = (id: string) => meta(c.cat, id)?.title ?? id;
      const end = snapAt(c, dayStart(today));
      line = sinceLine({ day, now: c.now, gains: gains(snapAt(c, dayStart(day)), end), title, mocks });
      const weekStart = addDays(today, -7);
      if (!line && day > weekStart) line = sinceLine({ day, now: c.now, gains: gains(snapAt(c, dayStart(weekStart)), end), title, lead: "This past week" });
    }
  } catch {
    line = null;
  }
  sinceCache = { key, line };
  return line;
}

/** Longest Today keeps its loading skeleton for an account's first pull before painting what it has. */
const PULL_WAIT_MS = 8000;
let pullWaitOver = false;
let pullTimer: ReturnType<typeof setTimeout> | undefined;

function waitingForPull(): boolean {
  const id = cachedMe()?.user.id;
  if (!id || pullWaitOver || !awaitingFirstPull(id)) return false;
  pullTimer ??= setTimeout(() => {
    pullWaitOver = true;
    void refresh();
  }, PULL_WAIT_MS);
  return true;
}

function paint(c: Ctx): void {
  const main = $("[data-today-main]");
  const aside = $("[data-today-aside]");
  if (!main || !aside) return;
  if (!signedIn()) return paintGuest(c, main, aside);
  // Until a switched-in account's history arrives, the loading skeleton stays rather than a first-run welcome.
  if (!c.sample && c.events.trim() === "" && waitingForPull()) return;
  const prefs = readPrefs();
  const planned = c.plan?.days[0]?.minutes ?? 0;
  const budget = readBudget(c.now, planned > 0);
  const skipped = new Set(readSkipped(c.now));
  const extra = budget === "120" ? EXTRA_NEW_FOR_LONG_DAY : 0;
  const states = c.t.states(c.events);
  const stats = c.t.stats(c.events);
  if (!c.sample) recordStats(stats);
  const evs = parseEvents(c.events);
  const mocks = c.sample ? [] : syncHistory(evs).all;
  const done = doneToday(evs, (id) => meta(c.cat, id)?.time_target_secs ?? 0, c.now);
  const doneIds = new Set(done.map((d) => d.problem));
  let entries = c.t.today(c.events, { newPerDay: prefs.newPerDay + extra }).filter((e) => !doneIds.has(e.problem));
  try {
    c.plan = c.t.plan(c.events, planSettings(), { now: c.now.getTime() });
  } catch {
    c.plan = null;
  }
  try {
    c.skills = c.t.skills(c.events, planSettings(), { now: c.now.getTime() }).techniques;
  } catch {
    c.skills = null;
  }
  try {
    c.leetcode = c.t.leetcode(c.events);
  } catch {
    c.leetcode = null;
  }
  if (c.plan && !c.sample) saveRemindPlan(c.plan, MOCK_LEAD_MIN);
  const plan = planInfo(c);
  // The prep panel beside the queue already says which topics won't be ready in time, so the
  // greeting doesn't repeat it as a warning.
  const note = (c.plan?.notes ?? []).find((n) => n.kind !== "date_passed" && !noteDismissed(n));
  shownNote = note ?? null;
  const noteHtml = note ? replanNote(note, { marks: marks(c), dismiss: true, link: html`<a class="btn btn-ghost btn-sm" href="${ROUTES.plan}">See the plan</a>` }) : html``;

  // Plan status: the on-track line, this week's check-in and the catch-up note. Each is empty without data.
  let status: ReturnType<typeof planStatus> | null = null;
  if (c.plan && !c.sample) {
    try {
      const next = (c.plan.interviews ?? []).find((i) => i.date === c.plan?.interview_date);
      status = planStatus(c.plan, c.events, { windows: readPrefs().plan.availability, now: c.now, company: next?.name ?? null, titleOf: (id) => meta(c.cat, id)?.title ?? null, topicOf: (id) => { const p = c.cat.catalog.problems.find((x) => x.id === id); return p ? (c.cat.catalog.modules[p.module]?.techniques[p.technique]?.title ?? null) : null; } });
    } catch {
      status = null;
    }
  }
  const slip = status?.catchUp && !noteDismissed({ kind: "catch_up" as PlanNote["kind"], title: status.catchUp.title }) ? status.catchUp : null;
  const check = status?.checkin && !noteDismissed({ kind: "checkin" as PlanNote["kind"], title: status.checkin.title }) ? status.checkin : null;
  const statusHtml = html`${check ? replanNote({ kind: "checkin" as PlanNote["kind"], title: check.title, body: check.body }, { marks: marks(c), link: html`<a class="btn btn-ghost btn-sm" href="${ROUTES.plan}">Open check-in</a>` }) : ""}${slip ? replanNote({ kind: "catch_up" as PlanNote["kind"], title: slip.title, body: slip.body, actions: [{ kind: "spread", label: "Spread it over 3 days", value: slip.minutes }] }, { marks: marks(c), link: html`<a class="btn btn-ghost btn-sm" href="${ROUTES.plan}">See the plan</a>` }) : ""}`;
  // The check-in already says how the week went, so the on-track line waits for another day.
  // During interview prep the checklist speaks for the plan; the topic forecast would contradict it.
  const trackLine = check || c.plan?.prep?.topics.length ? "" : status?.line || "";

  // With a plan for today, Today is that plan: its problems in its order, so the two
  // pages never disagree. The queue below only runs when today has no planned problems.
  const fromPlan = planQueue(c, entries, states, doneIds);
  const reviews = entries.filter((e) => e.kind === "review");
  const backlog = !fromPlan && reviews.length >= BACKLOG_AT;
  if (backlog) {
    const show = new Set(reviews.slice(0, BACKLOG_SHOW).map((e) => e.problem));
    entries = entries.filter((e) => e.kind !== "review" || show.has(e.problem));
  }
  const visible = (fromPlan ?? entries).filter((e) => !skipped.has(e.problem));
  const BUDGET_SECS = budget === "plan" ? planned * 60 : (BUDGETS.find((b) => b.id === budget)?.secs ?? null);
  const queue = fromPlan ? visible : fitBudget(visible, BUDGET_SECS, (e) => meta(c.cat, e.problem)?.time_target_secs ?? 1500);
  // Planned problems count the minutes the plan gave them, so the total matches Plan's day.
  const mins = (list: TodayEntry[]) => list.reduce((n, e) => n + ((fromPlan ? planItem(c, e.problem)?.minutes : undefined) ?? targetMins(meta(c.cat, e.problem))), 0);
  const work = queue.filter((e) => e.kind !== "practice");
  const nReview = work.filter((e) => e.kind === "review").length;
  const nNew = work.length - nReview;
  // A planned note or mock sits in the same sessions, so its minutes count too and the total matches Plan.
  const extras = fromPlan ? sessionExtras(c.plan, localDay(c.now), new Set(work.map((e) => e.problem))) : null;
  const notes = plannedNotes(c.plan, localDay(c.now), (i) => noteDone(c, i));
  const notesMins = notes.reduce((n, i) => n + i.minutes, 0);
  const workMins = mins(work) + (extras?.minutes ?? 0) + notesMins;
  // Counted after the time budget, so it matches the queue below it.
  const backlogNote = backlog && nReview ? backlogLine(reviews.length, nReview) : "";

  try {
    localStorage.setItem("myleet:today", JSON.stringify({ day: localDay(c.now), due: nReview, mins: workMins, left: work.length }));
    dispatchEvent(new Event("myleet:reminders"));
  } catch {
    // Only the reminders use this.
  }

  const placement = c.t.placement(c.events);
  const setup = setupCard(prefs, placement.needs, Object.values(states).filter((s) => s.rung >= 0).length);
  const name = cachedMe()?.user.display_name?.trim().split(/\s+/)[0] || null;
  const hello = greeting(c.now, name, c.events.trim() !== "");
  let body: SafeHtml;
  if (placement.needs && Object.keys(states).length === 0) {
    // The welcome screen is itself the setup step, so the checklist waits for the normal Today.
    body = firstRun(c);
  } else if (work.length === 0) {
    const cleanCount = done.filter((d) => d.finish === "clean").length;
    const spent = done.reduce((n, d) => n + (d.elapsedMs ?? 0), 0) / 60000;
    const drills = queue.filter((e) => e.kind === "practice");
    const next = c.plan?.days.find((d) => d.date > localDay(c.now) && d.sessions.length);
    const items = next?.sessions.flatMap((s) => s.items) ?? [];
    const techs = items.filter((i) => i.kind === "new" && i.technique).map((i) => i.technique as string);
    const tomorrow = next && next.date === addDays(localDay(c.now), 1) ? { technique: techs.sort((a, b) => techs.filter((x) => x === b).length - techs.filter((x) => x === a).length)[0] ?? null, reviews: items.filter((i) => i.kind === "review").length } : null;
    const wrap = wrapUp({ clean: cleanCount, total: done.length, minutes: spent }, tomorrow, notes.length ? { techniques: notes.map((i) => i.technique ?? i.title.replace(/^(Re-)?[Rr]ead: /, "")), minutes: notesMins } : null);
    body = html`<section aria-labelledby="ad-h">
      <div class="greet"><h1 id="ad-h">${hello}</h1>${noteHtml}${statusHtml}<p>${wrap}</p>${trackLine ? html`<p>${trackLine}</p>` : ""}</div>
      ${setupPanel(setup, "main")}
      ${notes.length ? html`<div class="group"><div class="section-head"><h2>Left today</h2><span class="meta">${plural(notes.length, "note")}, about ${formatMinutes(notesMins)}</span></div><ol class="panel queue" aria-label="Left today">${notes.map((i) => noteRow(c, i))}</ol></div>` : ""}
      ${drills.length
        ? html`<div class="panel state-note" style="margin-top:var(--space-8)"><h2>Want a bit more?</h2>
          <p>These revisit topics you've already practiced, including the ones you found hard. They won't change your review schedule</p>
          <ol class="queue" style="margin-top:var(--space-4)" aria-label="Keep sharp drills">${drills.map((e) => entryRow(c, e))}</ol></div>`
        : ""}
      ${done.length ? html`<div class="group"><div class="section-head"><h2>Done today</h2><span class="meta">${plural(cleanCount, "clean pass", "clean passes")}</span></div><ol class="panel queue" aria-label="Done today">${done.map((d) => doneRow(c, d, states))}</ol></div>` : ""}
    </section>`;
  } else {
    const [first, ...rest] = queue as [TodayEntry, ...TodayEntry[]];
    // The paragraph and the session count already say how many reviews wait and what today does about them.
    const queueNote = note?.kind === "backlog" ? html`` : noteHtml;
    const parts = andList([
      nReview ? reviewCount(nReview, reviews.length) : "",
      nNew ? plural(nNew, "new problem") : "",
      notes.length ? plural(notes.length, "note") + " to read" : "",
      extras?.mocks ? plural(extras.mocks, "mock interview") : "",
      extras?.checkins ? plural(extras.checkins, "check-in") : "",
    ].filter(Boolean));
    const cleanCount = done.filter((d) => d.finish === "clean").length;
    const summary = todaySummary({
      // Once today's windows have passed the plan has no items for today; the queue still does.
      items: work.map((e) => planItem(c, e.problem) ?? queueItem(c, e)).filter((i) => i !== undefined),
      skills: c.skills ?? null,
      // Prep can run for a later interview than the nearest one, so count to the one it's for.
      daysLeft: c.plan?.prep ? daysUntil(c.plan.prep.date, localDay(c.now)) : c.plan?.interview_date ? (c.plan.summary.days_left ?? null) : null,
      now: c.now,
      leetcodeWeak: c.leetcode?.weak,
      sets: Object.fromEntries((c.plan?.forecast ?? []).map((f) => [f.title, f.companies])),
      focus: focusByTechnique(c),
      prep: c.plan?.prep,
      glosses: Object.fromEntries(c.cat.catalog.modules.flatMap((m) => m.techniques.filter((t) => t.gloss).map((t) => [t.title, t.gloss ?? ""]))),
    });
    const since = c.sample ? null : sinceLast(c, evs, mocks);
    const also = alsoRows(c, rest, notes);
    // Plan minutes, not time targets, so the hero's planned minutes plus this block make the kicker's total.
    const firstMins = mins([first]);
    const cards = personalCards(work, c.skills ?? null, (id) => meta(c.cat, id)?.title ?? id, c.now, first.problem);
    const quiet = [onThisDay(work, c.skills ?? null, c.now), c.sample ? null : milestoneNote(states, c.now), c.sample ? null : momentum(streakNow(readStreak(), c.now).n, readStreak().rests)].filter(Boolean);
    body = html`<section aria-labelledby="greet">
      <div class="greet"><h1 id="greet">${hello}</h1>${queueNote}${statusHtml}<div class="greet-copy" id="greet-copy">${[backlogNote || summary || "", trackLine].filter(Boolean).join("\n\n").split("\n\n").filter(Boolean).map((para) => html`<p>${emphasize(para, [...companyNames(c), ...topicNames(c)], marks(c))}</p>`)}</div><button class="link greet-more" type="button" data-greet-more aria-controls="greet-copy" aria-expanded="false" hidden>Read more</button></div>
      ${cardsRow(cards)}
      <div data-mock-card></div>
      ${nextUp(c, first, `Today takes about ${workMins >= 1 && workMins < 60 ? `${Math.round(workMins)} minutes` : formatMinutes(workMins)}${fromPlan ? sessionTimes(c, new Set(work.map((e) => e.problem)), notes) : ""}, with ${parts}`, firstMins)}
      ${since || quiet.length ? html`<p class="today-quiet">${since ? emphasize(since.text, since.topics, marks(c)) : ""}${since && quiet.length ? ". " : ""}${quiet.join(". ")}</p>` : ""}
      ${setupPanel(setup, "main")}
      ${also.length
        ? html`<div class="group"><div class="section-head"><h2>Also today</h2><span class="meta">${andList([rest.length ? plural(rest.length, "problem") : "", notes.length ? plural(notes.length, "note") : ""].filter(Boolean))}, about ${formatMinutes(mins(rest) + notesMins)}${fromPlan ? " planned" : ""}</span></div>
          <ol class="panel queue" aria-label="Today's queue">${also}</ol></div>`
        : ""}
      ${done.length ? html`<div class="group"><div class="section-head"><h2>Done today</h2><span class="meta">${plural(cleanCount, "clean pass", "clean passes")}</span></div><ol class="panel queue" aria-label="Done today">${done.map((d) => doneRow(c, d, states))}</ol></div>` : ""}
    </section>`;
  }
  render(main, body);
  keepArriving($("[data-today]"));
  main.removeAttribute("aria-busy");
  main.removeAttribute("aria-label");
  const first = main.querySelector(".gate-split") !== null;
  main.closest(".today-layout")?.classList.toggle("is-first-run", first);
  paintMock();
  welcome(main, placement.done);
  const next = queueFirst(entries, skipped);
  const nm = next ? meta(c.cat, next) : undefined;
  const drill = currentDrill(c);
  const skipKey = nm ? `${c.cat.catalog.modules[nm.module]?.id}/${c.cat.catalog.modules[nm.module]?.techniques[nm.technique]?.id}` : null;
  const extraOpen = aside.querySelector<HTMLDetailsElement>("[data-extra]")?.open ?? false;
  render(aside, first ? html`` : html`${setupPanel(setup, "side")}${plan.panel}${drillPanel(c, drill)}${checkinPanel(c)}${mistakesPanel(c)}${extraPanel(c, skipKey, drill, extraOpen)}${weekPanel(c)}${budgetPanel(budget, planned, fromPlan !== null, c.now)}`);
  clampGreet(main);
  banners(Object.keys(states).length, Object.keys(stats.heatmap).length, c.sample === true);
}

/** On a phone the intro shows two lines, with Read more when it holds more than that. */
function clampGreet(main: HTMLElement): void {
  const copy = main.querySelector<HTMLElement>(".greet-copy");
  const more = main.querySelector<HTMLButtonElement>("[data-greet-more]");
  if (!copy || !more) return;
  const ps = [...copy.querySelectorAll("p")];
  more.hidden = !ps.some((p) => p.offsetParent !== null && p.scrollHeight > p.clientHeight + 1) && !ps.slice(1).some((p) => p.textContent);
  if (!matchMedia("(max-width: 760px)").matches) more.hidden = true;
}

/** " in your 6 pm and 6:54 pm sessions": the planned sessions that still hold `left` or one of `notes`. */
function sessionTimes(c: Ctx, left: Set<string>, notes: PlanItem[]): string {
  const times = (c.plan?.days[0]?.sessions ?? []).filter((s) => s.items.some((i) => (i.problem && left.has(i.problem)) || notes.includes(i))).map((s) => clock(minuteOf(s.start_ms)));
  if (!times.length) return "";
  const list = andList(times);
  return ` in your ${list} ${times.length === 1 ? "session" : "sessions"}`;
}

function planQueue(c: Ctx, entries: TodayEntry[], states: Record<string, State>, done: Set<string>): TodayEntry[] | null {
  const items = plannedToday(c.plan, localDay(c.now));
  if (!items) return null;
  const byId = new Map(entries.map((e) => [e.problem, e]));
  return items
    .filter((i) => !done.has(i.problem))
    .map((i) => byId.get(i.problem) ?? { problem: i.problem, index: 0, kind: i.kind, reason: null, overdue_days: 0, state: states[i.problem] ?? UNSEEN });
}

function queueFirst(entries: TodayEntry[], skipped: Set<string>): string | null {
  return entries.find((e) => !skipped.has(e.problem) && e.kind !== "practice")?.problem ?? null;
}

function banners(practised: number, days: number, sample: boolean): void {
  if (sample) {
    showBanner("sample", {
      icon: "sunrise",
      body: html`<strong>This is a sample day.</strong> Make a free account and we'll build one around you`,
      actions: html`<a class="btn btn-primary btn-sm" href="${signupHref()}">Sign up for free</a>`,
    });
    hideBanner("local");
    return;
  }
  hideBanner("sample");
  const nudge = !cachedMe() && practised >= 1 && !bannerDismissed("local");
  if (nudge) {
    showBanner("local", {
      icon: "hard-drive",
      body: html`<strong>Your progress is saved only on this device.</strong> Make a free account to keep it`,
      actions: html`<a class="btn btn-secondary btn-sm" href="${signupHref()}">Sign up for free</a>`,
      dismissDays: 7,
    });
  } else hideBanner("local");
  const prefs = readPrefs();
  // One banner at a time: an offer waits for a day without a plan note, which on a phone would push Start under the tab bar.
  const crowded = document.querySelector(".greet .replan") !== null;
  if (crowded) (hideBanner("remind"), hideBanner("install"));
  // One offer at a time: the reminder line waits until the sign-in nudge is gone.
  const remind = !crowded && !nudge && days >= 3 && !prefs.reminders.on && reminderSupport() !== "unsupported" && reminderSupport() !== "denied" && !bannerDismissed("remind");
  if (remind) {
    const el = showBanner("remind", {
      icon: "bell",
      body: readRemindPlan()?.days.some((d) => d.sessions.length)
        ? html`Want a reminder before each planned session${pushSupported() ? ", even when myleet is closed" : ""}?`
        : html`Want a reminder at 7 pm on days you haven't practiced?`,
      actions: html`<button class="btn btn-secondary btn-sm" type="button" data-remind-on>Turn on</button><button class="btn btn-ghost btn-sm" type="button" data-remind-no>No thanks</button>`,
    });
    el?.querySelector("[data-remind-on]")?.addEventListener("click", async () => {
      const r = await requestReminderPermission();
      if (r === "granted") {
        const planned = readRemindPlan()?.days.some((d) => d.sessions.length);
        await enablePush();
        updatePrefs({ reminders: { on: true, time: "19:00" } });
        toast(planned ? `Reminders are on. We'll nudge you ${fmtM(readPrefs().reminders.lead)} before each planned session, and you can change that in Settings` : "Reminders are on. We'll nudge you at 7 pm on days you haven't practiced, and you can change that in Settings");
      } else toast("Your browser blocked notifications. You can allow them for myleet in the browser's site settings");
      hideBanner("remind");
      dismiss("remind");
    });
    el?.querySelector("[data-remind-no]")?.addEventListener("click", () => {
      hideBanner("remind");
      dismiss("remind");
    });
  }
  const install = (window as { __myleetInstall?: () => void }).__myleetInstall;
  // One offer at a time: installing waits until the reminder question is answered.
  if (!crowded && !nudge && !remind && install && days >= 3 && !bannerDismissed("install")) {
    const el = showBanner("install", {
      icon: "download",
      body: html`Install myleet to start practicing in one click, even when you're offline`,
      actions: html`<button class="btn btn-secondary btn-sm" type="button" data-install>Install</button><button class="btn btn-ghost btn-sm" type="button" data-install-no>Not now</button>`,
    });
    el?.querySelector("[data-install]")?.addEventListener("click", () => (install(), hideBanner("install")));
    el?.querySelector("[data-install-no]")?.addEventListener("click", () => (hideBanner("install"), dismiss("install", 30)));
  }
}

function dismiss(id: string, days = 3650): void {
  try {
    localStorage.setItem(`myleet:banner:${id}`, String(Date.now() + days * 86_400_000));
  } catch {
    // Not remembered.
  }
}

function errorState(err: unknown): void {
  const main = $("[data-today-main]");
  const aside = $("[data-today-aside]");
  const offline = !navigator.onLine;
  render(
    main,
    html`<div class="greet"><h1>${greeting(new Date(), cachedMe()?.user.display_name?.trim().split(/\s+/)[0] || null, false)}</h1></div>
    <div style="margin-top:var(--space-8)">${errorPanel("We couldn't load your problems", `The problem list didn't download (${offline ? "you're offline and it isn't cached yet" : err instanceof Error ? err.message : "network error"}). Your progress is safe on this device. Try again, or open a problem you've already practiced, since those work offline`)}</div>`,
  );
  main?.removeAttribute("aria-busy");
  render(aside, html``);
  main?.querySelector("[data-retry]")?.addEventListener("click", () => void init());
}

/** Warms Pyodide into the service worker's cache while the learner reads Today. */
function prefetchPython(): void {
  const conn = (navigator as { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
  if (!navigator.onLine || !navigator.serviceWorker?.controller || conn?.saveData || /2g/.test(conn?.effectiveType ?? "")) return;
  const idle = window.requestIdleCallback ?? ((fn: () => void) => setTimeout(fn, 3000));
  idle(() => {
    void import("../lib/runner").then(({ PYODIDE_URL }) => {
      for (const f of ["pyodide.mjs", "pyodide.asm.wasm", "python_stdlib.zip", "pyodide-lock.json"])
        void fetch(`${PYODIDE_URL}${f}`, { mode: "cors" }).catch(() => undefined);
    });
  });
}

async function init(): Promise<void> {
  if (!$("[data-today]")) return;
  try {
    ctx = await load();
    paint(ctx);
    arrive($("[data-today]"));
    prefetchPython();
  } catch (e) {
    errorState(e);
  }
}

async function refresh(): Promise<void> {
  if (!$("[data-today]") || !ctx) return;
  ctx = { ...ctx, ...viewEvents(ctx.t, ctx.cat, await readEvents()), now: new Date() };
  paint(ctx);
}

function skip(id: string): void {
  const list = readSkipped();
  writeSkipped([...list, id]);
  void refresh();
  const title = ctx ? (meta(ctx.cat, id)?.title ?? id) : id;
  toast(`Skipped ${title} for today`, {
    ms: 8000,
    action: {
      label: "Undo",
      run: () => {
        writeSkipped(readSkipped().filter((x) => x !== id));
        void refresh();
      },
    },
  });
}

function moveKbd(d: number): void {
  const rows = [...document.querySelectorAll<HTMLAnchorElement>("[data-today-main] .qrow:not(.done-row)")];
  if (!rows.length) return;
  const i = rows.findIndex((r) => r.classList.contains("is-kbd"));
  rows[i]?.classList.remove("is-kbd");
  const next = rows[i < 0 ? (d > 0 ? 0 : rows.length - 1) : Math.max(0, Math.min(rows.length - 1, i + d))];
  next?.classList.add("is-kbd");
  next?.focus({ preventScroll: false });
}

document.addEventListener("click", async (e) => {
  if (!$("[data-today]")) return;
  const t = e.target as Element;
  // Signed in, skipping is recorded so the diagnostic counts as done everywhere; a guest just browses.
  if (ctx && signedIn() && t.closest("[data-skip-placement]")) {
    e.preventDefault();
    await appendEvent(ctx.t.placementSkip());
    const first = moduleOneStart(ctx.cat.catalog);
    void navigate(first ? problemHref(first) : ROUTES.today);
    return;
  }
  const begin = t.closest<HTMLElement>("[data-drill-start]");
  if (ctx && begin?.dataset.drillStart) {
    let href: string | null = null;
    try {
      const d = await startDrill(ctx.t, begin.dataset.drillStart);
      href = d && drillNextHref(d);
    } catch {
      toast("We couldn't start the drill. Please try again");
    }
    if (href) void navigate(href);
    else void refresh();
    return;
  }
  const stop = t.closest<HTMLElement>("[data-drill-stop]");
  if (ctx && stop?.dataset.drillStop) {
    try {
      await stopDrill(ctx.t, stop.dataset.drillStop);
      toast("Drill stopped. Every attempt you made still counts toward your skills");
    } catch {
      toast("We couldn't stop the drill. Please try again");
    }
    void refresh();
    return;
  }
  const more = t.closest<HTMLButtonElement>("[data-greet-more]");
  if (more) {
    const open = more.getAttribute("aria-expanded") !== "true";
    more.setAttribute("aria-expanded", String(open));
    more.textContent = open ? "Show less" : "Read more";
    more.closest(".greet")?.classList.toggle("is-open", open);
    return;
  }
  if (t.closest("[data-setup-hide]")) {
    const was = readPrefs().setupHidden;
    updatePrefs({ setupHidden: [...was, "card"] });
    toast("Checklist hidden. You can still change your role and goals in Settings", { action: { label: "Undo", run: () => updatePrefs({ setupHidden: was }) } });
    return;
  }
  const skipBtn = t.closest<HTMLElement>("[data-skip]");
  const budgetBtn = t.closest<HTMLElement>("[data-budget]");
  const spread = t.closest<HTMLElement>("[data-note-act='spread']");
  if (spread && ctx?.plan) {
    const s = spreadDays(ctx.plan, readPrefs().plan, Number(spread.dataset.value));
    const was = readPrefs().plan.dayMinutes;
    if (s) {
      // The note goes once acted on; otherwise each click stacks the minutes again.
      const note = { kind: "catch_up" as PlanNote["kind"], title: spread.closest<HTMLElement>("[data-note]")?.dataset.noteTitle ?? "" };
      dismissNote(note);
      updatePrefs({ plan: { dayMinutes: s.dayMinutes } });
      toast(`Added ${formatMinutes(s.each)} to each of the next ${s.count === 1 ? "day" : `${s.count} days`}`, { action: { label: "Undo", run: () => { restoreNote(note); updatePrefs({ plan: { dayMinutes: was } }); void refresh(); } } });
    }
    void refresh();
    return;
  }
  if (t.closest("[data-note-dismiss]")) {
    if (shownNote) dismissNote(shownNote);
    void refresh();
    return;
  }
  if (skipBtn?.dataset.skip) skip(skipBtn.dataset.skip);
  else if (budgetBtn) {
    const b = budgetBtn.dataset.budget as Budget;
    writeBudget(b);
    if (ctx?.plan) {
      // The plan holds today's time, so Plan's day shows the same change.
      const day = localDay();
      const rest = readPrefs().plan.dayMinutes.filter((d) => d.date !== day);
      const m = PLAN_BUDGET_MIN[b];
      updatePrefs({ plan: { dayMinutes: m ? [...rest, { date: day, minutes: m }] : rest } });
    }
    void refresh();
  } else if (t.closest("[data-remove-date]")) {
    dropPastInterviews();
    void refresh();
  } else if (ctx && t.closest("[data-checkin-start]")) {
    const through = Number((t.closest("[data-checkin-start]") as HTMLElement).dataset.checkinStart);
    const ids = ctx.t.checkpointPick(ctx.events, through, Date.now() % 1_000_000);
    writeCheckin({ through, ids, since: Date.now() });
    void refresh();
  } else if (ctx && t.closest("[data-checkin-snooze]")) {
    const through = Number((t.closest("[data-checkin-snooze]") as HTMLElement).dataset.checkinSnooze);
    await appendEvent(ctx.t.checkpointSnooze(through));
    void refresh();
  } else if (t.closest("[data-checkin-cancel]")) {
    writeCheckin(null);
    void refresh();
  } else if (ctx && t.closest("[data-checkin-finish]")) {
    const active = readCheckin();
    if (!active) return;
    const results = checkpointResults(runProgress(parseEvents(ctx.events), active.ids, "checkpoint", active.since));
    await appendEvent(ctx.t.checkpointDone(active.through, results));
    writeCheckin(null);
    const clean = results.filter((r) => r.passed && !r.hints).length;
    await refresh();
    const weak = ctx.t.checkpoint(ctx.events).weak_modules.map((id) => ctx?.cat.catalog.modules.find((m) => m.id === id)?.title).filter(Boolean);
    toast(`Check-in saved. You solved ${clean} of ${results.length} cleanly${weak.length ? `, and ${weak[0]} comes first in your new problems` : ""}`);
  }
});

document.addEventListener("keydown", (e) => {
  if (!$("[data-today]") || e.metaKey || e.ctrlKey || e.altKey || document.querySelector("dialog[open]")) return;
  const a = document.activeElement as HTMLElement | null;
  if (a && (/^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) || a.isContentEditable)) return;
  if (e.key === "s") {
    const start = $<HTMLAnchorElement>("[data-start]");
    if (start) (e.preventDefault(), void navigate(start.href));
  } else if (e.key === "x") {
    const s = $("[data-skip]");
    if (s?.dataset.skip) (e.preventDefault(), skip(s.dataset.skip));
  } else if (e.key === "j" || e.key === "k") {
    e.preventDefault();
    moveKbd(e.key === "j" ? 1 : -1);
  }
});

/** Today's mock session from the plan, with whether a mock was finished today. */
function todaysMock(): { s: PlanSession; done: MockResultLite | null } | null {
  const s = ctx?.plan?.days[0]?.sessions.find((x) => x.items.some((i) => i.kind === "mock"));
  if (!ctx || !s) return null;
  const today = localDay(new Date());
  const m = readHistory().find((r) => localDay(new Date(r.end)) === today);
  return { s, done: m ? { solved: m.problems.filter((p) => p.green).length, total: m.problems.length } : null };
}
type MockResultLite = { solved: number; total: number };

function paintMock(): void {
  const el = $("[data-mock-card]");
  const m = todaysMock();
  if (!el) return;
  if (!m) return void render(el, html``);
  const { s, done } = m;
  const st = mockState(Date.now(), s.start_ms, s.end_ms, done !== null);
  const at = new Date(s.start_ms).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  const len = formatMinutes(s.minutes);
  if (st === "done") {
    return void render(el, html`<p class="plan-note" style="margin-block:var(--space-4)">Mock interview done. You solved ${done?.solved} of ${done?.total}</p>`);
  }
  const copy =
    st === "before"
      ? { h: `Mock interview today at ${at}`, p: `It takes about ${len}, so find a quiet spot` }
      : st === "now"
        ? { h: "Your mock interview starts now", p: `It was planned for ${at} and takes about ${len}. Good luck!` }
        : { h: "Today's mock interview is still waiting", p: `It was planned for ${at}, and you can still do it now` };
  const tomorrow = ctx?.plan?.days[1];
  render(
    el,
    html`<article class="l2" aria-live="polite" style="margin-block:var(--space-4)"><div><h2>${copy.h}</h2><p class="text-muted">${copy.p}</p></div>
      <div style="display:flex;gap:var(--space-2);flex-wrap:wrap"><a class="btn ${st === "now" ? "btn-primary" : "btn-secondary"}" href="${mockHref({ session: s.id, minutes: s.minutes, company: companySlugNow() ?? null })}">${st === "now" ? "Start mock" : "Start now"}</a>${
        st === "missed" ? html`<button class="btn btn-ghost" type="button" data-mock-move ${tomorrow && !tomorrow.rest ? "" : "disabled"}>Move to tomorrow</button>` : ""
      }</div></article>`,
  );
}

function moveMockTomorrow(): void {
  const c = ctx;
  const m = todaysMock();
  const d0 = c?.plan?.days[0];
  const d1 = c?.plan?.days[1];
  if (!c?.plan || !m || !d0 || !d1) return;
  const prev = readPrefs().plan.moves;
  updatePrefs({ plan: { moves: addMove(prev, moveFor(m.s, d0.date, d1.date, minuteOf(m.s.start_ms)), c.plan.start) } });
  toast("Your mock interview moved to tomorrow", { ms: 8000, action: { label: "Undo", run: () => updatePrefs({ plan: { moves: prev } }) } });
}

document.addEventListener("click", (e) => {
  if ((e.target as HTMLElement).closest("[data-mock-move]")) moveMockTomorrow();
});
setInterval(paintMock, 60_000);

document.addEventListener("astro:page-load", () => void init());
window.addEventListener("myleet:auth", () => void init());
for (const ev of ["myleet:synced", "myleet:progress", "myleet:prefs"]) addEventListener(ev, () => void refresh());
addEventListener("myleet:sync-failed", () => {
  pullWaitOver = true;
  void refresh();
});
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") paintMock();
  if (document.visibilityState === "visible" && ctx && localDay(ctx.now) !== localDay()) void refresh();
});
