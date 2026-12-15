// Study lists (the NeetCode 150, the Blind 75): progress by section and the next problem to
// practice. Pure, so it is unit-tested without a DOM.
import { listSlug } from "./catalog";
import { entryState, readiness, type Readiness } from "./companies";
import type { Catalog, PlaylistEntry, State, StudyList } from "./types";

export const listEntries = (l: StudyList): PlaylistEntry[] => l.sections.flatMap((s) => s.entries);

export const findList = (c: Catalog, slug: string): StudyList | undefined => (c.lists ?? []).find((l) => listSlug(l.id) === slug);

export interface ListProgress {
  all: Readiness;
  sections: { title: string; r: Readiness }[];
}

/** The same readiness company sets use (mastered, or leveling up with a clean last pass), for the whole list and each section. */
export function listProgress(l: StudyList, c: Catalog, states: Record<string, State>, clean: Set<string>, now: number): ListProgress {
  return {
    all: readiness({ entries: listEntries(l) }, c, states, clean, now),
    sections: l.sections.map((s) => ({ title: s.title, r: readiness(s, c, states, clean, now) })),
  };
}

/**
 * The next problem to practice: the first one in list order that isn't ready. Lists are ordered
 * by their authors to build on themselves, so unlike company sets they are worked front to back.
 */
export function nextInList(l: StudyList, c: Catalog, states: Record<string, State>, clean: Set<string>): string | null {
  for (const e of listEntries(l)) {
    const p = e.problem === null ? undefined : c.problems[e.problem];
    if (p && entryState(states[p.id], clean.has(p.id)) !== "ready") return p.id;
  }
  return null;
}

/** The first section that still has a problem that isn't ready, or null when the whole list is. */
export function currentSection(p: ListProgress): number | null {
  const i = p.sections.findIndex((s) => s.r.ready < s.r.tracked);
  return i < 0 ? null : i;
}
