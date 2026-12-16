// "Since last time" on Today: what moved up on the learner's last practice day, read by
// replaying their events to the start and end of that day. Pure, so it is tested.
import type { Attempt } from "./attempts";
import { weekdayOf } from "./coach";
import type { MockResult } from "./mock";
import { midSentence } from "./schedule";
import { addDays, localDay } from "./streak";
import type { Skill, SkillLevel, State } from "./types";
import { LEVELS } from "./ui/personal";

const PRACTICE = new Set(["practice", "drill", "interview"]);
const NUM = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine"];
const num = (n: number) => NUM[n] ?? String(n);

/** Local midnight at the start of a `YYYY-MM-DD`, in ms. */
export const dayStart = (day: string): number => new Date(`${day}T00:00:00`).getTime();

/** The events before `cutoff`, so the core can be asked how things stood then. */
export function eventsBefore(text: string, cutoff: number): string {
  return text
    .split("\n")
    .filter((line) => {
      const m = /"t"\s*:\s*"([^"]+)"/.exec(line);
      const t = m ? Date.parse(m[1] ?? "") : NaN;
      return !Number.isNaN(t) && t < cutoff;
    })
    .join("\n");
}

/** The last day before `today` with a finished practice, drill or mock attempt. */
export function lastSessionDay(atts: Pick<Attempt, "mode" | "end">[], today: string): string | null {
  let last: string | null = null;
  for (const a of atts) {
    if (a.end === null || !PRACTICE.has(a.mode)) continue;
    const day = localDay(new Date(a.end));
    if (day < today && (!last || day > last)) last = day;
  }
  return last;
}

/** How things stood at one moment: each topic's level and the problems mastered. */
export interface Snapshot {
  levels: Map<string, { title: string; level: SkillLevel }>;
  mastered: Set<string>;
}

export function snapshot(skills: Pick<Skill, "technique" | "technique_title" | "level">[], states: Record<string, Pick<State, "status">>): Snapshot {
  return {
    levels: new Map(skills.map((s) => [s.technique, { title: s.technique_title, level: s.level }])),
    mastered: new Set(Object.entries(states).flatMap(([id, s]) => (s.status === "mastered" ? [id] : []))),
  };
}

export interface LevelUp {
  title: string;
  from: SkillLevel;
  to: SkillLevel;
}

export interface Gains {
  ups: LevelUp[];
  mastered: string[];
}

/** Topics that moved up a level and problems newly mastered between two snapshots, biggest move first. */
export function gains(before: Snapshot, after: Snapshot): Gains {
  const ups: LevelUp[] = [];
  for (const [id, now] of after.levels) {
    const was = before.levels.get(id)?.level ?? "new";
    if (LEVELS.indexOf(now.level) > LEVELS.indexOf(was)) ups.push({ title: now.title, from: was, to: now.level });
  }
  ups.sort((a, b) => LEVELS.indexOf(b.to) - LEVELS.indexOf(b.from) - (LEVELS.indexOf(a.to) - LEVELS.indexOf(a.from)) || LEVELS.indexOf(b.to) - LEVELS.indexOf(a.to));
  return { ups, mastered: [...after.mastered].filter((id) => !before.mastered.has(id)) };
}

/** "Yesterday", "On Monday" within the week, "On Dec 3" before that. */
export function whenSaid(day: string, now: Date): string {
  const today = localDay(now);
  if (day === addDays(today, -1)) return "Yesterday";
  if (day >= addDays(today, -6)) return `On ${weekdayOf(day)}`;
  return `On ${new Date(`${day}T12:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric" })}`;
}

const listed = (xs: string[]) => (xs.length < 2 ? (xs[0] ?? "") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);

function upsClause(ups: LevelUp[]): string {
  const [one, two] = ups;
  if (!one) return "";
  if (ups.length === 1) return `moved ${midSentence(one.title)} up from ${one.from} to ${one.to}`;
  if (ups.length === 2 && two) return `moved ${midSentence(one.title)} and ${midSentence(two.title)} up a level`;
  return `moved ${num(ups.length)} topics up a level, including ${midSentence(one.title)}`;
}

function masteredClause(ids: string[], title: (id: string) => string): string {
  if (!ids.length) return "";
  return ids.length <= 2 ? `mastered ${listed(ids.map(title))}` : `mastered ${num(ids.length)} problems`;
}

const solvedOf = (m: MockResult) => m.problems.filter((p) => p.green).length;

/** The last mock on `day` against the one before it, as a sentence, or null without one. */
function mockSentence(mocks: MockResult[], day: string, now: Date, after: boolean): string | null {
  const sorted = [...mocks].sort((a, b) => b.end - a.end);
  const i = sorted.findIndex((m) => localDay(new Date(m.end)) === day);
  const m = sorted[i];
  if (!m) return null;
  const said = whenSaid(day, now);
  const when = after ? "In that mock" : said === "Yesterday" ? "In yesterday's mock" : `In your mock ${said.replace("On ", "on ")}`;
  const score = `you solved ${solvedOf(m)} of ${m.problems.length}`;
  const prev = sorted[i + 1];
  if (!prev || !prev.problems.length) return `${when} ${score}`;
  const rate = solvedOf(m) / Math.max(1, m.problems.length);
  const was = solvedOf(prev) / prev.problems.length;
  const than = `${solvedOf(prev)} of ${prev.problems.length} the time before`;
  if (rate > was) return `${when} ${score}, up from ${than}`;
  if (rate === was) return `${when} ${score}, the same as the time before`;
  return null;
}

export interface SinceInput {
  day: string;
  now: Date;
  gains: Gains;
  title: (id: string) => string;
  mocks?: MockResult[];
  /** Says when in place of the day, like "This past week". */
  lead?: string;
}

/** The line itself, with the topic titles to bold; null when nothing moved up. */
export function sinceLine(input: SinceInput): { text: string; topics: string[] } | null {
  const { day, now, title } = input;
  // A first try that lands on shaky is a start, not a move up, so it isn't called one.
  const g = { ...input.gains, ups: input.gains.ups.filter((u) => !(u.from === "new" && u.to === "shaky")) };
  const said = [upsClause(g.ups), masteredClause(g.mastered, title)].filter(Boolean);
  const mock = mockSentence(input.mocks ?? [], day, now, said.length > 0);
  if (!said.length && !mock) return null;
  const topics = g.ups.slice(0, g.ups.length > 2 ? 1 : 2).map((u) => midSentence(u.title));
  const first = said.length ? `${input.lead ?? whenSaid(day, now)} you ${said.join(g.ups.length > 2 ? ", and " : " and ")}` : "";
  if (!mock) return { text: first, topics };
  return { text: first ? `${first}. ${mock}` : mock, topics };
}

/** A topic whose level changed between two snapshots. */
export interface Shift extends LevelUp {
  up: boolean;
}

/** Every topic that changed level, ups first (biggest move first), then drops. */
export function shifts(before: Snapshot, after: Snapshot): Shift[] {
  const ups = gains(before, after).ups.map((u) => ({ ...u, up: true }));
  const drops: Shift[] = [];
  for (const [id, now] of after.levels) {
    const was = before.levels.get(id)?.level ?? "new";
    if (LEVELS.indexOf(now.level) < LEVELS.indexOf(was)) drops.push({ title: now.title, from: was, to: now.level, up: false });
  }
  return [...ups, ...drops];
}

/** How many weeks back each Over time row looks, newest first; rows before the first practice are dropped. */
export function lookbacks(first: number | null, today: string, weeks: number[] = [4, 8, 12]): { weeks: number; cutoff: number }[] {
  if (first === null) return [];
  const rows = weeks.map((w) => ({ weeks: w, cutoff: dayStart(addDays(today, -7 * w)) })).filter((r) => r.cutoff > first);
  if (rows.length) return rows;
  const week = dayStart(addDays(today, -7));
  return week > first ? [{ weeks: 1, cutoff: week }] : [];
}

const ratio = (ms: MockResult[]) => [ms.reduce((n, m) => n + solvedOf(m), 0), ms.reduce((n, m) => n + m.problems.length, 0)] as const;

/** The mock rounds in a sentence or two: how many, and the latest rounds against the ones before. */
export function mockTrend(mocks: MockResult[]): string | null {
  const done = [...mocks].filter((m) => m.problems.length).sort((a, b) => b.end - a.end);
  if (!done.length) return null;
  const [all, of] = ratio(done);
  const count = done.length === 1 ? "one mock round" : `${num(done.length)} mock rounds`;
  const head = `You've done ${count} and solved ${all} of ${of} problems`;
  const k = Math.min(3, Math.floor(done.length / 2));
  if (!k) return head;
  const [a, b] = ratio(done.slice(0, k));
  const [c, d] = ratio(done.slice(k, 2 * k));
  const move = a / b > c / d ? "up from" : a / b < c / d ? "down from" : "the same as";
  const recent = k === 1 ? "In your latest round you solved" : `In your last ${num(k)} rounds you solved`;
  const before = k === 1 ? "the round before" : `the ${num(k)} before`;
  return `${head}. ${recent} ${a} of ${b}, ${move} ${c} of ${d} in ${before}`;
}
