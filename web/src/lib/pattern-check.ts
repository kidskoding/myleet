// Pattern checks on a module page: a few "which technique solves this?" questions, each
// from a different technique of the module, with the module's other techniques as the
// wrong options. Recognition inside one module is the hard part (fixed or variable window?
// boundary search or search on answer?), so the options never leave it. Each answer is one
// `pattern_check` line; crates/core skills.rs counts them and turns an open miss into a
// re-read of the technique's note. Everything here is pure.
import { rng } from "./diagnostic";
import type { TrainerApi } from "./trainer";
import type { Catalog, Module, ProblemMeta, Technique } from "./types";

export const CHECK_QUESTIONS = 3;
const MAX_OPTIONS = 4;

/** Techniques that group problems by difficulty or mix patterns, not by one pattern. */
const NOT_A_PATTERN = /^(hards and extensions|multi-pattern problems)$/i;

export interface CheckQuestion {
  problem: string;
  /** Module id, technique id and title of the answer. */
  module: string;
  technique: string;
  answer: string;
  /** Technique titles, the answer among them, in the order shown. */
  options: string[];
  /** In a mixed round, the module id of each option, since a title like "Fundamentals" needs it. */
  where?: string[];
}

export interface CheckAnswer {
  problem: string;
  module: string;
  answer: string;
  picked: string;
}

/** The techniques a check can ask about and offer as options. */
export const patternTechniques = (m: Module): Technique[] => m.techniques.filter((t) => t.problems.length > 0 && !NOT_A_PATTERN.test(t.title));

/** A module has a check when it has at least three pattern techniques to choose between. */
export const hasCheck = (m: Module): boolean => !m.bank && patternTechniques(m).length >= 3;

function shuffle<T>(xs: T[], r: () => number): T[] {
  const a = [...xs];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [a[i], a[j]] = [a[j] as T, a[i] as T];
  }
  return a;
}

// Word stems: "reverse" and "reversal" both read "reve", "HashMap" and "Hashing" "hash".
const stems = (s: string): Set<string> => new Set((s.toLowerCase().match(/[a-z]{4,}/g) ?? []).map((w) => w.slice(0, 4)));

/**
 * A title gives the answer away when it shares a word with the answer that the other
 * options don't all share: "Merge k Sorted Lists" for K-way merge, but not "Search Insert
 * Position" when every binary search option says "search".
 */
export function giveaway(title: string, answer: string, options: string[]): boolean {
  const t = stems(title);
  const everywhere = options.map(stems).reduce((a, b) => new Set([...a].filter((x) => b.has(x))));
  return [...stems(answer)].some((w) => t.has(w) && !everywhere.has(w));
}

const leetcode = (p: ProblemMeta) => /leetcode\.com\/problems\//.test(p.url);

export interface CheckOptions {
  seed: number;
  /** Started problems are asked last: recognising one you've solved proves less. */
  started?: (id: string) => boolean;
  /** A technique id to ask about first, such as the one a re-read sent the learner back from. */
  focus?: string | null;
  count?: number;
}

/** A problem from `t` to ask about: easy and medium LeetCode problems first, since their statements load, and unstarted before started. */
function pickProblem(c: Catalog, t: Technique, options: string[], r: () => number, started?: (id: string) => boolean): ProblemMeta | undefined {
  const pool = t.problems.map((i) => c.problems[i]).filter((p): p is ProblemMeta => !!p && !giveaway(p.title, t.title, options));
  const rank = (p: ProblemMeta) => (p.difficulty === "hard" ? 2 : 0) + (leetcode(p) ? 0 : 4) + (started?.(p.id) ? 1 : 0);
  const best = Math.min(...pool.map(rank));
  const top = pool.filter((p) => rank(p) === best);
  return top[Math.floor(r() * top.length)];
}

/** The same seed always gives the same questions, options and order. */
export function checkQuestions(c: Catalog, moduleId: string, o: CheckOptions): CheckQuestion[] {
  const m = c.modules.find((x) => x.id === moduleId);
  if (!m || !hasCheck(m)) return [];
  const r = rng(o.seed);
  const techs = patternTechniques(m);
  const titles = techs.map((t) => t.title);
  let order = shuffle(techs, r);
  const f = order.findIndex((t) => t.id === o.focus);
  if (f > 0) order = [order[f] as Technique, ...order.slice(0, f), ...order.slice(f + 1)];
  const out: CheckQuestion[] = [];
  for (const t of order) {
    if (out.length >= (o.count ?? CHECK_QUESTIONS)) break;
    const wrong = shuffle(titles.filter((x) => x !== t.title), r).slice(0, MAX_OPTIONS - 1);
    const options = shuffle([t.title, ...wrong], r);
    const p = pickProblem(c, t, options, r, o.started);
    if (p) out.push({ problem: p.id, module: m.id, technique: t.id, answer: t.title, options });
  }
  return out;
}

// Mixed rounds: the interview never says which module a problem comes from, so these draw
// from every module the learner has started and offer techniques from across them.

export const MIXED_QUESTIONS = 5;
/** The last module is mixed practice: its problems chain patterns, so none has one answer. */
const MIXED_MODULE = "mixed_interview_practice";

/** Modules a mixed round can draw from, of those in `ids`, in book order. */
export function mixedModules(c: Catalog, ids: Iterable<string>): Module[] {
  const want = new Set(ids);
  return c.modules.filter((m) => want.has(m.id) && !m.bank && m.id !== MIXED_MODULE && patternTechniques(m).length > 0);
}

/** A mixed round needs two modules to mix and four techniques to fill the options. */
export function hasMixed(c: Catalog, ids: Iterable<string>): boolean {
  const ms = mixedModules(c, ids);
  return ms.length >= 2 && ms.reduce((n, m) => n + patternTechniques(m).length, 0) >= MAX_OPTIONS;
}

// "Traversal" and "Traversals" can't both be options: a learner can't tell them apart.
const same = (a: string, b: string) => a.toLowerCase().replace(/s$/, "") === b.toLowerCase().replace(/s$/, "");

export interface MixedOptions {
  seed: number;
  /** Module ids to draw from: the ones the learner has started. */
  modules: Iterable<string>;
  started?: (id: string) => boolean;
  count?: number;
}

/**
 * A round across modules: each question from a different module while they last, with one
 * wrong option from the answer's own module (the near miss) and the rest from others.
 */
export function mixedQuestions(c: Catalog, o: MixedOptions): CheckQuestion[] {
  if (!hasMixed(c, o.modules)) return [];
  const r = rng(o.seed);
  const ms = mixedModules(c, o.modules);
  const all = ms.flatMap((m) => patternTechniques(m).map((t) => ({ m, t })));
  const count = o.count ?? MIXED_QUESTIONS;
  const used = new Set<string>();
  const out: CheckQuestion[] = [];
  let order: Module[] = [];
  for (let tries = 0; out.length < count && tries < count * 4; tries++) {
    if (!order.length) order = shuffle(ms, r);
    const m = order.shift() as Module;
    const t = shuffle(patternTechniques(m), r).find((x) => !used.has(`${m.id}/${x.id}`));
    if (!t) continue;
    const near = shuffle(patternTechniques(m).filter((x) => x.id !== t.id && !same(x.title, t.title)), r).slice(0, 1).map((x) => ({ m, t: x }));
    const picks = [{ m, t }, ...near];
    for (const x of shuffle(all.filter((x) => x.m.id !== m.id), r)) {
      if (picks.length >= MAX_OPTIONS) break;
      if (!picks.some((y) => same(y.t.title, x.t.title))) picks.push(x);
    }
    // With few modules started, the answer's own module fills the rest.
    for (const x of shuffle(all, r)) {
      if (picks.length >= MAX_OPTIONS) break;
      if (!picks.some((y) => same(y.t.title, x.t.title))) picks.push(x);
    }
    const shown = shuffle(picks, r);
    const options = shown.map((x) => x.t.title);
    const p = pickProblem(c, t, options, r, o.started);
    if (!p || out.some((q) => q.problem === p.id)) continue;
    used.add(`${m.id}/${t.id}`);
    out.push({ problem: p.id, module: m.id, technique: t.id, answer: t.title, options, where: shown.map((x) => x.m.id) });
  }
  return out;
}

/** "You spotted 2 of 3" and friends, for the end of a round. */
export function roundLine(answers: CheckAnswer[]): string {
  const n = answers.length;
  const k = answers.filter((a) => a.picked === a.answer).length;
  if (k === n) return n === 1 ? "You spotted the pattern" : `You spotted all ${n} patterns`;
  if (k === 0) return n === 1 ? "You didn't spot this one yet" : `You missed all ${n} this time`;
  return `You spotted ${k} of ${n}`;
}

/** The `pattern_check` line for one answer; `picked` is the technique title chosen. */
export function checkEvent(t: TrainerApi, q: CheckQuestion, picked: string, now?: number): string {
  const result = picked === q.answer ? "right" : "missed";
  return t.eventLine({ kind: "pattern_check", problem: q.problem, attempt: "", mode: "practice", data: { result, picked }, ...(now === undefined ? {} : { now }) });
}
