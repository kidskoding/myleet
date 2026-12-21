// The workspace's personalization slots (components/workspace mount options): the reason
// line under the title and "What this changes" in the result sheet.
import { attempts, doneToday, parseEvents } from "../attempts";
import { signedIn } from "../account";
import { companySlug, loadCatalog } from "../catalog";
import { wrapUp } from "../coach";
import { daysUntil } from "../plan";
import { nextInterview, planSettings, readPrefs } from "../prefs";
import { planDayHref, problemHref, ROUTES, skillHref } from "../routes";
import { missLink, type LearnLink } from "../learn-links";
import { checkMissNote, EDGE, masteredLine, nextReason, planChange, resultNote, type ResultKind } from "../sheet-note";
import { addDays, localDay } from "../streak";
import { EXTRA_NEW_FOR_LONG_DAY, plannedToday, readBudget, readSkipped, UNSEEN } from "../today";
import type { TrainerApi } from "../trainer";
import type { Plan, TodayEntry } from "../types";
import { html, render } from "./html";
import { whatThisChanges } from "./personal";
import { companyMarks, type Marks } from "./emphasis";

interface Ctx {
  problem: string;
  events: string;
  trainer: TrainerApi;
}

/** The plan's reason for this problem, or Today's reason line. The bar's own tag already says Review, New or Practice. */
export function renderReason(el: HTMLElement, c: Ctx): void {
  try {
    const plan = c.trainer.plan(c.events, planSettings());
    const item = plan.days.flatMap((d) => d.sessions).flatMap((s) => s.items).find((i) => i.problem === c.problem);
    if (item) {
      render(el, html`${item.reason.replace(/\.$/, "")}`);
      el.title = item.reason;
      return;
    }
    const entry = c.trainer.today(c.events).find((e) => e.problem === c.problem);
    if (entry?.why) render(el, html`${entry.why.charAt(0).toUpperCase()}${entry.why.slice(1)}`);
  } catch {
    // The breadcrumb stays.
  }
}

/** "What this changes": the skill model before and after the attempt just recorded. */
export function renderChanges(el: HTMLElement, c: Ctx & { mastered?: boolean }): void {
  try {
    const last = attempts(parseEvents(c.events))
      .filter((a) => a.problem === c.problem && a.end !== null)
      .sort((a, b) => (a.end ?? 0) - (b.end ?? 0))
      .at(-1);
    if (!last) return;
    const fb = c.trainer.attemptFeedback(c.events, last.id);
    if (fb) render(el, whatThisChanges(fb, { href: skillHref(fb.module, fb.technique), mastered: !!c.mastered }));
  } catch {
    // The result sheet stands on its own.
  }
}

/** What the workspace knows about the attempt that just finished. */
export interface ResultAttempt {
  kind: ResultKind;
  passed: number;
  total: number;
  failing: string[];
  reviewDays: number;
  targetMins: number;
  /** A slow pass's expected and measured growth. */
  speed?: { expected: string; measured: string | null } | null;
  /** The run was an unseen check. */
  check?: boolean;
}

export interface ResultExtras {
  note: string | null;
  /** A passed unseen check that mastered its technique: `masteredLine`. */
  mastered: { title: string; line: string } | null;
  change: string | null;
  next: { href: string; title: string; reason: string } | null;
  /** Nothing is left today: the warm wrap-up, a way to see tomorrow, and one optional extra. */
  end: { text: string; tomorrowHref: string; extra: { href: string; title: string } | null } | null;
  /** Signed out: Next follows curriculum order and the sheet offers a free account. */
  guest: boolean;
  /** After a miss, the reading that fits its cause: the technique's note, or a guide section. */
  learn: LearnLink | null;
  /** Logos for the learner's companies, for the lines that name them. */
  marks: Marks;
}

/** The plan before the attempt is recorded, for the "what changed" diff. */
export function snapshotPlan(c: Ctx): Plan | null {
  try {
    return c.trainer.plan(c.events, planSettings());
  } catch {
    return null;
  }
}

/** Today's queue, the way Today builds it, minus what's done or skipped. With problems planned
 * for today, Today shows the plan's list in its order, so Next follows that list too. */
function queue(c: Ctx, now: Date, extraNew: number, doneIds: Set<string>, plan: Plan | null): TodayEntry[] {
  const skipped = new Set(readSkipped(now));
  const bonus = readBudget(now) === "120" ? EXTRA_NEW_FOR_LONG_DAY : 0;
  const entries = c.trainer.today(c.events, { newPerDay: readPrefs().newPerDay + bonus + extraNew });
  const keep = (id: string) => id !== c.problem && !doneIds.has(id) && !skipped.has(id);
  const planned = extraNew ? null : plannedToday(plan, localDay(now));
  if (planned) {
    const byId = new Map(entries.map((e) => [e.problem, e]));
    const states = c.trainer.states(c.events);
    return planned
      .filter((i) => keep(i.problem))
      .map((i) => byId.get(i.problem) ?? { problem: i.problem, index: 0, kind: i.kind, reason: null, overdue_days: 0, state: states[i.problem] ?? UNSEEN });
  }
  return entries.filter((e) => e.kind !== "practice" && keep(e.problem));
}

/** The personal pieces of the result sheet. Every piece is null when there's no data for it. */
export async function resultExtras(c: Ctx & { snapshot: Plan | null; attempt: ResultAttempt }): Promise<ResultExtras> {
  const now = new Date();
  const { catalog, byId } = await loadCatalog();
  const meta = byId.get(c.problem);
  const techTitle = (id: string) => {
    const m = byId.get(id);
    return m ? (catalog.modules[m.module]?.techniques[m.technique]?.title ?? null) : null;
  };
  const technique = techTitle(c.problem);
  const prefs = readPrefs().plan;
  const out: ResultExtras = { note: null, mastered: null, change: null, next: null, end: null, guest: false, learn: null, marks: companyMarks(catalog.playlists, [...prefs.companies, ...prefs.interviews.map((i) => i.company)]) };

  let plan: Plan | null = null;
  try {
    plan = c.trainer.plan(c.events, planSettings());
  } catch {
    // Plan-based lines stay out.
  }
  try {
    const all = attempts(parseEvents(c.events)).filter((a) => a.end !== null).sort((a, b) => (a.end ?? 0) - (b.end ?? 0));
    const last = all.filter((a) => a.problem === c.problem).at(-1);
    const fb = last ? c.trainer.attemptFeedback(c.events, last.id) : null;
    // Today's first attempt on this technique: its starting level tells a recovery from a level-up.
    const sameTech = (id: string) => { const m = byId.get(id); return !!m && !!meta && m.module === meta.module && m.technique === meta.technique; };
    const first = all.find((a) => localDay(new Date(a.start)) === localDay(now) && sameTech(a.problem));
    const dayStart = first && first.id !== last?.id ? c.trainer.attemptFeedback(c.events, first.id) : fb;
    const skill = fb ? c.trainer.skills(c.events, planSettings()).techniques.find((s) => s.module === fb.module && s.technique === fb.technique) : null;
    const history = skill?.history ?? [];
    const today = localDay(now);
    const item = plan?.days.flatMap((d) => d.sessions).flatMap((s) => s.items).find((i) => i.problem === c.problem);
    let company = item?.chips?.map((x) => /^(.+) leans on /.exec(x.text)?.[1]).find(Boolean) ?? null;
    let daysLeft = plan?.interview_date ? daysUntil(plan.interview_date, today) : null;
    // A slow pass names the learner's next interview, since that's where the faster version gets asked for.
    if (c.attempt.kind === "slow" && !company) {
      const titleOf = (slug: string | null | undefined) => (slug ? catalog.playlists.find((p) => companySlug(p.id) === slug)?.title : undefined);
      const next = nextInterview(prefs.interviews, today);
      const booked = next && next.date >= today ? titleOf(next.company) : undefined;
      company = booked ?? titleOf(prefs.companies[0]) ?? null;
      daysLeft = booked && next ? daysUntil(next.date, today) : null;
    }
    const edge = [...history].reverse().find((h) => h.cause === "edge_cases" && h.problem !== c.problem && h.date >= addDays(today, -14));
    // A run that never finished has no counts; the attempt's failure log says what stopped it.
    const stopLog = c.attempt.total || !last ? undefined : parseEvents(c.events).filter((e) => e.kind === "tests_failed" && e.attempt === last.id).map((e) => e.data.tests ?? "").reverse().find((t) => /:(slow|hang)\b/.test(t));
    const stopped = stopLog ? (/:slow\b/.test(stopLog) ? "slow" : "hang") : null;
    out.note = resultNote({
      ...c.attempt,
      // Test names often start with the function name (test_two_sum_empty); that's not the case.
      failing: c.attempt.passed ? c.attempt.failing.map((t) => t.replace(c.problem.replace(/-/g, "_"), "")) : [],
      technique,
      cleanThisWeek: history.filter((h) => h.mark === "clean" && h.date >= addDays(today, -6)).length,
      levelAfter: fb?.after ?? null,
      levelBefore: fb?.before ?? null,
      levelToday: dayStart?.before ?? null,
      guest: !signedIn(),
      attempts: skill?.evidence.attempts ?? 0,
      priorEdge: edge ? { title: edge.title, date: edge.date } : null,
      company,
      daysLeft,
      stopped,
      now,
    });
    if (c.attempt.check && c.attempt.kind === "miss") out.note = checkMissNote();
    // shortcut: `mastering` is null inside interview prep, so the moment shows only outside it; read it from skills when that matters.
    const won = c.attempt.check && c.attempt.kind === "clean" ? plan?.mastering?.mastered.find((m) => m.checked_with === c.problem) : undefined;
    if (won) out.mastered = masteredLine(won, catalog.playlists);
    if (signedIn()) out.change = planChange(c.snapshot, plan, technique);
    if (c.attempt.kind === "miss" && meta) {
      const notePath = catalog.modules[meta.module]?.techniques[meta.technique]?.note ?? null;
      const cause = [...history].reverse().find((h) => h.problem === c.problem)?.cause ?? null;
      // Most tests passing and every failure an edge case reads as an edge-case miss, not the approach.
      const edgy = c.attempt.total > 0 && c.attempt.passed * 2 >= c.attempt.total && c.attempt.failing.length > 0 && c.attempt.failing.every((n) => EDGE.test(n));
      out.learn = missLink(cause, notePath && technique ? { path: notePath, technique } : null, edgy);
    }
  } catch {
    // The sheet keeps its plain copy.
  }

  if (!signedIn()) {
    const i = catalog.problems.findIndex((p) => p.id === c.problem);
    const after = i >= 0 ? catalog.problems[i + 1] : undefined;
    out.guest = true;
    if (after) out.next = { href: problemHref(after.id), title: after.title, reason: "It's the next problem in the curriculum, right after this one" };
    return out;
  }
  const evs = parseEvents(c.events);
  const done = doneToday(evs, (id) => byId.get(id)?.time_target_secs ?? 0, now);
  const doneIds = new Set(done.map((d) => d.problem));
  const weak = new Set<string>();
  try {
    for (const s of c.trainer.skills(c.events, planSettings()).techniques) if (s.weak_spot) weak.add(s.technique_title);
  } catch {
    // No weak-spot line.
  }
  const next = queue(c, now, 0, doneIds, plan)[0];
  const nm = next ? byId.get(next.problem) : undefined;
  if (next && nm) {
    const nTech = techTitle(next.problem);
    out.next = {
      href: problemHref(next.problem),
      title: nm.title,
      reason: nextReason({
        title: nm.title,
        kind: next.kind,
        technique: nTech,
        difficulty: nm.difficulty,
        overdueDays: next.overdue_days,
        started: next.state.attempts > 0,
        weak: !!nTech && weak.has(nTech),
        currentTechnique: technique,
        currentDifficulty: meta?.difficulty ?? "",
      }),
    };
    return out;
  }
  const extra = queue(c, now, 1, doneIds, plan).find((e) => e.kind === "new");
  const em = extra ? byId.get(extra.problem) : undefined;
  const clean = done.filter((d) => d.finish === "clean").length;
  const minutes = done.reduce((n, d) => n + (d.elapsedMs ?? 0), 0) / 60_000;
  out.end = {
    text: wrapUp({ clean, total: done.length, minutes }),
    tomorrowHref: plan?.days[1] ? planDayHref(plan.days[1].date) : ROUTES.plan,
    extra: extra && em ? { href: problemHref(extra.problem), title: em.title } : null,
  };
  return out;
}
