// An interview's topic checklist: each big topic the company's list leans on, ready now
// (mastered, or ready from LeetCode history), done with its triage work by a date (Solid for
// a depth topic, one problem for a warm-up), practiced but not done yet, or waiting until after.
// A compact card beside the Plan headline and at the end of onboarding.
import { sentenceCase } from "../display";
import { companyLogo } from "../company-logos";
import type { PrepCover, PrepTopic } from "../types";
import { html, type SafeHtml } from "./html";
import { icon } from "./icons";
import { addDays, localDay } from "../streak";

const short = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString(undefined, { month: "short", day: "numeric" });
/** "today" and "tomorrow" read better than a date for the next two days. */
const dayWord = (d: string) => (d === localDay() ? "today" : d === addDays(localDay(), 1) ? "tomorrow" : short(d));
const onDay = (d: string) => (dayWord(d) === short(d) ? `on ${short(d)}` : dayWord(d));
/** Topics the card lists before "See all". */
const FIRST = 4;

// The Plan page redraws when its layout changes, which opening "See all" does, so the card
// remembers it was opened instead of snapping shut on the next paint.
let showAll = false;
if (typeof document !== "undefined")
  document.addEventListener(
    "toggle",
    (e) => {
      const d = e.target as HTMLElement;
      if (d instanceof HTMLDetailsElement && d.classList.contains("pg-more")) showAll = d.open;
    },
    true,
  );

/** Mastered, ready from LeetCode history, or `ready` in a plan made before topic mastery. */
export const topicReady = (t: Pick<PrepTopic, "status" | "from_leetcode">): boolean => t.status === "mastered" || t.status === "ready" || t.from_leetcode;

type State = "ready" | "soon" | "touched" | "late";
const state = (t: PrepTopic): State => (topicReady(t) ? "ready" : t.ready_by ? "soon" : t.practiced_by ? "touched" : "late");

/**
 * The checklist card: for an interview (`dream` false), measured against its date; for
 * dream companies with no interview near, measured against the plan's last day.
 */
export interface ChecklistCompany {
  slug: string;
  name: string;
}

export function prepChecklist(pc: PrepCover, companies: ChecklistCompany[], dream = false): SafeHtml {
  const n = pc.topics.length;
  const count = (s: State) => pc.topics.filter((t) => state(t) === s).length;
  const ready = count("ready");
  const soon = count("soon");
  const touched = count("touched");
  const missed = count("late");
  // Warm-ups get one problem, so they count apart from topics the plan takes to Solid.
  const warm = pc.topics.filter((t) => state(t) === "soon" && t.status === "warmup").length;
  const deep = soon - warm;
  const last = (key: "ready_by" | "practiced_by") => pc.topics.flatMap((t) => (t[key] ? [t[key] as string] : [])).sort().at(-1);
  const when = short(pc.date);
  const many = pc.company.includes(" and ");
  // "3 more" after some are ready, "3 of them" when none are yet.
  const more = (k: number) => (ready ? (k === 1 ? "one more" : `${k} more`) : k === 1 ? "one of them" : `${k} of them`);
  const others = (k: number) => (k === 1 ? "one other" : `${k} others`);
  const topics = (k: number) => (k === 1 ? "one topic" : `${k} topics`);
  // A count that opens a clause reads as a word, so "Jan 9. Two more" never looks like a date.
  const word = (k: number) => ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"][k] ?? `${k}`;
  const goal = (deep ? short(last("ready_by") ?? pc.date) : "") || when;
  // An interview's lead, once some topic still needs work and every one gets some.
  const prepLead = () => {
    const firm =
      deep && warm
        ? `The plan takes ${topics(deep)} to Solid and gives ${others(warm)} a warm-up problem before ${when}`
        : warm
          ? touched
            ? `The plan gives ${topics(warm)} a warm-up problem before ${when}`
            : `${ready ? "Each of the rest" : "Each topic"} gets a warm-up problem before ${when}, so nothing in the interview is completely new`
          : deep
            ? `The plan makes ${touched ? topics(deep) : ready ? "the rest" : "all of them"} Solid by ${goal}, ahead of ${when}`
            : "";
    if (!touched) return firm;
    const after = `Practice on ${word(touched)} more ${touched === 1 ? "topic" : "topics"} starts before ${when} and carries on after it. More time each day would get ${touched === 1 ? "it" : "them"} to Solid sooner`;
    return firm ? `${firm}. ${after}` : `${ready ? "The rest start" : "Every topic starts"} practice by ${short(last("practiced_by") ?? pc.date)}. More time each day would get ${touched === 1 ? "it" : "them"} to Solid before ${when}`;
  };
  // Rows say "continues" for a topic with attempts behind it, so the lead can't call them all new.
  const going = pc.topics.filter((t) => state(t) === "touched" && t.status === "started").length;
  const practice = going === 0 ? "starts practice on" : going === touched ? "keeps practicing" : "practices";
  // The count above says how many are ready; the sentence says what happens next.
  const lead = dream
    ? ready === n
      ? `Practice now keeps them sharp while you work through more of ${many ? "their" : `${pc.company}'s`} problems`
      : soon && touched
        ? `By ${when}, the plan gets ${more(soon)} to Solid and ${practice} ${others(touched)}`
        : soon
          ? `By ${when}, the plan gets ${more(soon)} to Solid`
          : touched
            ? `By ${when}, the plan ${practice} ${more(touched)}`
            : "The plan gets to them after your reviews and the topics you're working on now"
    : ready === n
      ? `The time before ${when} goes to more of ${pc.company}'s problems`
      : missed
        ? `At your current pace, ${missed === 1 ? "one topic waits" : `${missed} topics wait`} until after ${when}. A little more time each day would fit ${missed === 1 ? "it" : "them"} in first`
        : prepLead();
  // When new work turns to this interview, said when that's still ahead or started early.
  const start = dream
    ? ""
    : pc.starts && pc.starts > localDay()
      ? `New work turns to these topics on ${short(pc.starts)}${pc.early ? ". That's earlier than usual, because three weeks at your pace wouldn't get them all ready" : ""}`
      : pc.early && ready < n
        ? "The plan started on them early because three weeks at your pace wouldn't get them all ready"
        : "";
  const row = (t: PrepTopic) => {
    const st = state(t);
    // A topic with attempts behind it isn't starting; the plan keeps adding work to it.
    const begin = t.status === "started" ? "Practice continues" : "Practice starts";
    const text =
      st === "ready"
        ? t.status === "mastered"
          ? "Mastered, so it only gets reviews"
          : t.from_leetcode
            ? "Ready, based on your LeetCode history"
            : "Ready"
        : st === "soon"
          ? t.status === "warmup"
            ? `One warm-up problem ${onDay(t.ready_by as string)}`
            : `${t.status === "started" ? "In progress and Solid" : "Solid"} by ${dayWord(t.ready_by as string)}`
          : st === "touched"
            ? dream
              ? `${begin} ${dayWord(t.practiced_by as string)}`
              : `${begin} ${dayWord(t.practiced_by as string)} and carries on after ${when}`
            : dream
              ? `The plan reaches it after ${when}`
              : `It waits until after ${when}`;
    // One line per topic: a status mark, the name and a short date; the sentence is for
    // screen readers and the hover tip, which leaves out the reason already shown below.
    const tag =
      st === "ready"
        ? t.status === "mastered"
          ? "Mastered"
          : "Ready"
        : st === "soon"
          ? `${t.status === "warmup" ? "warm-up " : "Solid by "}${dayWord(t.ready_by as string)}`
          : st === "touched"
            ? `${t.status === "started" ? "continues" : "starts"} ${dayWord(t.practiced_by as string)}`
            : `after ${when}`;
    const mark = st === "soon" && t.status === "started" ? "half" : st === "soon" && t.status === "warmup" ? "warm" : st;
    // What your results in a topic show, under its name, for any that isn't ready yet.
    const why = !dream && st !== "ready" && t.why ? t.why.charAt(0).toUpperCase() + t.why.slice(1) : "";
    return html`<li class="pg-t pg-${st}" title="${text}"><span class="pg-mark pg-mark-${mark}" aria-hidden="true">${st === "ready" ? icon("check") : ""}</span><span class="pg-name">${sentenceCase(t.title)}</span>${pc.today === t.title && !tag.includes("today") ? html`<span class="pg-today">Today</span>` : ""}<span class="pg-when" aria-hidden="true">${tag}</span><span class="visually-hidden">${text}${why ? `. ${why}` : ""}</span>${why ? html`<span class="pg-why" aria-hidden="true">${why}</span>` : ""}</li>`;
  };
  // What's coming first, then what's ready, then what's further out.
  const rank: Record<State, number> = { soon: 0, touched: 1, late: 2, ready: 3 };
  const order = [...pc.topics].sort((a, b) => rank[state(a)] - rank[state(b)] || (a.ready_by ?? a.practiced_by ?? "").localeCompare(b.ready_by ?? b.practiced_by ?? ""));
  // Topics that wait until after an interview stay in view; everything else waits behind "See all".
  const pinned = dream ? [] : order.filter((t) => state(t) === "late");
  const first = [...pinned, ...order.filter((t) => !pinned.includes(t))].slice(0, Math.max(FIRST, pinned.length));
  const rest = order.filter((t) => !first.includes(t));
  // Each company's logo sits right before its name: "[logo] Meta and [logo] Google topics".
  const co = (c: ChecklistCompany) => html`<span class="pg-co">${companyLogo(c.slug)}${c.name}</span>`;
  const cos = companies.length ? companies : [];
  const joined = cos.map((c, i) => html`${i === 0 ? "" : i === cos.length - 1 ? " and " : ", "}${co(c)}`);
  const title = cos.length
    ? dream
      ? html`${joined} topics`
      : html`${joined} interview, ${when}`
    : html`${icon("flag")}${dream ? `${pc.company} topics` : `${pc.company} interview, ${when}`}`;
  return html`<section class="panel prep-goal" aria-labelledby="pg-h">
    <div class="pg-head"><h2 id="pg-h">${title}</h2></div>
    <p class="pg-count"><b>${ready} of ${n}</b> topics ready</p>
    <div class="pg-bar" role="progressbar" aria-label="Topics ready" aria-valuemin="0" aria-valuemax="${n}" aria-valuenow="${ready}" aria-valuetext="${ready} of ${n} topics ready"><span style="width:${((ready / n) * 100).toFixed(0)}%"></span><span class="pg-soon" style="width:${((deep / n) * 100).toFixed(0)}%"></span><span class="pg-warm" style="width:${((warm / n) * 100).toFixed(0)}%"></span><span class="pg-touched" style="width:${((touched / n) * 100).toFixed(0)}%"></span></div>
    <p class="pg-lead">${start ? `${lead}. ${start}` : lead}</p>
    <ul class="pg-topics">${first.map(row)}</ul>
    ${rest.length ? html`<details class="pg-more" ${showAll ? "open" : ""}><summary>See all ${n} topics</summary><ul class="pg-topics">${rest.map(row)}</ul></details>` : ""}
  </section>`;
}
