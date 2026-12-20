// The "Send feedback" dialog: one message to the Worker (POST /api/feedback), with the page
// it was sent from. Signed-in learners can agree to an email reply.
import { cachedMe } from "../account";
import { ISSUES_URL } from "../github";
import { html, render } from "./html";
import { icon } from "./icons";
import { closeDialog, openDialog } from "./overlay";

const MAX_CHARS = 4000;

type State = { step: "edit" | "sending" | "sent"; error?: string };

let dlg: HTMLDialogElement | undefined;

function errorText(status: number): string {
  if (status === 429) return "That's a lot of feedback in one hour. Please try again later";
  if (status === 400) return "That message didn't go through. Make sure it isn't empty, then try again";
  return "We couldn't send that. Your message is still here, so try again in a moment";
}

export function openFeedback(): void {
  if (!dlg?.isConnected) {
    dlg = document.createElement("dialog");
    dlg.className = "dlg feedback-dlg";
    dlg.setAttribute("aria-labelledby", "fb-h");
    document.body.append(dlg);
  }
  const d = dlg;
  const page = (location.pathname + location.search).slice(0, 500);
  const me = cachedMe();
  let text = "";
  let reply = false;

  const paint = (s: State) => {
    if (s.step === "sent") {
      render(
        d,
        html`<div class="dlg-head"><h2 id="fb-h" tabindex="-1">Thanks for the feedback</h2></div>
          <div class="dlg-body"><p>The person who builds myleet reads every message${reply ? ", and can reply to you by email" : ""}</p></div>
          <div class="dlg-actions"><button class="btn btn-primary" type="button" data-close>Done</button></div>`,
      );
      d.querySelector("[data-close]")?.addEventListener("click", () => closeDialog(d));
      d.querySelector<HTMLElement>("[data-close]")?.focus();
      return;
    }
    const busy = s.step === "sending";
    render(
      d,
      html`<form method="dialog" novalidate>
        <div class="dlg-head"><h2 id="fb-h">Send feedback</h2><button class="icon-btn" type="button" data-close aria-label="Close">${icon("x")}</button></div>
        <div class="dlg-body">
          <div class="field">
            <label for="fb-msg">What broke, what's confusing, or what you wish myleet did</label>
            <textarea class="input fb-msg" id="fb-msg" rows="6" maxlength="${MAX_CHARS}" ${busy ? "disabled" : ""} aria-describedby="fb-page">${text}</textarea>
            <p class="help" id="fb-page">We'll include the page you're on (<code>${page}</code>) with your message</p>
          </div>
          ${me ? html`<label class="fb-reply"><input type="checkbox" data-reply ${reply ? "checked" : ""} ${busy ? "disabled" : ""} /><span>It's OK to reply to me at ${me.user.email}</span></label>` : ""}
          ${s.error ? html`<p class="auth-alert" role="alert">${icon("circle-alert")}<span>${s.error}</span></p>` : ""}
          <p class="fb-alt">Prefer a public thread? <a href="${ISSUES_URL}" target="_blank" rel="noopener">Report an issue on GitHub</a></p>
        </div>
        <div class="dlg-actions">
          <button class="btn btn-ghost" type="button" data-close>Cancel</button>
          <button class="btn btn-primary" type="submit" data-send ${busy || !text.trim() ? "disabled" : ""}>${busy ? "Sending…" : s.error ? "Try again" : "Send"}</button>
        </div>
      </form>`,
    );
    const area = d.querySelector<HTMLTextAreaElement>("#fb-msg");
    const send = d.querySelector<HTMLButtonElement>("[data-send]");
    area?.addEventListener("input", () => {
      text = area.value;
      if (send) send.disabled = !text.trim();
    });
    d.querySelector<HTMLInputElement>("[data-reply]")?.addEventListener("change", (e) => {
      reply = (e.target as HTMLInputElement).checked;
    });
    d.querySelectorAll("[data-close]").forEach((b) => b.addEventListener("click", () => closeDialog(d)));
    d.querySelector("form")?.addEventListener("submit", (e) => {
      e.preventDefault();
      void submit();
    });
    if (!busy) {
      area?.focus();
      area?.setSelectionRange(text.length, text.length);
    }
  };

  const submit = async () => {
    if (!text.trim()) return;
    paint({ step: "sending" });
    try {
      const res = await fetch("/api/feedback", {
        method: "POST",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ message: text, page, reply: !!me && reply }),
      });
      paint(res.ok ? { step: "sent" } : { step: "edit", error: errorText(res.status) });
    } catch {
      paint({ step: "edit", error: errorText(0) });
    }
  };

  paint({ step: "edit" });
  openDialog(d);
  d.querySelector<HTMLElement>("#fb-msg")?.focus();
}
