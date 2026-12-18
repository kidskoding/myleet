// The interviewer follow-up card on the result sheet after a clean pass: one question, three
// or four answers, and a Skip. Answering never blocks Next; a miss brings the problem back.
import { shuffled, type FollowUpResult } from "../../lib/follow-up";
import type { LearnLink } from "../../lib/learn-links";
import { followUpMissNote, followUpVerdict } from "../../lib/sheet-note";
import type { FollowUp, FollowUpPick } from "../../lib/types";
import { icon } from "./icons";
import { h } from "./ui";

export interface FollowUpCardOptions {
  followUp: FollowUp;
  pick: FollowUpPick;
  /** Orders the choices; the attempt id, so the order holds for this attempt. */
  seed: string;
  /** Records the answer and resolves to the earlier review date a miss leads to, if any. */
  record(result: FollowUpResult): Promise<string | null>;
  /** Called after Skip removes the card, to put focus back on the sheet. */
  onSkip(): void;
  /** The reading to offer after a wrong answer. */
  learn?: () => Promise<LearnLink | null>;
}

export function followUpCard(o: FollowUpCardOptions): HTMLElement {
  const f = o.followUp;
  const askId = `fu-${f.id}`;
  let answered = false;
  const opts = shuffled(f, o.seed).map((c) => {
    const mark = h("span", { class: "fu-mark", "aria-hidden": "true" });
    const el = h("button", { class: "fu-opt", type: "button" }, mark, h("span", {}, c.text));
    el.addEventListener("click", () => void answer(c.right, el));
    return { ...c, el, mark };
  });
  const result = h("div", { class: "fu-result" });
  const skip = h("button", { class: "btn btn-ghost btn-sm fu-skip", type: "button", onclick: () => void skipIt() }, "Skip");
  const card = h(
    "section",
    { class: "upd followup", "aria-labelledby": askId },
    h("h3", { html: `${icon("message-circle-question", 14)}Interviewer follow-up` }),
    o.pick.because ? h("p", { class: "fu-because" }, o.pick.because) : null,
    h("p", { class: "fu-ask", id: askId }, f.ask),
    h("div", { class: "fu-opts", role: "group", "aria-labelledby": askId }, opts.map((c) => c.el)),
    result,
    skip,
  );

  async function answer(right: boolean, chosen: HTMLButtonElement) {
    if (answered) return;
    answered = true;
    card.dataset["answered"] = right ? "right" : "missed";
    for (const c of opts) {
      // aria-disabled, not disabled, so focus stays on the answer that was just pressed.
      c.el.setAttribute("aria-disabled", "true");
      if (c.right) {
        c.el.classList.add("is-right");
        c.mark.innerHTML = icon("check", 14);
      }
    }
    if (!right) {
      chosen.classList.add("is-wrong");
      opts.find((c) => c.el === chosen)!.mark.innerHTML = icon("x", 14);
    }
    skip.remove();
    // The sheet is a polite live region, so these lines are read out as they land.
    const line = followUpVerdict(f.why, right);
    result.replaceChildren(h("p", { class: "fu-verdict" }, line));
    // The reading loads alongside the save, so both lines land together.
    const [due, read] = await Promise.all([o.record(right ? "right" : "missed").catch(() => null), right ? null : (o.learn?.().catch(() => null) ?? null)]);
    if (right) return;
    result.append(h("p", { class: "fu-next" }, followUpMissNote(due)));
    if (read) result.append(h("a", { class: "fu-read", href: read.href }, h("span", { html: icon("book-open", 16) }), read.text));
  }

  async function skipIt() {
    if (answered) return;
    answered = true;
    card.remove();
    o.onSkip();
    await o.record("skipped").catch(() => null);
  }

  return card;
}
