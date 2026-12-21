// Personalization renderers shared by Plan, Today, Skills, the workspace and Progress:
// the reason line, why chips, the session mix bar, forecast rows, the re-plan note,
// insights, trend and confidence, and the post-attempt "What this changes" block.
// Every sentence comes from the core (planner / skill model); these only lay it out.
import { sentenceCase } from "../display";
import { fmtM, midSentence } from "../schedule";
import type { AttemptFeedback, Forecast, Insight, Level, PlanFixes, PlanItem, PlanNote, PlanTag, Skill, SkillLevel, WhyChip } from "../types";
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

export interface ForecastOpts {
  /** `YYYY-MM-DD` the forecast runs to; null = a rolling four weeks. */
  date: string | null;
  fixes?: PlanFixes | null;
  /** Show fix links ("Use 1 h 30 on weekdays"). */
  fix?: boolean;
  /** Shared bar scale; defaults to the largest goal or projection in `rows`. */
  scale?: number;
}

const shortDate = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString(undefined, { month: "short", day: "numeric" });

/** A forecast row's status: behind at the date, still building on a plan with no date, or on track. */
export function paceStatus(f: Forecast): SafeHtml {
  if (f.status === "behind") return html`<span class="pace-st behind">${icon("trending-down")}Behind by ${f.behind_by}</span>`;
  if (f.status === "open") {
    const adds = f.projected > f.started_now;
    return html`<span class="pace-st">${icon(adds ? "trending-up" : "clock-3")}${adds ? "Underway" : "Comes later"}</span>`;
  }
  return html`<span class="pace-st">${icon("circle-check")}On track</span>`;
}

/**
 * One row per target technique. "Behind by N" means short by N problems at the date if
 * you keep to the plan: the one definition used everywhere.
 */
export function forecastRows(rows: Forecast[], o: ForecastOpts): SafeHtml {
  const scale = o.scale ?? Math.max(1, ...rows.map((r) => Math.max(r.goal, r.projected))) * 1.12;
  const when = o.date ? `by ${shortDate(o.date)}` : "in 4 weeks";
  const pct = (n: number) => `${((Math.max(0, n) / scale) * 100).toFixed(1)}%`;
  return html`${rows.map((f) => {
    const mastered = Math.min(f.mastered_now ?? 0, f.started_now);
    const climbing = f.started_now - mastered;
    const added = Math.max(0, f.projected - f.started_now);
    const behind = f.behind_by > 0;
    const fx = o.fixes?.techniques.find((t) => t.module === f.module && t.technique === f.technique);
    const fixLink = !behind || !o.fix || !o.fixes
      ? ""
      : fx?.weekday_minutes
        ? html`<button type="button" class="fix" data-fix="${fx.weekday_minutes}">Use ${fmtM(fx.weekday_minutes)} on weekdays</button>`
        : html`<span>Even 2 h on weekdays won't get there in time</span>`;
    return html`<div class="fc-row${behind ? " is-behind" : ""}">
      <span class="nm">${sentenceCase(f.title)}${f.companies.length ? html`<small>${f.companies.slice(0, 2).join(", ")}</small>` : ""}</span>
      <div class="fc-bar" role="img" aria-label="${sentenceCase(f.title)}: ${f.started_now} started now, ${f.projected} ${when}, ${f.goal} needed"><span class="m" style="width:${pct(mastered)}"></span><span class="c" style="width:${pct(climbing)}"></span><span class="p" style="width:${pct(added)}"></span><i class="need" style="left:${pct(f.goal)}"></i></div>
      ${paceStatus(f)}
      ${behind || f.status === "open" ? html`<span class="detail"><span>${f.projected} of ${f.goal} ${when}</span>${fixLink}</span>` : ""}
    </div>`;
  })}`;
}

export const forecastKey = (): SafeHtml =>
  html`<div class="fc-key" aria-hidden="true"><span><i class="m"></i>Mastered</span><span><i class="c"></i>Leveling up</span><span><i class="p"></i>Added by the plan</span><span><i class="need"></i>Needed</span></div>`;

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
export function whatThisChanges(fb: AttemptFeedback, opts: { href?: string } = {}): SafeHtml {
  const moved = fb.after !== fb.before;
  // A level move outranks the clean-rate trend, so the chips and the label never disagree
  const shown = moved && fb.trend ? (levelIndex(fb.after) > levelIndex(fb.before) ? "improving" : "slipping") : fb.trend;
  return html`<div class="upd" role="status">
    <h3>${icon("crosshair")}What this changes</h3>
    <p>${fb.text}</p>
    <div class="shift">
      ${moved ? html`<span class="lv lv-from" style="--lvl:${raw(lvlVar(fb.before))}">${LEVEL_WORD[fb.before]}</span>${icon("arrow-right")}` : ""}
      <span class="lv${moved ? " lv-to" : ""}" style="--lvl:${raw(lvlVar(fb.after))}">${LEVEL_WORD[fb.after]}</span>
      ${moved ? "" : html`<span class="text-muted">Same level as before</span>`}
      <span class="shift-end">${trend(shown, 1)}${opts.href ? html`<a class="link text-small" href="${opts.href}">See ${sentenceCase(fb.technique_title)}</a>` : ""}</span>
    </div>
  </div>`;
}

/** "Target 25 min. You usually take 19." for the workspace bar. */
export function yourPace(targetMin: number, usualMin: number | null): SafeHtml {
  return usualMin
    ? html`<span class="yourpace">Target <b>${targetMin} min</b>. You usually take <b>${usualMin}</b></span>`
    : html`<span class="yourpace">Target <b>${targetMin} min</b></span>`;
}
