// Learn's Up next: the one lesson to read now. The plan decides when there is one, so Learn and
// Plan never disagree; otherwise the next problem's note, then the book in order.

import type { ReadState } from "./annotations";
import { midSentence } from "./schedule";
import type { Catalog, Module, NoteRef, Plan, Technique } from "./types";

export interface UpNext {
  note: NoteRef;
  /** The module it belongs to; none for a start-here note. */
  module: Module | null;
  technique: Technique | null;
  /** Why this one, as a complete sentence with no closing period. */
  reason: string;
  /** Problem ids to practice after it: the plan's next ones in that session, else the technique's first unstarted. */
  then: string[];
  /** For a start-here note, the start-here notes after it, so the card stands in for that list. */
  thenNotes: NoteRef[];
  /** Where in the note the learner stopped, 0-1. */
  pct: number;
  source: "plan" | "next" | "book";
  /** The plan day it's scheduled on, `YYYY-MM-DD`; only from the plan. */
  date: string | null;
  /** The plan's reason tag: weak for a weak spot, new for a first look. */
  tag: "new" | "weak" | "progress";
  /** The plan sends the learner back to a note already read, after a miss. */
  reread: boolean;
}

export interface UpNextInput {
  catalog: Catalog;
  plan: Plan | null;
  /** Today's first problem, from the trainer. */
  next: string | null;
  reads: Record<string, ReadState>;
  signedIn: boolean;
  /** No practice history yet: the start-here notes come before anything else. */
  fresh?: boolean;
  /** Whether the learner has started a problem; signed out, nothing is. */
  started?: (id: string) => boolean;
}

const stop = (s: string) => s.trim().replace(/[.!]+$/, "");

export function findNote(c: Catalog, path: string): { note: NoteRef; module: Module | null; technique: Technique | null } | null {
  const g = c.guide.find((n) => n.path === path);
  if (g) return { note: g, module: null, technique: null };
  for (const m of c.modules) {
    const note = m.notes.find((n) => n.path === path);
    if (note) return { note, module: m, technique: m.techniques.find((t) => t.note === path) ?? null };
  }
  return null;
}

export function upNext(i: UpNextInput): UpNext | null {
  const up = pickNote(i);
  if (up && !up.module) up.thenNotes = i.catalog.guide.slice(i.catalog.guide.indexOf(up.note) + 1).filter((n) => !i.reads[n.path]?.read);
  if (up && !up.then.length && up.technique) up.then = up.technique.problems.map((n) => i.catalog.problems[n]?.id ?? "").filter((id) => id && !i.started?.(id)).slice(0, 3);
  return up;
}

function pickNote(i: UpNextInput): UpNext | null {
  const read = (p: string) => !!i.reads[p]?.read;
  const pct = (p: string) => i.reads[p]?.pct ?? 0;

  // 1. The plan's next note, with what it schedules after it in the same session.
  for (const day of i.plan?.days ?? [])
    for (const s of day.sessions) {
      // A re-read comes back after a miss even though the note was read before.
      const at = s.items.findIndex((it) => it.kind === "note" && it.note && (!read(it.note) || it.title.startsWith("Re-read")));
      const item = s.items[at];
      const hit = item?.note ? findNote(i.catalog, item.note) : null;
      if (item && hit) {
        const reread = item.title.startsWith("Re-read") && read(hit.note.path);
        return { ...hit, reason: stop(item.reason), then: s.items.slice(at + 1).flatMap((x) => (x.problem ? [x.problem] : [])).slice(0, 3), pct: reread ? 0 : pct(hit.note.path), thenNotes: [], source: "plan", date: day.date, tag: reread || item.tag === "weak" ? "weak" : item.tag === "new" ? "new" : "progress", reread };
      }
    }

  // 2. The note behind today's first problem, when it isn't read yet.
  const p = i.next && !i.fresh ? i.catalog.problems.find((x) => x.id === i.next) : null;
  if (p) {
    const m = i.catalog.modules[p.module];
    const t = m?.techniques[p.technique];
    if (m && t?.note && !read(t.note)) {
      const hit = findNote(i.catalog, t.note);
      if (hit) return { ...hit, reason: `Your next problem, ${p.title}, uses ${midSentence(t.title)}, and this note teaches it`, then: [], pct: pct(t.note), thenNotes: [], source: "next", date: null, tag: "new", reread: false };
    }
  }

  // 3. The book in order: start here, then each module's notes.
  const guide = i.catalog.guide.find((n) => !read(n.path));
  if (guide)
    return {
      note: guide,
      module: null,
      technique: null,
      reason:
        i.catalog.guide[0] === guide && !Object.values(i.reads).some((r) => r.read)
          ? "New to coding interviews? This short note explains how the rounds work and how to prepare for them"
          : "The start-here notes come before the modules, and this is the next one you haven't read",
      then: [],
      thenNotes: [],
      pct: pct(guide.path),
      source: "book",
      date: null,
      tag: "new",
      reread: false,
    };
  for (const m of i.catalog.modules) {
    if (m.bank) continue;
    const note = m.notes.find((n) => !read(n.path));
    if (note) return { note, module: m, technique: m.techniques.find((t) => t.note === note.path) ?? null, reason: `It's the next note in ${midSentence(m.title)} that you haven't read`, then: [], pct: pct(note.path), thenNotes: [], source: "book", date: null, tag: "new", reread: false };
  }
  return null;
}
