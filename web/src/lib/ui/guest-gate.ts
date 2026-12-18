// What a signed-out visitor sees on Today, Plan and Progress. Personalization is the reason
// to sign up, so a guest gets an invitation (no diagnostic yet) or their diagnostic results
// with a sign-up button, never a personal queue, countdown or plan.
import { signinHref } from "../gate";
import { companyLogo } from "../company-logos";
import { midSentence } from "../schedule";
import { ROUTES } from "../routes";
import type { Level } from "../types";
import { html, type SafeHtml } from "./html";

export type GuestMode = "member" | "invite" | "results";

export const guestMode = (signed: boolean, diagnosticDone: boolean): GuestMode => (signed ? "member" : diagnosticDone ? "results" : "invite");

/** One-time flag: a guest saw their results, so after sign-up Today welcomes them. */
export const WELCOME_KEY = "myleet:welcome";

const list = (xs: string[]): string => (xs.length < 2 ? (xs[0] ?? "") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);

/** "You're solid on arrays and hashing, and sliding window is where you'll grow fastest. Two pointers is next" */
export function resultsLine(items: { topic: string; level: Level }[], name: (topic: string) => string): string {
  const by = (l: Level) => items.filter((i) => i.level === l).map((i) => midSentence(name(i.topic)));
  const strong = by("strong").slice(0, 2);
  const spotted = by("spotted").slice(0, 2);
  const grow = [...by("shaky"), ...by("start here")];
  const [first, second] = grow;
  const a = strong.length
    ? `You're solid on ${list(strong)}`
    : spotted.length
      ? `You recognized ${list(spotted)} right away`
      : "Nothing is locked in yet, and that's a perfectly good place to start";
  if (!first) {
    if (!strong.length && spotted.length) return `${a}, so your plan starts by having you code ${spotted.length > 1 ? "them" : "it"}`;
    return `${a}, so your plan starts with the patterns asked most often in interviews`;
  }
  const b = strong.length ? `, and ${first} is where you'll grow fastest` : `, and ${first} is where we'll begin`;
  return `${a}${b}${second ? `. ${second.charAt(0).toUpperCase() + second.slice(1)} is next` : ""}`;
}

export const signupToToday = (): string => `${signinHref(ROUTES.today)}&mode=signup`;

/** The diagnostic invitation, aimed at their target company when onboarding named one. */
export function inviteCopy(company: string | null): SafeHtml {
  return html`Let's start with a short <strong>diagnostic</strong>, so we can see what you already know and where to focus${company ? ` as you work toward ${company}` : ""}`;
}

const INVITE_STEPS: [string, string][] = [
  ["About 15 minutes", "A few quick warm-up questions, then two or three real interview problems you code and run yourself"],
  ["Your map, topic by topic", "You'll see what you already know and where you'll grow fastest"],
  ["A plan built for you", "Each day builds on what you know and fits the time you have"],
];

/** Numbered step cards: a title and a one-line description each. */
/** Numbered only when the items happen in order; a list of features gets plain markers. */
export const gateSteps = (steps: [string, string][], numbered = true): SafeHtml => html`<ol class="gate-steps${numbered ? "" : " is-plain"}">${steps.map(([t, d]) => html`<li><strong>${t}</strong><span>${d}</span></li>`)}</ol>`;

/** A labelled preview of the personal Today a learner gets after the diagnostic. */
function todayExample(company: string | null, slug: string | null): SafeHtml {
  const co = company ?? "Meta";
  const logo = companyLogo(company ? (slug ?? "meta") : "meta");
  const row = (title: string, kind: "due" | "weak" | "new", tag: string, why: string) =>
    html`<li><div><strong>${title}</strong><span>${why}</span></div><span class="eg-tag ${kind}">${tag}</span></li>`;
  return html`<figure class="gate-eg-today" aria-label="Example of your Today after the diagnostic">
    <div class="eg-window" aria-hidden="true"><i class="r"></i><i class="y"></i><i class="g"></i><span>Example: Today after the diagnostic</span></div>
    <div class="eg-body">
      <p class="eg-hello">Good evening</p>
      <p class="eg-note">Today we're focusing on <strong>sliding window</strong>, your weakest spot right now. Your <span class="co-inline">${logo}<strong>${co}</strong></span> interview is <strong>12 days</strong> away, so we'll start with two quick reviews and then work through three window problems</p>
      <div class="eg-ready"><div class="eg-ready-top"><span class="eg-ready-h">Ready for <span class="co-inline">${logo}${co}</span></span><strong>62%</strong></div><div class="eg-bar"><span style="width:62%"></span></div></div>
      <ul class="eg-queue">
        ${row("Longest Substring Without Repeating Characters", "due", "Review", "You needed a hint here 6 days ago, so a clean pass puts it one step from mastered")}
        ${row("Minimum Window Substring", "weak", "Weak spot", "It drills the shrink step you missed on Tuesday, one level harder")}
        ${row("Sliding Window Maximum", "new", "New", "Next in sliding window, and it shows up in " + co + "'s set")}
      </ul>
    </div>
  </figure>`;
}

export function todayInvite(greet: string, company: string | null = null, slug: string | null = null): SafeHtml {
  return html`<div class="gate-split"><section class="gate" aria-labelledby="greet"><h1 id="greet">${greet}</h1><p class="lede">${inviteCopy(company)}</p>${gateSteps(INVITE_STEPS)}
    <div class="gate-actions"><a class="btn btn-primary btn-lg" href="${ROUTES.diagnostic}">Take the diagnostic</a><a class="btn btn-ghost btn-lg" href="${ROUTES.learn}" data-skip-placement>Skip and start at module 1</a></div></section>${todayExample(company, slug)}</div>`;
}

/** The problem a guest's plan opens with, as its Today row. `started` once they've practiced since the diagnostic. */
export interface GuestFirst {
  title: string;
  row: SafeHtml;
  started: boolean;
}

export function firstProblemCopy(f: Pick<GuestFirst, "title" | "started">): SafeHtml {
  return f.started
    ? html`Next in your plan is <strong>${f.title}</strong>. Everything you've solved so far moves to your account when you sign up`
    : html`First up is <strong>${f.title}</strong>, and you can try it right now. Anything you solve here moves to your account when you sign up`;
}

export function todayResults(greet: string, line: string, first: GuestFirst | null = null): SafeHtml {
  return html`<section class="gate" aria-labelledby="greet"><h1 id="greet">${greet}</h1><p class="lede">${line}</p>
    ${first ? html`<div class="gate-first"><p>${firstProblemCopy(first)}</p><ol class="panel queue" aria-label="Your first problem">${first.row}</ol></div>` : ""}
    <p>Make a free account and we'll turn these results into your plan. You'll know what to practice each day and when each problem comes back for review, on a schedule that fits your week</p>
    <div class="gate-actions"><a class="btn btn-primary btn-lg" href="${signupToToday()}">Create your free account to start your plan</a><a class="link" href="${ROUTES.diagnostic}">See your full results</a></div></section>`;
}

const GIVES: Record<"plan" | "progress", { h: string; lede: SafeHtml; steps: [string, string][] }> = {
  plan: {
    h: "Your plan",
    lede: html`Tell us what you're working toward and when you're free, and we'll plan out your days. With an interview coming up, we'll pace things so you're <strong>ready by the date</strong>. Aiming for a dream company? We'll help you build a <strong>steady routine</strong> you can keep up week after week`,
    steps: [
      ["Built for what you're working toward", "An interview on a date, a few dream companies, the topics you want to get better at, or all of them at once"],
      ["Fits your availability", "Practice lands in the hours you say you have each week"],
      ["Starts where you're weakest", "Your diagnostic results decide what comes first"],
    ],
  },
  progress: {
    h: "Your progress",
    lede: html`Everything you practice is <strong>saved to your account</strong>, so you can pick up on any device right where you left off`,
    steps: [
      ["Your streak", "How many days in a row you've practiced, always in the top bar"],
      ["Topic by topic", "See which patterns feel solid and which ones still need work"],
      ["Reviews coming due", "Each clean solve moves a problem up a level and brings it back a little later, until you've mastered it"],
    ],
  },
};

/** Plan and Progress for a guest: what they get after signing up, laid out like the Today invitation. */
export function featureGate(kind: "plan" | "progress", diagnosticDone: boolean): SafeHtml {
  const g = GIVES[kind];
  return html`<section class="gate" aria-labelledby="gate-h"><h1 id="gate-h">${g.h}</h1><p class="lede">${g.lede}</p>${gateSteps(g.steps, false)}
    <div class="gate-actions"><a class="btn btn-primary btn-lg" href="${signupToToday()}">Create your free account</a>${
      kind === "progress"
        ? html`<a class="btn btn-ghost btn-lg" href="${ROUTES.learn}">Browse the modules</a>`
        : diagnosticDone
          ? ""
          : html`<a class="link" href="${ROUTES.diagnostic}">Take the diagnostic first</a>`
    }</div></section>`;
}
