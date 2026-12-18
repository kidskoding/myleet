// Where a miss sends the learner back to read: the technique's own note when the approach
// was the problem, and the start-here guide when the code missed an edge case, ran too slow
// or tripped on Python. The anchors are heading ids from build-note-html's slug().
import { noteHref } from "./routes";
import { midSentence } from "./schedule";
import type { SkillCause } from "./types";

export interface LearnLink {
  href: string;
  /** The link text: what the reading is about, not where it lives. */
  text: string;
}

const EDGE: LearnLink = { href: `${noteHref("guide/05_interview_problem_solving.md")}#test-the-decisions-not-just-the-sample`, text: "How to test the cases that break code" };
const SLOW: LearnLink = { href: `${noteHref("guide/03_time_and_space_complexity.md")}#count-work-not-syntax`, text: "How to count the work your code does" };
const INDEX: LearnLink = { href: `${noteHref("guide/02_python_basics.md")}#move-through-values-and-indices-deliberately`, text: "How to move through values and indices" };
const TRAPS: LearnLink = { href: `${noteHref("guide/02_python_basics.md")}#small-python-traps`, text: "How to avoid small Python traps" };
const DEEP: LearnLink = { href: `${noteHref("curriculum/07_trees/notes/02_dfs.md")}#dfs-without-recursion`, text: "How to walk a tree without recursion" };

/** The reading for a mistake-profile habit (crates/core mistakes.rs `Habit`, in snake_case). */
export function habitLink(habit: string): LearnLink | null {
  switch (habit) {
    case "empty":
    case "single":
    case "duplicates":
    case "negatives":
    case "zeros":
    case "no_answer":
      return EDGE;
    case "slow":
    case "slow_pass":
      return SLOW;
    case "hang":
    case "index":
      return INDEX;
    case "missing":
      return TRAPS;
    case "recursion":
      return DEEP;
    default:
      return null;
  }
}

/** The reading after a missed attempt, from the cause the skill model gave it. With no cause
 * yet, `edgy` says the code mostly worked and the tests it failed are edge cases. */
export function missLink(cause: SkillCause | null, note: { path: string; technique: string } | null, edgy = false): LearnLink | null {
  if (cause === "edge_cases" || (cause === null && edgy)) return EDGE;
  if (cause === "too_slow") return SLOW;
  if (cause === "forgetting") return null;
  return note ? { href: noteHref(note.path), text: `Re-read the ${midSentence(note.technique)} note` } : null;
}

/** Every link above, for the test that checks each anchor is a real heading. */
export const ALL_LINKS: LearnLink[] = [EDGE, SLOW, INDEX, TRAPS, DEEP];
