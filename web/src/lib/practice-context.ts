// A practice journey keeps its source when moving between problems.
import { companySlug, listSlug } from "./catalog";
import { companyHref, listHref, problemHref, ROUTES } from "./routes";
import type { Catalog, PlaylistEntry } from "./types";

export interface PracticeContext {
  title: string;
  /** What the source is called in copy: "the Google set", "the NeetCode 150 list". */
  noun: "set" | "list";
  backHref: string;
  exitHref: string;
  position: number;
  total: number;
  previous: { href: string; title: string } | null;
  next: { href: string; title: string } | null;
}

export const companyProblemHref = (id: string, slug: string): string => `${problemHref(id)}?company=${encodeURIComponent(slug)}`;

export const listProblemHref = (id: string, slug: string): string => `${problemHref(id)}?list=${encodeURIComponent(slug)}`;

/** The journey through `entries` around `id`: tracked problems only, each once, in order. */
function journey(c: Catalog, id: string, entries: PlaylistEntry[], href: (id: string) => string, base: Pick<PracticeContext, "title" | "noun" | "backHref" | "exitHref">): PracticeContext | null {
  const problems = [...new Set(entries.flatMap((e) => (e.problem === null ? [] : [c.problems[e.problem]?.id])).filter((x): x is string => !!x))];
  const at = problems.indexOf(id);
  if (at < 0) return null;
  const target = (i: number) => {
    const next = problems[i];
    if (!next) return null;
    return { href: href(next), title: c.problems.find((p) => p.id === next)?.title ?? next };
  };
  return { ...base, position: at + 1, total: problems.length, previous: target(at - 1), next: target(at + 1) };
}

/** Ignore unknown sets and URLs whose problem doesn't belong to the set. */
export function companyPracticeContext(c: Catalog, id: string, slug: string | null): PracticeContext | null {
  if (!slug) return null;
  const set = c.playlists.find((p) => companySlug(p.id) === slug);
  if (!set) return null;
  return journey(c, id, set.entries, (next) => companyProblemHref(next, slug), { title: set.title, noun: "set", backHref: companyHref(set.id), exitHref: ROUTES.companies });
}

/** The same journey through a study list, in the list's own order across its sections. */
export function listPracticeContext(c: Catalog, id: string, slug: string | null): PracticeContext | null {
  if (!slug) return null;
  const list = (c.lists ?? []).find((l) => listSlug(l.id) === slug);
  if (!list) return null;
  const entries = list.sections.flatMap((s) => s.entries);
  return journey(c, id, entries, (next) => listProblemHref(next, slug), { title: list.title, noun: "list", backHref: listHref(list.id), exitHref: ROUTES.learn });
}
