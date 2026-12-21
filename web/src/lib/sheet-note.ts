import { masteryAfter } from "./coach";
// The personal copy on the workspace result sheet: the note about the attempt just finished,
// why the next problem is next, and what changed in the plan. Pure, so it is tested.
import { dayAgo } from "./coach";
import { sentenceCase } from "./display";
import { midSentence } from "./schedule";
import { companySlug } from "./catalog";
import { topicReady } from "./ui/prep-checklist";
import type { MasteredTech, Plan, SkillLevel } from "./types";

/** `slow` passed every test, but the speed check found its time growing faster than expected. */
export type ResultKind = "clean" | "hint" | "slow" | "over" | "miss";

export interface ResultFacts {
  kind: ResultKind;
  /** The technique's title ("Sliding Window"), null when the problem has none. */
  technique: string | null;
  passed: number;
  total: number;
  /** Failing test names, first first. */
  failing: string[];
  /** Clean solves of this technique in the last 7 days, this one included. */
  cleanThisWeek: number;
  /** Days until the next review of this problem. */
  reviewDays: number;
  levelAfter: SkillLevel | null;
  /** The level before this attempt; when it equals `levelAfter` the note leaves the level out. */
  levelBefore?: SkillLevel | null;
  /** The level before today's first attempt on this technique, to tell a recovery from a level-up. */
  levelToday?: SkillLevel | null;
  /** Signed out: nothing is scheduled, so the note says what an account would do. */
  guest?: boolean;
  /** Attempts on the technique so far; the level only gets a line from 3 up, before that it's a first read. */
  attempts: number;
  /** An earlier edge-case miss from another problem: its title and day. */
  priorEdge: { title: string; date: string } | null;
  /** The company whose set leans on this technique, only when the plan says so. */
  company: string | null;
  daysLeft: number | null;
  /** For a slow pass: the time the problem expects ("O(n)") and the growth measured, when it has a name. */
  speed?: { expected: string; measured: string | null } | null;
  targetMins: number;
  /** A miss whose run never finished: stopped on a large input (`slow`) or by a loop that never ends (`hang`). */
  stopped?: "slow" | "hang" | null;
  now: Date;
}

const ORDINAL = ["", "first", "second", "third", "fourth", "fifth", "sixth", "seventh", "eighth", "ninth", "tenth"];
const ord = (n: number) => ORDINAL[n] ?? `${n}th`;
const daysText = (n: number) => (n === 1 ? "1 day" : `${n} days`);
/** A test name that reads as an edge case. */
export const EDGE = /empty|single|zero|null|none|negative|duplicate|edge|boundary|corner|min|max/;

const RANK_OF: Record<SkillLevel, number> = { new: 0, shaky: 1, building: 2, solid: 3, strong: 4 };

const LEVEL_CLAUSE: Partial<Record<SkillLevel, string>> = {
  shaky: "is still shaky, and this is how it firms up",
  building: "is starting to feel solid",
  solid: "feels solid now",
  strong: "is one of your strongest topics",
};

/** `test_empty_array[3]` becomes "the empty array case"; generic names like `test_case_2` give null. */
export function caseName(test: string): string | null {
  const s = test.replace(/\[.*$/, "").replace(/^test_?/i, "").replace(/_/g, " ").trim().toLowerCase();
  if (!s || /^(case|example|sample|input|test)?\s*\d*$/.test(s)) return null;
  // `test_large_*` names describe how the input was built, which reads as noise in a sentence.
  if (/^large\b/.test(s)) return "a large input";
  return `the ${s}${/\bcases?$/.test(s) ? "" : " case"}`;
}

/**
 * Drops the words every test name in the run starts with (`test_length_of_lis_`), so a failing
 * `test_length_of_lis_empty` reads as "the empty case" and not "the length of lis empty case".
 */
export function stripShared(names: string[], all: string[]): string[] {
  // `test_large_*` tests are named for how their input is built, not for the function, so they
  // don't break the shared prefix and keep their own name for caseName.
  const large = (n: string) => /^test_large(_|$)/i.test(n);
  const words = all.filter((n) => !large(n)).map((n) => n.replace(/\[.*$/, "").split("_"));
  if (words.length < 2) return names;
  let k = 0;
  // Stops one word short of the shortest name, so no name is stripped to nothing.
  const max = Math.min(...words.map((w) => w.length)) - 1;
  while (k < max && words.every((w) => w[k] === words[0]?.[k])) k++;
  return names.map((n) => (large(n) ? n : n.split("_").slice(k).join("_")));
}

/** Sentences joined with spaces; a lone sentence loses its period, per the UI copy rule. */
function join(parts: string[]): string {
  const out = parts.filter(Boolean);
  // UI text never ends on a period; a closing "!" stays.
  return out.join(" ").replace(/\.$/, "");
}

/** 1 to 3 flowing sentences about the attempt; null when there's nothing to say. */
export function resultNote(f: ResultFacts): string | null {
  const tech = f.technique ? midSentence(f.technique) : null;
  const review = daysText(f.reviewDays);
  const when = f.reviewDays === 1 ? "tomorrow" : `in ${review}`;
  // A guest has no review schedule, so the note says what an account would do.
  const account = `With an account, this comes back for review ${when}.`;
  const tie = f.company && tech ? `${f.company}'s set leans on ${tech}${f.daysLeft && f.daysLeft > 0 && f.daysLeft <= 30 ? ` and your interview is ${daysText(f.daysLeft)} away` : ""}.` : "";
  if (f.kind === "clean") {
    const n = Math.max(1, f.cleanThisWeek);
    // Leads with the cheer, then the schedule (an account only), which names the problem so "it" never reads as the topic.
    const lead = tech ? `That's your ${ord(n)} clean ${tech} solve this week!` : "That was a clean pass!";
    const then = f.guest ? "" : f.reviewDays <= 1 ? "This problem comes back tomorrow to help it stick." : `This problem comes back in ${review}, which ${masteryAfter(f.reviewDays)}.`;
    // An unchanged level is already stated in the sheet's "What this changes" panel.
    const held = f.levelBefore === f.levelAfter && f.levelAfter !== "shaky";
    // A level that dropped earlier today and came back is a recovery, not a level-up; one still
    // below where the day started gets no level line at all.
    const after = f.levelAfter;
    const recovering = !!after && !!f.levelToday && RANK_OF[after] <= RANK_OF[f.levelToday];
    const clause = !after || held ? null : recovering ? (after === f.levelToday ? `is back to ${after} after today's miss` : null) : LEVEL_CLAUSE[after];
    const level = tech && f.attempts >= 3 && clause ? `${tech.charAt(0).toUpperCase()}${tech.slice(1)} ${clause}.` : "";
    return join([lead, then, level, f.guest ? account : "", tie]);
  }
  if (f.kind === "hint") {
    const got = "You got there with a hint.";
    if (f.guest) return join([got, "It doesn't count as a clean pass yet.", account, tie]);
    return join([
      got,
      `The review stays at ${review} for now, and a clean pass on a later day starts it climbing again.`,
      tie,
    ]);
  }
  if (f.kind === "slow" && f.speed) {
    const { expected, measured } = f.speed;
    const lead = measured
      ? `It passes, but its time grew like ${measured} as the input doubled, and this problem expects ${expected}.`
      : `It passes, but its time grew faster than the ${expected} this problem expects as the input doubled.`;
    // Only a company the learner named gets this line, so the expectation is theirs.
    const push = f.company ? `In a ${f.company} interview, expect to be asked for the ${expected} version${f.daysLeft && f.daysLeft > 0 && f.daysLeft <= 30 ? `, and yours is ${daysText(f.daysLeft)} away` : ""}.` : "";
    if (f.guest) return join([lead, "So it doesn't count as a clean pass yet.", account, push]);
    return join([lead, `That counts like a hint, so it comes back ${when} and we'll look for a faster approach.`, push]);
  }
  if (f.kind === "over") {
    const right = "You got the right answer.";
    if (f.guest) return join([right, `It went past the ${f.targetMins}-minute target, so it counts like a hint.`, account]);
    return join([right, `It went past the ${f.targetMins}-minute target, so it counts like a hint and comes back ${when}.`, `Next time, aim to finish inside ${f.targetMins} minutes.`]);
  }
  if (!f.total) {
    // Nothing finished, so there are no counts to report, only what stopped the run.
    const lead =
      f.stopped === "slow"
        ? "Your code was too slow for a large input, so the tests stopped before they finished."
        : f.stopped === "hang"
          ? "Your code never finished, which usually means a loop that doesn't end."
          : "The tests couldn't finish this time, so it counts as a miss.";
    const again = f.guest
      ? `With an account, this comes back ${when} so you can work through it again.`
      : f.stopped === "slow"
        ? `Let's come back to it ${when} and look for a faster approach!`
        : `Let's come back to it ${when} and work through it again!`;
    return join([lead, again]);
  }
  const left = f.total - f.passed;
  const near = f.passed / f.total >= 0.7;
  const name = f.failing[0] ? caseName(f.failing[0]) : null;
  const missing = name ? (left > 1 ? ` but missed ${name} and ${left === 2 ? "one other test" : `${left - 1} other tests`}` : ` and only missed ${name}`) : "";
  const edge = name && EDGE.test(name) && f.priorEdge ? ` That's the same kind of edge case that tripped you up on ${f.priorEdge.title} ${dayAgo(f.priorEdge.date, f.now)}.` : "";
  // One "!" per note: the cheer on a near miss, the encouragement otherwise.
  const back = f.guest
    ? `With an account, this comes back ${when} so you can work through it again.`
    : near
      ? `Let's revisit it ${when} so this one sticks.`
      : `Let's come back to it ${when} and work through it again!`;
  return join([`${near ? "Super close! " : ""}You passed ${f.passed} of ${f.total} test cases${missing}.${edge}`, back]);
}

/**
 * Why a level-up's next review is further away or sooner than the standard gap, from how
 * well the learner has kept this topic between reviews. Null when the gap is standard.
 */
export function spacingNote(scale: number, topic: string): string | null {
  const t = midSentence(topic);
  if (scale > 1) return `You've been keeping your ${t} reviews clean, so this one waits longer than the usual gap`;
  if (scale < 1) return `Your ${t} reviews have been slipping, so this one comes back sooner than the usual gap`;
  return null;
}

export interface NextFacts {
  title: string;
  kind: "review" | "new" | "practice";
  technique: string | null;
  difficulty: string;
  overdueDays: number;
  started: boolean;
  weak: boolean;
  /** The `current*` fields describe the problem just solved. */
  currentTechnique: string | null;
  currentDifficulty: string;
}

const RANK: Record<string, number> = { easy: 0, medium: 1, hard: 2 };

/** One line, no trailing period: why this problem is the next one. */
export function nextReason(n: NextFacts): string {
  const tech = n.technique ? midSentence(n.technique) : null;
  if (n.kind === "review") {
    const due = n.overdueDays <= 0 ? "due today" : n.overdueDays === 1 ? "due since yesterday" : `${n.overdueDays} days overdue`;
    return `It's a review that's ${due}, and a clean pass keeps it on schedule`;
  }
  if (tech && n.technique === n.currentTechnique) {
    const up = (RANK[n.difficulty] ?? 0) - (RANK[n.currentDifficulty] ?? 0);
    return up > 0 ? `It's more ${tech}, one step harder` : up < 0 ? `It's more ${tech}, a step easier so the idea locks in` : `It's more ${tech} while the idea is fresh`;
  }
  if (tech && n.weak) return `${tech.charAt(0).toUpperCase()}${tech.slice(1)} is your weakest spot right now`;
  if (tech && n.started) return "You've started this one before, so it's a chance to finish it";
  return tech ? `It moves you on to ${tech}` : "It's next in today's queue";
}

type Days = Plan["days"];
const count = (days: Days, pick: (kind: string, technique: string | null) => boolean) =>
  days.flatMap((d) => d.sessions).flatMap((s) => s.items).filter((i) => pick(i.kind, i.technique)).length;

const shortDate = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric" });

/** How the interview checklist moved: a topic that just became ready, or one whose solid date shifted. */
export function prepChange(before: Plan | null, after: Plan | null): string | null {
  const a = after?.prep ?? after?.dream;
  const b = before?.prep ?? before?.dream;
  if (!a?.topics.length || !b || b.company !== a.company) return null;
  const was = new Map(b.topics.map((t) => [t.module, t]));
  const ready = a.topics.filter(topicReady).length;
  const n = a.topics.length;
  const done = a.topics.find((t) => {
    const old = was.get(t.module);
    return topicReady(t) && !(old && topicReady(old));
  });
  if (done)
    return ready === n
      ? `${sentenceCase(done.title)} is ready now, which means every topic ${a.company} ${a.company.includes(" and ") ? "lean" : "leans"} on is ready`
      : `${sentenceCase(done.title)} is ready now, which makes ${ready} of the ${n} ${a.company} topics ready`;
  for (const t of a.topics) {
    const old = was.get(t.module);
    if (!old || topicReady(t)) continue;
    if (t.ready_by && (!old.ready_by || t.ready_by < old.ready_by)) return `${sentenceCase(t.title)} is now on track to be solid by ${shortDate(t.ready_by)}`;
    if (old.ready_by && (!t.ready_by || t.ready_by > old.ready_by)) return `${sentenceCase(t.title)} needs another pass, so the plan gives it more practice${after?.prep ? " before your interview" : ""}`;
  }
  return null;
}

/** What this attempt changed in the plan, from the plan before and after; null when nothing moved. */
export function planChange(before: Plan | null, after: Plan | null, technique: string | null): string | null {
  if (!before || !after) return null;
  const prep = prepChange(before, after);
  if (prep) return prep;
  const tomorrow = (p: Plan) => p.days.slice(1, 2);
  if (technique) {
    const was = count(tomorrow(before), (_, t) => t === technique);
    const now = count(tomorrow(after), (_, t) => t === technique);
    if (now > was) return `We moved ${midSentence(technique)} up in tomorrow's session`;
  }
  const was = count(before.days.slice(1, 8), (k) => k === "review");
  const now = count(after.days.slice(1, 8), (k) => k === "review");
  if (now < was) return was - now === 1 ? "You need one fewer review this week" : `You need ${was - now} fewer reviews this week`;
  if (now > was) return now - was === 1 ? "One more review is on this week's plan" : `${now - was} more reviews are on this week's plan`;
  return null;
}

/** A failed unseen check: no red mark, just that another one comes. */
export const checkMissNote = (): string => "Not quite yet. You'll get another unseen one in a few days";

/** The mastered moment: `title` heads the sheet, `line` supports it. `company` resolves to its set's title through `playlists`; an unknown slug is left out. */
export function masteredLine(m: MasteredTech, playlists: { id: string; title: string }[]): { title: string; line: string } {
  const tech = midSentence(m.technique_title);
  if (!m.checked_with) return { title: `You've mastered ${tech}`, line: "It's Strong, and you've worked through all of its problems" };
  const co = m.company ? playlists.find((p) => companySlug(p.id) === m.company)?.title : undefined;
  return { title: `You've mastered ${tech}!`, line: `You proved it on ${co ? `an unseen problem from ${co}'s set` : "a problem you'd never seen"}` };
}

/**
 * An unseen check's outcome. Core decides mastery, so `won` is the moment in `plan.mastered` for this
 * problem; a check that finished any other way than clean reads as missed.
 */
export function checkVerdict(o: { check: boolean; kind: ResultKind; problem: string; mastered: MasteredTech[] }): { won: MasteredTech | null; missed: boolean } {
  if (!o.check) return { won: null, missed: false };
  const won = o.mastered.find((m) => m.checked_with === o.problem) ?? null;
  return { won, missed: !won && o.kind !== "clean" };
}

/** The line under an interviewer follow-up once it's answered: right or not, then why. */
export function followUpVerdict(why: string, right: boolean): string {
  return `${right ? "That's right!" : "Not quite."} ${why.replace(/\.$/, "")}`;
}

/** What missing a follow-up changes. `due` is the review date when the miss moved it earlier, else `null`. */
export function followUpMissNote(due: string | null): string {
  return due
    ? `Your next review moves up to ${due}, and you'll get this question again after a clean pass`
    : "You'll get this question again after your next clean pass";
}
