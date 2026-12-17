// What the Skills page says about the diagnostic: one read per topic it measured (strong,
// spotted, shaky or start here), what the learner did on it, how much they have practiced
// the pattern since, and one next step. The diagnostic's own results only live in the
// browser that took it, so everything here comes from events.jsonl, which syncs.
import { attempts, type Ev } from "./attempts";
import { findingText, topicById, TOPICS, topicProblems, type Finding, type Grade, type Topic } from "./diagnostic";
import { midSentence } from "./schedule";
import { noteHref, problemHref } from "./routes";
import type { Catalog, Difficulty, Item, Level, Plan, ProblemMeta, Skill } from "./types";

/** Past this many days, practice says more than the diagnostic, so a full page leaves it out. */
export const DIAGNOSTIC_DAYS = 42;

export const LEVEL_ORDER: Level[] = ["start here", "shaky", "spotted", "strong"];

/** The map's line for a module the learner hasn't started but the diagnostic covered. */
export const UNSTARTED_PLACED: Record<Level, string> = {
  strong: "You haven't started it yet, though it was strong on your diagnostic",
  spotted: "You haven't started it yet, but you spotted it on your diagnostic",
  shaky: "You haven't started it yet, and it was shaky on your diagnostic",
  "start here": "You haven't started it yet, and your diagnostic says to start here",
};

export interface DiagnosticStep {
  kind: "note" | "problem";
  href: string;
  title: string;
  reason: string;
  minutes: number;
  /** The plan day that already holds this problem. */
  planned: string | null;
  problem: string | null;
}

export interface TopicRead {
  /** The topic as the diagnostic asked it; older runs may name a topic this list no longer has. */
  topic: Topic;
  level: Level;
  problem: string;
  problemTitle: string;
  finding: Finding;
  text: string;
  /** Practice attempts on the topic's problems after the diagnostic, and how many went cleanly. */
  since: { attempts: number; clean: number };
  step: DiagnosticStep | null;
}

export interface DiagnosticRead {
  /** When the diagnostic finished. */
  at: number;
  topics: TopicRead[];
}

/** Modes the core leaves out of practice history; anything else, older blank modes too, counts. */
const NOT_PRACTICE = new Set(["placement", "checkpoint", "leetcode"]);
const OUTCOME_GRADE: Record<string, Grade> = { clean: "clean", spotted: "clean", hinted: "hinted", failed: "failed", skipped: "skipped" };

/** The diagnostic topic a result row names, or a stand-in built from its module for older runs. */
export function topicOfItem(it: Pick<Item, "topic" | "module">): Topic {
  const known = topicById(it.topic) ?? TOPICS.find((t) => t.label.toLowerCase().replace(/[:,]/g, "") === it.topic);
  if (known) return known;
  const label = it.topic.charAt(0).toUpperCase() + it.topic.slice(1);
  return { id: it.topic, label, module: it.module, techniques: [], confusions: [] };
}

/** True when the topic's pattern covers this technique. */
export const covers = (t: Topic, module: string, technique: string): boolean => t.module === module && (!t.techniques.length || t.techniques.includes(technique));

/** Coded or answered, from the placement attempts between the previous diagnostic and this one. */
export function findingOf(it: Pick<Item, "problem" | "outcome">, evs: Ev[], from: number, to: number): Finding {
  const grade = OUTCOME_GRADE[it.outcome] ?? "failed";
  if (it.outcome === "spotted") return { source: "answered", grade };
  const coded = attempts(evs)
    .filter((a) => a.mode === "placement" && a.problem === it.problem && a.start >= from && a.start <= to)
    .sort((a, b) => (b.end ?? b.start) - (a.end ?? a.start))[0];
  if (!coded) return { source: "answered", grade };
  const mins = coded.passed && coded.elapsedMs !== null ? Math.max(1, Math.round(coded.elapsedMs / 60_000)) : null;
  return { source: "coded", grade, mins };
}

function plannedIn(plan: Plan | null, ids: Set<string>): { problem: string; date: string } | null {
  for (const d of plan?.days ?? []) {
    for (const s of d.sessions) {
      const hit = s.items.find((i) => i.problem && ids.has(i.problem));
      if (hit?.problem) return { problem: hit.problem, date: d.date };
    }
  }
  return null;
}

const LEVELS: Difficulty[] = ["easy", "medium", "hard"];

/** The first problem at `want` the learner hasn't tried, else the nearest level below, then above. */
function untried(c: Catalog, t: Topic, want: Difficulty, tried: Set<string>): ProblemMeta | null {
  const i = LEVELS.indexOf(want);
  for (const level of [...LEVELS.slice(0, i + 1).reverse(), ...LEVELS.slice(i + 1)]) {
    const p = topicProblems(c, t, [level]).find((x) => !tried.has(x.id));
    if (p) return p;
  }
  return null;
}

const mins = (p: ProblemMeta) => Math.max(1, Math.round(p.time_target_secs / 60));

function problemStep(p: ProblemMeta, reason: string, planned: string | null): DiagnosticStep {
  return { kind: "problem", href: `${problemHref(p.id)}?from=skills`, title: p.title, reason, minutes: mins(p), planned, problem: p.id };
}

/** Where to go next on a topic: the plan's own pick when it has one, else a step that fits the read. */
export function stepFor(c: Catalog, t: Topic, level: Level, diagProblem: string, practiced: number, tried: Set<string>, plan: Plan | null): DiagnosticStep | null {
  const pool = topicProblems(c, t, LEVELS);
  const inPlan = plannedIn(plan, new Set(pool.map((p) => p.id)));
  const byId = new Map(pool.map((p) => [p.id, p]));
  const planned = inPlan ? byId.get(inPlan.problem) : undefined;
  if (inPlan && planned) return problemStep(planned, "", inPlan.date);
  const skip = new Set([...tried, diagProblem]);
  if (level === "start here" && !practiced) {
    const m = c.modules.find((x) => x.id === t.module && !x.bank);
    const tech = m?.techniques.find((x) => (!t.techniques.length || t.techniques.includes(x.id)) && x.note) ?? m?.techniques.find((x) => x.note);
    if (tech?.note) return { kind: "note", href: noteHref(tech.note), title: `Read the ${midSentence(tech.title)} note`, reason: "Learn the idea first, then code an easy one", minutes: 10, planned: null, problem: null };
  }
  const diag = c.problems.find((p) => p.id === diagProblem);
  const harder: Difficulty = diag?.difficulty === "easy" ? "medium" : "hard";
  const [want, reason]: [Difficulty, string] =
    level === "strong"
      ? [harder, "Try a harder one to see how far the pattern goes"]
      : level === "spotted"
        ? ["medium", "You named the pattern, so code one to show you can build it"]
        : ["easy", "Start with an easy one to make the pattern steady"];
  const p = untried(c, t, want, skip);
  if (!p) return null;
  return problemStep(p, p.difficulty === want ? reason : "One you haven't tried yet, to keep building the pattern", null);
}

/**
 * Finished practice attempts on `ids` that started after `at`, the way the core counts them:
 * a pass, a give-up, or leaving after running the tests. Clean is a pass with no help in time.
 */
export function practiceSince(evs: Ev[], ids: Set<string>, at: number, targetSecs: (id: string) => number): { attempts: number; clean: number } {
  const by = new Map<string, { problem: string; start: number; passed: boolean; gaveUp: boolean; left: boolean; ran: boolean; helped: boolean; ms: number | null }>();
  for (const e of evs) {
    if (!e.attempt || !ids.has(e.problem) || NOT_PRACTICE.has(e.mode)) continue;
    let a = by.get(e.attempt);
    if (!a) {
      if (e.t <= at) continue;
      a = { problem: e.problem, start: e.t, passed: false, gaveUp: false, left: false, ran: false, helped: false, ms: null };
      by.set(e.attempt, a);
    }
    if (a.passed) continue;
    if (e.kind === "passed") {
      a.passed = true;
      const ms = Number(e.data.elapsed_ms);
      a.ms = Number.isFinite(ms) && e.data.elapsed_ms !== undefined ? ms : e.t - a.start;
    } else if (e.kind === "gave_up") a.gaveUp = true;
    else if (e.kind === "left") a.left = true;
    else if (e.kind === "test_run") a.ran = true;
    else if (e.kind === "hint_revealed" || e.kind === "solution_peeked" || e.kind === "timer_restarted") a.helped = true;
  }
  const done = [...by.values()].filter((a) => a.passed || a.gaveUp || (a.left && a.ran));
  const clean = done.filter((a) => a.passed && !a.helped && a.ms !== null && a.ms < targetSecs(a.problem) * 1000).length;
  return { attempts: done.length, clean };
}

/** "You've practiced it 3 times since, with 2 clean passes", or "" before any practice. */
export function sinceText(n: { attempts: number; clean: number }): string {
  if (!n.attempts) return "";
  if (n.attempts === 1) return `You've practiced it once since, ${n.clean ? "and it went cleanly" : "without a clean pass yet"}`;
  const times = n.attempts === 2 ? "twice" : `${n.attempts} times`;
  return `You've practiced it ${times} since, with ${n.clean ? `${n.clean} clean pass${n.clean === 1 ? "" : "es"}` : "no clean pass yet"}`;
}

/** The latest finished diagnostic as the Skills page shows it, or null when there is none to show. */
export function diagnosticRead(c: Catalog, items: Item[] | null | undefined, evs: Ev[], plan: Plan | null): DiagnosticRead | null {
  if (!items?.length) return null;
  const done = evs.filter((e) => e.kind === "placement_done").map((e) => e.t);
  const at = done.at(-1);
  if (at === undefined) return null;
  const from = done.at(-2) ?? 0;
  const runs = attempts(evs);
  const tried = new Set(runs.filter((a) => a.mode !== "placement" && a.mode !== "checkpoint").map((a) => a.problem));
  const titles = new Map(c.problems.map((p) => [p.id, p]));
  const topics = items.map((it): TopicRead => {
    const topic = topicOfItem(it);
    const ids = new Set(topicProblems(c, topic, LEVELS).map((p) => p.id));
    const since = practiceSince(evs, ids, at, (id) => titles.get(id)?.time_target_secs ?? 0);
    const finding = findingOf(it, evs, from, at);
    return {
      topic,
      level: it.level,
      problem: it.problem,
      problemTitle: titles.get(it.problem)?.title ?? it.problem,
      finding,
      text: findingText(finding, topic.label),
      since,
      step: stepFor(c, topic, it.level, it.problem, since.attempts, tried, plan),
    };
  });
  topics.sort((a, b) => LEVEL_ORDER.indexOf(a.level) - LEVEL_ORDER.indexOf(b.level));
  return { at, topics };
}

/** Whether the page shows the read: always while practice is thin, otherwise only while it's recent. */
export function showRead(read: DiagnosticRead | null, thin: boolean, now: number): read is DiagnosticRead {
  return !!read && (thin || now - read.at <= DIAGNOSTIC_DAYS * 86_400_000);
}

/** The read for one technique, for the map and the technique detail. */
export const readFor = (read: DiagnosticRead | null, s: Pick<Skill, "module" | "technique">): TopicRead | undefined =>
  read?.topics.find((t) => covers(t.topic, s.module, s.technique));

/** The read for a module row on the map: the first topic the diagnostic asked in that module. */
export const readForModule = (read: DiagnosticRead | null, module: string): TopicRead | undefined => read?.topics.find((t) => t.topic.module === module);
