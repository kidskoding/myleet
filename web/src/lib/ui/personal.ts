// Personalization renderers shared by Plan, Today, Skills, the workspace and Progress:
// the reason line, why chips, the session mix bar, the re-plan note,
// insights, trend and confidence, and the post-attempt "What this changes" block.
// Every sentence comes from the core (planner / skill model); these only lay it out.
import { sentenceCase } from "../display";
import { midSentence } from "../schedule";
import type { AttemptFeedback, Insight, Level, PlanItem, PlanNote, PlanTag, Skill, SkillLevel, WhyChip } from "../types";
import { tag, type TagKind } from "./bits";
import { html, raw, type SafeHtml } from "./html";
import { icon, isIcon } from "./icons";
import { markCompanies, type Marks } from "./emphasis";

export const TAG_OF: Record<PlanTag, { kind: TagKind; label: string; dot?: boolean }> = {
  review: { kind: "due", label: "Review" },
  weak: { kind: "weak", label: "Weak spot" },
  new: { kind: "new", label: "New topic" },
  progress: { kind: "progress", label: "In progress" },
  sharp: { kind: "sharp", label: "Keep sharp" },
  mock: { kind: "outline", label: "Mock", dot: false },
  check: { kind: "outline", label: "Check-in" },
  unseen: { kind: "outline", label: "Unseen check" },
};

/** A diagnostic verdict, the same on the results page and on Skills. */
const PLACEMENT_TAG: Record<Level, [TagKind, string]> = { strong: ["pass", "Strong"], spotted: ["progress", "Spotted"], shaky: ["due", "Shaky"], "start here": ["new", "Start here"] };
export const placementTag = (l: Level): SafeHtml => tag(...PLACEMENT_TAG[l]);

// A tag the core added before this file names it still renders, as a neutral one.
const OTHER_TAG: { kind: TagKind; label: string } = { kind: "outline", label: "Practice" };

export function reasonTag(t: PlanTag): SafeHtml {
  const o = TAG_OF[t] ?? OTHER_TAG;
  return tag(o.kind, o.label, o.dot === false ? { dot: false } : {});
}

/** Tag + one sentence. The single most important personalization component. */
export function reasonLine(it: Pick<PlanItem, "tag" | "reason">): SafeHtml {
  return html`<span class="reason">${reasonTag(it.tag)}<span>${it.reason}</span></span>`;
}

/** The 12 px reason line under a queue row's sub line. */
export const whyLine = (text: string): SafeHtml => html`<span class="why">${text}</span>`;

/** Catalog titles are Title Case ("Search On Answer"); chips show them in sentence case like the rest of the UI. */
const chipText = (t: string): string =>
  t.replace(/^(Weak spot: )(.+)$/, (_, a: string, x: string) => a + sentenceCase(x)).replace(/^(.+ leans on )(.+)$/, (_, a: string, x: string) => a + midSentence(x));

/** Up to three "why this one" chips under Today's next-up title. */
export function whyChips(chips: WhyChip[] | undefined, label = "Why this is next"): SafeHtml {
  const list = (chips ?? []).slice(0, 3);
  if (!list.length) return html``;
  return html`<ul class="chips" aria-label="${label}">${list.map(
    (c) => html`<li class="whychip">${isIcon(c.icon) ? icon(c.icon) : ""}${chipText(c.text)}</li>`,
  )}</ul>`;
}

/** Segments by minutes, coloured like each item's reason tag; always paired with text. */
export function mixBar(items: Pick<PlanItem, "tag" | "minutes">[], opts: { tall?: boolean } = {}): SafeHtml {
  return html`<span class="mix${opts.tall ? " tall" : ""}" aria-hidden="true">${items.map((i) => raw(`<i class="${i.tag}" style="flex:${Math.max(1, i.minutes)}"></i>`))}</span>`;
}

/** Plain text with `**two facts**` in bold. */
export function richText(s: string): SafeHtml {
  return html`${s.split("**").map((part, i) => (i % 2 ? html`<b>${part}</b>` : html`${part}`))}`;
}

export function insightList(list: Insight[]): SafeHtml {
  return html`<ul class="ins">${list.map((i) => html`<li>${isIcon(i.icon) ? icon(i.icon) : icon("circle-help")}<span>${richText(i.text.replace(/\.$/, ""))}</span></li>`)}</ul>`;
}

const NOTE_ICON: Record<string, Parameters<typeof icon>[0]> = {
  missed: "calendar-clock",
  away: "calendar-clock",
  great_day: "circle-check",
  over_budget: "scale",
  cram: "flag",
  date_passed: "calendar-days",
  backlog: "layers",
  offline: "wifi-off",
  no_date: "calendar-days",
};

/**
 * A note's title leads its body. A full sentence keeps its stop ("You've been away since
 * Friday."), so the capitalized body reads as the next sentence; a label gets a colon.
 */
const leadIn = (t: string): string => (/[.!?]$/.test(t) ? t : `${t.replace(/:$/, "")}:`);

/** Calm by design: ink on sunk, never amber, red or a toast. At most one at a time. */
export function replanNote(n: Pick<PlanNote, "kind" | "title" | "body"> & { actions?: PlanNote["actions"] }, opts: { dismiss?: boolean; link?: SafeHtml; marks?: Marks } = {}): SafeHtml {
  const m = opts.marks ?? {};
  return html`<div class="replan" role="status" data-note="${n.kind}" data-note-title="${n.title}">
    ${icon(NOTE_ICON[n.kind] ?? "calendar-clock")}
    <div><strong>${markCompanies(leadIn(n.title), m)}</strong> ${markCompanies(n.body.replace(/\.$/, ""), m)}</div>
    <div class="acts">${(n.actions ?? []).map(
      (a, i) =>
        html`<button type="button" class="btn ${i === 0 ? "btn-secondary" : "btn-ghost"} btn-sm" data-note-act="${a.kind}"${a.value !== undefined ? raw(` data-value="${a.value}"`) : ""}>${a.label}</button>`,
    )}${opts.link ?? ""}${opts.dismiss ? html`<button type="button" class="icon-btn x" data-note-dismiss aria-label="Dismiss">${icon("x")}</button>` : ""}</div>
  </div>`;
}

/** Notes are dismissed per event: the same title never comes back. */
export function noteDismissed(n: Pick<PlanNote, "kind" | "title">): boolean {
  try {
    return localStorage.getItem(`myleet:note:${n.kind}:${n.title}`) !== null;
  } catch {
    return false;
  }
}

export function dismissNote(n: Pick<PlanNote, "kind" | "title">): void {
  try {
    localStorage.setItem(`myleet:note:${n.kind}:${n.title}`, String(Date.now()));
  } catch {
    // Shows again next visit.
  }
}

/** Undo for a dismissal, so an undone action brings its note back. */
export function restoreNote(n: Pick<PlanNote, "kind" | "title">): void {
  try {
    localStorage.removeItem(`myleet:note:${n.kind}:${n.title}`);
  } catch {
    // Nothing stored, nothing to restore.
  }
}

export const LEVELS: SkillLevel[] = ["new", "shaky", "building", "solid", "strong"];
export const LEVEL_WORD: Record<SkillLevel, string> = { new: "New", shaky: "Shaky", building: "Building", solid: "Solid", strong: "Strong" };
export const levelIndex = (l: SkillLevel): number => LEVELS.indexOf(l);

/** `weak`: a flat trend on a weak spot isn't good news, so it says so. */
export function trend(t: Skill["trend"], recent = 4, weak = false): SafeHtml {
  if (t === "improving") return html`<span class="trend">${icon("trending-up")}Improving</span>`;
  if (t === "slipping") return html`<span class="trend down">${icon("trending-down")}Slipping</span>`;
  if (t === "flat") return html`<span class="trend">${icon("minus")}${weak ? "Not improving yet" : "Holding steady"}</span>`;
  return recent > 0 ? html`<span class="trend">${icon("circle-help")}Too early to tell</span>` : html``;
}

const SURE_WORD: Record<Skill["sureness"], string> = { none: "No attempts yet", first_read: "Early read from", fairly_sure: "Fairly sure, from", sure: "Based on" };
const SURE_BARS: Record<Skill["sureness"], number> = { none: 0, first_read: 1, fairly_sure: 2, sure: 3 };

/** Three bars plus words; the count is always visible. */
export function confidence(s: Pick<Skill, "sureness" | "recent">): SafeHtml {
  return html`<span class="conf" data-c="${SURE_BARS[s.sureness]}"><i aria-hidden="true"><b></b><b></b><b></b></i>${s.sureness === "none" ? SURE_WORD.none : `${SURE_WORD[s.sureness]} ${s.recent} ${s.recent === 1 ? "attempt" : "attempts"}`}</span>`;
}

const lvlVar = (l: SkillLevel) => `var(--lvl-${levelIndex(l)})`;

/**
 * The diagnosis update in the result sheet: the core's sentence, the level shift (or "No
 * change for this topic") and the trend. `role="status"` so it is announced once.
 */
export function whatThisChanges(fb: AttemptFeedback, opts: { href?: string; mastered?: boolean } = {}): SafeHtml {
  const moved = fb.after !== fb.before;
  // A level move outranks the clean-rate trend, so the chips and the label never disagree
  const shown = moved && fb.trend ? (levelIndex(fb.after) > levelIndex(fb.before) ? "improving" : "slipping") : fb.trend;
  // Mastery sits above the levels, so a steady level would read as nothing happening
  const text = opts.mastered ? `${LEVEL_WORD[fb.after]} is the top level, and passing a problem you'd never seen at that level makes the topic mastered` : fb.text;
  return html`<div class="upd" role="status">
    <h3>${icon("crosshair")}What this changes</h3>
    <p>${text}</p>
    <div class="shift">
      ${moved || opts.mastered ? html`<span class="lv lv-from" style="--lvl:${raw(lvlVar(fb.before))}">${LEVEL_WORD[fb.before]}</span>${icon("arrow-right")}` : ""}
      ${opts.mastered ? tag("pass", "Mastered") : html`<span class="lv${moved ? " lv-to" : ""}" style="--lvl:${raw(lvlVar(fb.after))}">${LEVEL_WORD[fb.after]}</span>`}
      ${moved || opts.mastered ? "" : html`<span class="text-muted">Same level as before</span>`}
      <span class="shift-end">${opts.mastered ? "" : trend(shown, 1)}${opts.href ? html`<a class="link text-small" href="${opts.href}">See ${sentenceCase(fb.technique_title)}</a>` : ""}</span>
    </div>
  </div>`;
}

/** "Target 25 min. You usually take 19." for the workspace bar. */
export function yourPace(targetMin: number, usualMin: number | null): SafeHtml {
  return usualMin
    ? html`<span class="yourpace">Target <b>${targetMin} min</b>. You usually take <b>${usualMin}</b></span>`
    : html`<span class="yourpace">Target <b>${targetMin} min</b></span>`;
}
