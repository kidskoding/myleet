// The public diagnostic (/diagnostic): about eight "which pattern fits?" questions built
// from real catalog problems, then two or three coding problems in the workspace chosen
// from the weakest answers. Everything here is pure; the page script keeps the state in
// localStorage and writes one `placement_done` line at the end (the core reads it).
import type { ItemProgress } from "./attempts";
import { midSentence } from "./schedule";
import type { Catalog, Difficulty, PlacementResult, Playlist, ProblemMeta } from "./types";

export interface Topic {
  id: string;
  /** The answer as the learner reads it. */
  label: string;
  module: string;
  /** Technique ids that teach this pattern; empty means the whole module. */
  techniques: string[];
  /** Titles that name the answer outright, so the question would be free. */
  giveaway?: RegExp;
  /** Labels a learner plausibly confuses with this one, most likely first. */
  confusions: string[];
  /** The pattern as a noun before "problem" or "pattern": "an interval problem". */
  noun: string;
  /** What solves these problems, as a noun phrase after "this one needs". */
  fits?: string;
}

const GREEDY = "Greedy";
const BACKTRACKING = "Backtracking";
const SORTING = "Sort first";
const PREFIX = "Prefix sums";

export const TOPICS: Topic[] = [
  { id: "hashing", label: "Hash map or set", module: "arrays_and_hashing", techniques: ["hashing"], giveaway: /hash/i, confusions: ["Two pointers", SORTING, "Sliding window", PREFIX], noun: "hash map", fits: "a hash map or set that remembers what you've already seen" },
  { id: "two-pointers", label: "Two pointers", module: "two_pointers", techniques: [], giveaway: /pointer/i, confusions: ["Hash map or set", "Sliding window", "Binary search", SORTING], noun: "two-pointer", fits: "two indexes walking through the input together" },
  { id: "sliding-window", label: "Sliding window", module: "sliding_window", techniques: [], giveaway: /window/i, confusions: ["Two pointers", PREFIX, "Hash map or set", "Dynamic programming"], noun: "sliding window", fits: "a window that slides along, adding on one end and dropping from the other" },
  { id: "binary-search", label: "Binary search", module: "binary_search", techniques: [], giveaway: /binary search|search/i, confusions: ["Two pointers", SORTING, GREEDY, "Heap"], noun: "binary search", fits: "binary search, halving the range at each step" },
  { id: "trees", label: "Tree DFS or BFS", module: "trees", techniques: [], confusions: ["Graph BFS or DFS", BACKTRACKING, "Dynamic programming", "Stack"], noun: "tree", fits: "a DFS or BFS walk over the tree" },
  { id: "graphs", label: "Graph BFS or DFS", module: "graphs", techniques: ["graph_basics", "grid_dfs", "grid_bfs", "components_cycles_and_bipartite", "implicit_state_bfs"], confusions: ["Tree DFS or BFS", BACKTRACKING, "Dynamic programming", GREEDY], noun: "graph", fits: "a BFS or DFS walk over the graph" },
  { id: "stack", label: "Stack", module: "stacks_and_queues", techniques: ["stack_fundamentals", "monotonic_stack"], giveaway: /stack/i, confusions: ["Two pointers", "Hash map or set", "Heap", "Sliding window"], noun: "stack", fits: "a stack that holds what's still waiting for its match" },
  { id: "heaps", label: "Heap", module: "heaps", techniques: ["top_k", "two_heaps", "k_way_merge"], giveaway: /heap/i, confusions: [SORTING, "Binary search", "Intervals: sort and sweep", GREEDY], noun: "heap", fits: "a heap that keeps the smallest or largest item on top" },
  { id: "dp", label: "Dynamic programming", module: "dp", techniques: [], confusions: [GREEDY, BACKTRACKING, "Graph BFS or DFS", "Sliding window"], noun: "dynamic programming", fits: "dynamic programming, building the answer from smaller answers" },
  { id: "intervals", label: "Intervals: sort and sweep", module: "intervals", techniques: [], giveaway: /interval/i, confusions: [GREEDY, "Heap", "Two pointers", SORTING], noun: "interval", fits: "sorting the intervals by start and sweeping through them" },
];

/** Asked every time; two of the rest join them, the target company's most-asked first. */
const ALWAYS = 6;
export const QUESTIONS = 8;
export const OPTIONS = 4;
/** A right answer slower than this counts as shaky. */
export const QUICK_MS = 60_000;
export const CODING_MAX = 3;
const LEVELS: Difficulty[] = ["easy", "medium", "hard"];

export interface Question {
  topic: string;
  problem: string;
  /** `OPTIONS` labels, the answer among them. */
  options: string[];
  answer: string;
}

export interface Answer {
  topic: string;
  problem: string;
  /** null: "I don't know this yet". */
  choice: string | null;
  ms: number;
}

export interface CodingItem {
  topic: string;
  problem: string;
  difficulty: Difficulty;
  /** Picked from the learner's target company set. */
  company?: boolean;
}

export interface DiagnosticState {
  seed: number;
  /** The target company's slug when the run started, so a reload asks the same questions. */
  company?: string | null;
  /** Placement attempts before this don't count toward this run. */
  started: number;
  answers: Answer[];
  coding: CodingItem[];
}

/** mulberry32: small, fast and the same on every browser. */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle<T>(xs: T[], r: () => number): T[] {
  const a = [...xs];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [a[i], a[j]] = [a[j] as T, a[i] as T];
  }
  return a;
}

export const topicById = (id: string): Topic | undefined => TOPICS.find((t) => t.id === id);

/** The topic key a `placement_done` line stores: the label, lower case, without punctuation. */
export const placementKey = (t: Topic): string => t.label.toLowerCase().replace(/[:,]/g, "");

/** The topic for an id or a stored placement key, so "tree dfs or bfs" reads as "Tree DFS or BFS" again. */
export const topicOf = (key: string): Topic | undefined => TOPICS.find((t) => t.id === key || placementKey(t) === key);

/** The topic's problems at `levels`, in catalog order; bank modules never count. */
export function topicProblems(c: Catalog, topic: Topic, levels: Difficulty[]): ProblemMeta[] {
  const m = c.modules.find((x) => x.id === topic.module && !x.bank);
  if (!m) return [];
  const techs = topic.techniques.length ? m.techniques.filter((t) => topic.techniques.includes(t.id)) : m.techniques;
  return techs.flatMap((t) => t.problems.map((i) => c.problems[i])).filter((p): p is ProblemMeta => !!p && levels.includes(p.difficulty));
}

const leetcode = (p: ProblemMeta) => /leetcode\.com\/problems\//.test(p.url);

/** The problems in a company's set, by id. */
const setIds = (c: Catalog, pl: Playlist): Set<string> =>
  new Set(pl.entries.flatMap((e) => (e.problem === null ? [] : [c.problems[e.problem]?.id ?? ""])).filter(Boolean));

/**
 * The topics that join the core six. With a target company, the ones its set uses most
 * come first (the seeded order breaks ties); with none, or a set that uses none of them,
 * the seed picks.
 */
export function extraTopics(c: Catalog, r: () => number, company?: Playlist | null): Topic[] {
  const seeded = shuffle(TOPICS.slice(ALWAYS), r);
  const ids = company ? setIds(c, company) : new Set<string>();
  const uses = new Map(seeded.map((t) => [t, topicProblems(c, t, LEVELS).filter((p) => ids.has(p.id)).length]));
  const ranked = [...uses.values()].some((n) => n > 0) ? [...seeded].sort((a, b) => (uses.get(b) ?? 0) - (uses.get(a) ?? 0)) : seeded;
  return ranked.slice(0, QUESTIONS - ALWAYS);
}

/** The same seed and company always give the same questions, options and order. */
export function questions(c: Catalog, seed: number, company?: Playlist | null): Question[] {
  const r = rng(seed);
  const extra = extraTopics(c, r, company);
  const picked = TOPICS.filter((t, i) => i < ALWAYS || extra.includes(t));
  const out: Question[] = [];
  for (const t of picked) {
    const pool = topicProblems(c, t, ["easy", "medium"]).filter((p) => leetcode(p) && !t.giveaway?.test(p.title));
    const p = pool[Math.floor(r() * pool.length)];
    if (!p) continue;
    const wrong = shuffle(t.confusions.slice(0, OPTIONS), r).slice(0, OPTIONS - 1);
    out.push({ topic: t.id, problem: p.id, options: shuffle([t.label, ...wrong], r), answer: t.label });
  }
  return out;
}

export type Grade = "clean" | "hinted" | "failed" | "skipped";

export function gradeAnswer(q: Pick<Question, "answer">, a: Pick<Answer, "choice" | "ms">): Grade {
  if (a.choice === null) return "skipped";
  if (a.choice !== q.answer) return "failed";
  return a.ms > QUICK_MS ? "hinted" : "clean";
}

const RANK: Record<Grade, number> = { skipped: 0, failed: 0, hinted: 1, clean: 2 };

/** A finished coding attempt's grade; "I don't know this yet" is recorded as a give-up. */
export function gradeCoding(p: ItemProgress, targetSecs: number): Grade | null {
  const a = p.finished;
  if (!a) return null;
  if (a.gaveUp && !a.passed) return "skipped";
  if (!a.passed) return "failed";
  const over = a.elapsedMs !== null && a.elapsedMs > targetSecs * 1000;
  return a.hints || a.peeks || over ? "hinted" : "clean";
}

/**
 * The next coding problem, or null when the run is over. Weakest answers first (then
 * topic order); a topic missed in the questions starts easy, a right answer starts medium,
 * and a clean pass steps the next problem up one level in a topic answered right. A missed
 * topic stays easy even then: coding one pattern well doesn't show the learner can
 * recognize another. Two problems without a clean pass end the run: a third would only
 * repeat what they showed.
 */
export function nextCoding(c: Catalog, s: DiagnosticState, qs: Question[], graded: (Grade | null)[], company?: Playlist | null): CodingItem | null {
  if (s.coding.length >= CODING_MAX || graded.some((g) => g === null)) return null;
  if (s.coding.length >= 2 && !graded.includes("clean")) return null;
  const done = new Set(s.coding.map((x) => x.topic));
  const used = new Set([...s.coding.map((x) => x.problem), ...s.answers.map((a) => a.problem)]);
  const byTopic = new Map(s.answers.map((a) => [a.topic, a]));
  const order = TOPICS.map((t, i) => {
    const a = byTopic.get(t.id);
    const q = qs.find((x) => x.topic === t.id);
    return { t, i, g: a && q ? gradeAnswer(q, a) : null };
  })
    .filter((x) => x.g !== null && !done.has(x.t.id))
    .sort((x, y) => RANK[x.g as Grade] - RANK[y.g as Grade] || x.i - y.i);
  const pick = !s.coding.length && company ? companyPick(c, company, order.filter((x) => RANK[x.g as Grade] < 2).map((x) => x.t), used) : null;
  if (pick) return pick;
  const last = s.coding.at(-1);
  const lastGrade = graded.at(-1);
  const r = rng(s.seed + s.coding.length + 1);
  for (const { t, g } of order) {
    const known = RANK[g as Grade] > 0;
    const base: Difficulty = known ? "medium" : "easy";
    const want = known && last && lastGrade === "clean" ? (LEVELS[Math.min(LEVELS.indexOf(last.difficulty) + 1, LEVELS.length - 1)] as Difficulty) : base;
    // Fall back a level when a topic has nothing at the wanted one.
    for (const level of LEVELS.slice(0, LEVELS.indexOf(want) + 1).reverse()) {
      const pool = topicProblems(c, t, [level]).filter((p) => !used.has(p.id));
      const p = pool[Math.floor(r() * pool.length)];
      if (p) return { topic: t.id, problem: p.id, difficulty: level };
    }
  }
  return null;
}

/** A medium problem from the company's set in the first unsure topic that has one, or null. */
export function companyPick(c: Catalog, pl: Playlist, unsure: Topic[], used: Set<string>): CodingItem | null {
  const inSet = setIds(c, pl);
  for (const t of unsure) {
    const p = topicProblems(c, t, ["medium"]).find((x) => inSet.has(x.id) && !used.has(x.id));
    if (p) return { topic: t.id, problem: p.id, difficulty: "medium", company: true };
  }
  return null;
}

/** Where a result row came from: a problem the learner coded, or a pattern answer. */
export type Finding = { source: "coded"; grade: Grade; mins: number | null } | { source: "answered"; grade: Grade; chose?: string | null };

/** One finding per problem id, for the results page to say where each row came from. */
export function findings(s: DiagnosticState, qs: Question[], graded: (Grade | null)[], mins: (number | null)[]): Record<string, Finding> {
  const out: Record<string, Finding> = {};
  for (const a of s.answers) {
    const q = qs.find((x) => x.topic === a.topic);
    if (q) out[a.problem] = { source: "answered", grade: gradeAnswer(q, a), chose: a.choice };
  }
  s.coding.forEach((c, i) => {
    const g = graded[i];
    if (g) out[c.problem] = { source: "coded", grade: g, mins: mins[i] ?? null };
  });
  return out;
}

const minutes = (m: number | null) => (m === null ? "" : ` in ${m} minute${m === 1 ? "" : "s"}`);

/** "You coded the sliding window problem cleanly in 9 minutes", or for a wrong answer what they picked and what fits. */
export function findingText(f: Finding, topic: string): string {
  const t = TOPICS.find((x) => x.label === topic);
  const n = t?.noun ?? midSentence(topic);
  const fits = t?.fits;
  if (f.source === "coded") {
    if (f.grade === "clean") return `You coded the ${n} problem cleanly${minutes(f.mins)}`;
    if (f.grade === "hinted") return `You solved the ${n} problem, but with hints or extra time${minutes(f.mins)}`;
    if (f.grade === "skipped") return `You chose "I don't know this yet" on the ${n} problem`;
    return `You coded the ${n} problem, but the tests didn't all pass`;
  }
  if (f.grade === "clean") return `You spotted the ${n} pattern right away`;
  if (f.grade === "hinted") return `You found the ${n} pattern, though it took you a little while`;
  if (f.grade === "skipped") return fits ? `You weren't sure which pattern fits, and this one needs ${fits}` : `You weren't sure which pattern fits ${n} problems`;
  if (!fits) return `You picked a different pattern than ${/^[aeio]/i.test(n) ? "an" : "a"} ${n} problem needs`;
  return `${f.chose ? `You picked "${f.chose}"` : "You picked a different pattern"}, but this one needs ${fits}`;
}

/** The verdict counts as a sentence, e.g. "You're strong on 2 patterns, you spotted 3, and you'll start on 1". A verdict with none is left out. */
export function countsLine(n: { strong: number; spotted: number; shaky: number; start: number }): string {
  const verbs = { strong: "you're strong on", spotted: "you spotted", shaky: "you're shaky on", start: "you'll start on" } as const;
  const parts = (["strong", "spotted", "shaky", "start"] as const)
    .filter((k) => n[k] > 0)
    .map((k, i) => `${verbs[k]} ${n[k]}${i === 0 ? ` pattern${n[k] === 1 ? "" : "s"}` : ""}`);
  const line = parts.length > 1 ? `${parts.slice(0, -1).join(", ")}, and ${parts[parts.length - 1]}` : (parts[0] ?? "");
  return line.charAt(0).toUpperCase() + line.slice(1);
}

/** The results headline: what they coded comes first, pattern answers only fill in the rest. */
export function summaryLine(fs: Finding[]): string {
  // "I don't know this yet" on a coding problem is a finding, but nothing was coded.
  const coded = fs.filter((f) => f.source === "coded" && f.grade !== "skipped");
  const asked = fs.filter((f) => f.source !== "coded").length;
  const clean = coded.filter((f) => f.grade === "clean").length;
  const code = !coded.length ? "" : clean === coded.length ? `You coded ${coded.length === 1 ? "your problem" : `all ${coded.length} problems`} cleanly` : clean ? `You coded ${coded.length} problems, and ${clean} went cleanly` : coded.length === 1 ? "You coded 1 problem, but it didn't pass cleanly" : `You coded ${coded.length} problems, but ${coded.length === 2 ? "neither" : "none"} passed cleanly`;
  const rest = asked ? `${code ? "The pattern questions covered" : "Your pattern answers cover"} ${asked}${code ? " more" : ""} topic${asked === 1 ? "" : "s"}` : "";
  return [code, rest].filter(Boolean).join(". ");
}

/**
 * The "where you start" block on the results. With an interview on the calendar the plan follows
 * that company's list, so the block leads with the interview and names the weakest module second,
 * so it never promises one module and then opens on another.
 */
export function startCopy(o: { company: string | null; days: number | null; module: string | null }): { heading: string; body: string } {
  const mod = o.module;
  if (o.company && o.days !== null && o.days >= 0) {
    const when = o.days === 0 ? "today" : o.days === 1 ? "in 1 day" : `in ${o.days} days`;
    return {
      heading: `Your ${o.company} interview is ${when}`,
      body: `Your plan starts on the topics ${o.company}'s problems lean on, and takes the ones you're least ready for first${mod ? `. ${mod} is the first pattern you were unsure of, and you'll reach it as the plan works through them` : ""}`,
    };
  }
  return mod
    ? { heading: `${mod} comes first`, body: `It's the first pattern in your results that came out "Start here" or shaky, so it's where your practice pays off soonest` }
    : { heading: "The core patterns come first", body: "Nothing came out shaky, so your plan starts with the patterns asked most often in interviews" };
}

/**
 * One `placement_done` item per topic: the coding problem when there was one, otherwise
 * the question. Topic order matters: the core recommends the first weak topic.
 */
export function placementItems(s: DiagnosticState, qs: Question[], graded: (Grade | null)[]): PlacementResult[] {
  const out: PlacementResult[] = [];
  for (const t of TOPICS) {
    const ci = s.coding.findIndex((x) => x.topic === t.id);
    const code = ci >= 0 ? graded[ci] : null;
    const a = s.answers.find((x) => x.topic === t.id);
    const q = qs.find((x) => x.topic === t.id);
    const grade = code ?? (a && q ? gradeAnswer(q, a) : null);
    const problem = code ? s.coding[ci]?.problem : a?.problem;
    if (!grade || !problem) continue;
    out.push({
      topic: placementKey(t),
      problem,
      passed: grade === "clean" || grade === "hinted",
      skipped: grade === "skipped",
      over_time: grade === "hinted",
      answered: !code,
    });
  }
  return out;
}

/** The first paragraphs of a LeetCode statement, before the examples. */
export function excerpt(markdown: string, maxChars = 700): string {
  const head = markdown.split(/\n\s*(?:\*\*|#+\s*)?Example\b/i)[0] ?? markdown;
  const paras = head.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
  let out = "";
  for (const p of paras) {
    if (out && out.length + p.length > maxChars) break;
    out += (out ? "\n\n" : "") + p;
  }
  return out;
}

/** Where "Skip and start at module 1" lands: the first problem of module 1's first technique. */
export function moduleOneStart(catalog: Catalog): string | null {
  const idx = catalog.modules[0]?.techniques[0]?.problems[0];
  return idx === undefined ? null : (catalog.problems[idx]?.id ?? null);
}

/** Back one warm-up question: the last answer comes off the run and is returned so the page can show it picked again. */
export function stepBack(s: DiagnosticState): { state: DiagnosticState; previous: Answer } | null {
  const previous = s.answers.at(-1);
  if (!previous || s.coding.length) return null;
  return { state: { ...s, answers: s.answers.slice(0, -1) }, previous };
}

/** Why the current coding problem was picked, said only on that problem. */
export function codingLead(item: CodingItem, answered: Grade | null, company: string | null): string {
  if (item.company && company) return `This one comes from your ${company} set, in a pattern you weren't sure about`;
  if (answered === "clean") return "You spotted this pattern right away, so this one checks that you can code it too";
  return "It comes from a pattern you weren't sure about";
}

/** The sentence under the gate's company and date, confirming what the choice changes. */
export function targetLine(company: string | null, days: number | null): string {
  const d = days !== null && days >= 0 ? days : null;
  const who = company ? `${company} ` : "";
  const when = d === null ? "" : d === 0 ? `Your ${who}interview is today` : d === 1 ? `Your ${who}interview is tomorrow` : `Your ${who}interview is ${d} days away`;
  const what = company ? `Your warm-up questions lean on ${company}'s set, and one of your problems will likely come from it` : when ? "Your plan will pace itself to that date" : "";
  return [when, what].filter(Boolean).join(". ");
}

export interface ConfirmCopy {
  title: string;
  body: string;
  ok: string;
  cancel: string;
  danger?: boolean;
}

/** The check before a submit with failing tests, in practice and in the diagnostic. */
export function failingSubmitCopy(placement: boolean, r: { passed: number; total: number; timedOut?: boolean }): ConfirmCopy {
  const n = r.total - r.passed;
  const failing = r.timedOut ? "a run that never finished" : `${n} failing test${n === 1 ? "" : "s"}`;
  return {
    title: `Submit with ${failing}?`,
    body: placement ? "It goes in your results as missed, which only means we'll start you there. If you keep working, you can still pass" : "This counts as a miss, so it goes back to level 1. If you keep working, you can still pass",
    ok: "Submit as a miss",
    cancel: "Keep working",
    danger: true,
  };
}

/** The check before "I don't know this yet" in the editor, since it can't be taken back. */
export const DONT_KNOW_COPY: ConfirmCopy = {
  title: "Move on from this problem?",
  body: "That's completely fine. It goes in your results as a pattern to start on, though you can't come back to it in this diagnostic",
  ok: "Move on",
  cancel: "Keep working",
};
