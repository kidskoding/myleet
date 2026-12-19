// Settings (/settings): every preference applies and saves as it changes.
import {
  ApiError,
  deleteAccount,
  resetProgress,
  fetchMe,
  fetchProviders,
  initials,
  listSessions,
  patchMe,
  revokeSession,
  sendCode,
  setPassword,
  signInMethods,
  startOAuth,
  verifyCode,
  type Me,
  type Provider,
  type SessionInfo,
} from "../lib/account";
import { codeDigits, parseCode } from "../lib/code";
import { passwordProblem, recentSignIn } from "../lib/password";
import { FAMILIES, familyOf, flavorName, isFlavor, isLight } from "../lib/flavors";
import { readPrefs, readTheme, setFamily, setMode, setTheme, updatePrefs, type Prefs } from "../lib/prefs";
import { exportEvents, importEvents, mergeEvents, readEvents } from "../lib/progress";
import { profileHref, ROUTES } from "../lib/routes";
import { clearDevice, unlinkDevice } from "../lib/sync";
import { html, render } from "../lib/ui/html";
import { icon, type IconName } from "../lib/ui/icons";
import { closeDialog, confirmDialog, openDialog, toast } from "../lib/ui/overlay";

const root = () => document.querySelector<HTMLElement>("[data-settings]");
const $ = <T extends Element = HTMLElement>(sel: string) => root()?.querySelector<T>(sel) ?? null;
const USERNAME_RE = /^[a-z0-9][a-z0-9_-]{2,29}$/;
const LIMITS: Record<string, [number, number]> = { "editor.fontSize": [12, 20], newPerDay: [0, 10] };

let me: Me | null = null;
let savedTimer: ReturnType<typeof setTimeout> | undefined;

function get(p: Prefs, path: string): unknown {
  return path.split(".").reduce<unknown>((o, k) => (o as Record<string, unknown> | undefined)?.[k], p);
}

function patchFor(path: string, value: unknown): Record<string, unknown> {
  const keys = path.split(".");
  return keys.reduceRight<unknown>((v, k) => ({ [k]: v }), value) as Record<string, unknown>;
}

function showSaved(state: "ok" | "err" | "idle"): void {
  const el = $("[data-saved]");
  if (!el) return;
  clearTimeout(savedTimer);
  el.classList.toggle("ok", state === "ok");
  el.classList.toggle("err", state === "err");
  if (state === "ok") render(el, html`${icon("check")}Saved`);
  else if (state === "err") render(el, html`${icon("triangle-alert")}Couldn't save to your account yet. Your changes are safe on this device, and we'll keep trying`);
  else render(el, html`Changes save as you go`);
  if (state === "ok") savedTimer = setTimeout(() => showSaved("idle"), 2000);
}

function changed(patch: Record<string, unknown>): void {
  updatePrefs(patch);
  // Signed out, the change is already saved here; signed in, account-sync reports back.
  if (!me) showSaved("ok");
}

function paintPrefs(): void {
  const p = readPrefs();
  for (const el of root()?.querySelectorAll<HTMLInputElement | HTMLSelectElement>("[data-pref]") ?? []) {
    const path = el.dataset.pref ?? "";
    if (path === "editor.vim") (el as HTMLInputElement).checked = p.editor.keymap === "vim";
    else if (el instanceof HTMLInputElement && el.type === "checkbox") el.checked = !!get(p, path);
    else el.value = String(get(p, path) ?? "");
  }
  for (const out of root()?.querySelectorAll<HTMLOutputElement>("[data-out]") ?? []) out.value = String(get(p, out.dataset.out ?? ""));
  paintAppearance();
  $("[data-codeprev]")?.classList.toggle("no-lig", !p.editor.ligatures);
  const codeprev = $<HTMLElement>("[data-codeprev]");
  if (codeprev) codeprev.style.fontSize = `${p.editor.fontSize}px`;
  const pub = $<HTMLInputElement>('[data-pref="publicProfile"]');
  if (pub) pub.disabled = !me;
  const mod = $("[data-mod]");
  if (mod) mod.textContent = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent) ? "⌘" : "Ctrl";
}

function paintAppearance(): void {
  const theme = readTheme();
  const fam = familyOf(theme);
  const shown: readonly string[] = isLight(theme) ? fam.light : fam.dark;
  for (const r of root()?.querySelectorAll<HTMLInputElement>('input[name="mode"]') ?? []) r.checked = r.value === (isLight(theme) ? "light" : "dark");
  for (const r of root()?.querySelectorAll<HTMLInputElement>('input[name="family"]') ?? []) r.checked = r.value === fam.id;
  for (const r of root()?.querySelectorAll<HTMLInputElement>('input[name="variant"]') ?? []) {
    r.checked = r.value === theme;
    const l = r.closest("label");
    if (l) l.hidden = !shown.includes(r.value);
  }
  const variants = $("[data-variants]");
  if (variants) variants.hidden = shown.length < 2;
  const name = $("[data-theme-name]");
  if (name) name.textContent = flavorName(theme);
}

const PROVIDERS: { id: Provider; label: string; icon: IconName; add: string }[] = [
  { id: "github", label: "GitHub", icon: "github", add: "Connect GitHub" },
  { id: "google", label: "Google", icon: "google", add: "Connect Google" },
  { id: "email", label: "Email code", icon: "mail", add: "" },
];

async function paintMethods(): Promise<void> {
  const el = $("[data-methods]");
  if (!el || !me) return;
  // Passwords sign in beside emailed codes, so they show where email sign-in is set up.
  const passwords = signInMethods(await fetchProviders()).email;
  if (!me) return;
  const have = new Set(me.providers);
  render(
    el,
    html`${PROVIDERS.map((p) => {
      const on = have.has(p.id);
      const detail = on
        ? p.id === "email"
          ? `${me?.user.email}, one-time sign-in codes`
          : `Connected, ${me?.user.email}`
        : p.id === "email"
          ? "Sign in with a one-time code sent to your email, whether or not you have a password"
          : `Uses ${me?.user.email}. Accounts link by verified email`;
      const action = on
        ? have.size + (passwords && me?.password ? 1 : 0) === 1
          ? html`<span class="text-small text-muted">Only method</span>`
          : html`<span class="text-small text-muted">Connected</span>`
        : p.id === "email"
          ? html`<span class="text-small text-muted">Available</span>`
          : html`<button class="btn btn-secondary btn-sm" type="button" data-connect="${p.id}">${p.add}</button>`;
      return html`<div class="meth"><span class="ic">${icon(p.icon)}</span><div><strong>${p.label}</strong><span class="d">${detail}</span></div>${action}</div>`;
    })}${
      passwords
        ? html`<div class="meth"><span class="ic">${icon("key-round")}</span><div><strong>Password</strong><span class="d">${
            me.password ? `You can sign in with ${me.user.email} and your password` : "Add a password to sign in without waiting for an email"
          }</span></div><button class="btn btn-secondary btn-sm" type="button" data-password>${me.password ? "Change password" : "Add password"}</button></div>`
        : ""
    }
    <div class="row"><div class="note" style="grid-column:1/-1">${icon("lock")}<span>Sign-in methods link to the same account when they share a verified email. To stop using one, sign out of its sessions below</span></div></div>`,
  );
}

function deviceName(ua: string): string {
  const browser = /Edg\//.test(ua) ? "Edge" : /Firefox\//.test(ua) ? "Firefox" : /Chrome\//.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : "A browser";
  const os = /iPhone/.test(ua) ? "iPhone" : /iPad/.test(ua) ? "iPad" : /Android/.test(ua) ? "Android" : /Mac OS X/.test(ua) ? "macOS" : /Windows/.test(ua) ? "Windows" : /Linux/.test(ua) ? "Linux" : "an unknown system";
  return `${browser} on ${os}`;
}

async function paintSessions(): Promise<void> {
  const el = $("[data-sessions]");
  if (!el || !me) return;
  if (!navigator.onLine) {
    render(el, html`<div class="sess"><span>Available when you're online</span></div>`);
    return;
  }
  let list: SessionInfo[];
  try {
    list = (await listSessions()).sessions;
  } catch {
    render(el, html`<div class="sess"><span>Couldn't load your sessions. <button class="link" type="button" data-reload-sessions>Try again</button></span></div>`);
    return;
  }
  list.sort((a, b) => Number(b.current) - Number(a.current) || b.created_at - a.created_at);
  const others = list.filter((s) => !s.current);
  render(
    el,
    html`${list.map(
      (s) =>
        html`<div class="sess"><strong>${deviceName(s.user_agent)}${s.current ? html`<span class="tag tag-new no-dot">This device</span>` : ""}</strong><span>Signed in ${new Date(s.created_at).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}</span>${
          s.current ? html`<button class="btn btn-ghost btn-sm" type="button" disabled>Current</button>` : html`<button class="btn btn-ghost btn-sm" type="button" data-revoke="${s.id}">Sign out</button>`
        }</div>`,
    )}${others.length ? html`<div class="sess" style="grid-template-columns:1fr"><button class="btn btn-secondary btn-sm" type="button" style="justify-self:start;grid-row:auto;grid-column:auto" data-revoke-others>Sign out everywhere else</button></div>` : ""}`,
  );
}

function paintProfile(): void {
  if (!me) return;
  const av = $("[data-set-avatar]");
  if (av) {
    if (me.user.avatar_url) render(av, html`<img src="${me.user.avatar_url}" alt="" width="44" height="44" referrerpolicy="no-referrer" />`);
    else av.textContent = initials(me.user);
  }
  const name = $<HTMLInputElement>("[data-set-name]");
  if (name && document.activeElement !== name) name.value = me.user.display_name ?? "";
  const user = $<HTMLInputElement>("[data-set-user]");
  if (user && document.activeElement !== user) user.value = me.user.username;
  const path = $("[data-profile-path]");
  if (path) path.textContent = profileHref(me.user.username);
}

let nameTimer: ReturnType<typeof setTimeout> | undefined;
let userTimer: ReturnType<typeof setTimeout> | undefined;

function userMsg(kind: "ok" | "bad" | "", text: string): void {
  const el = $("[data-user-msg]");
  if (!el) return;
  el.className = `field-msg ${kind}`;
  render(el, kind === "ok" ? html`${icon("check")}${text}` : html`${text}`);
  $("[data-set-user]")?.setAttribute("aria-invalid", kind === "bad" ? "true" : "false");
}

function onUsername(v: string): void {
  clearTimeout(userTimer);
  if (!me || v === me.user.username) return userMsg("", "");
  if (!USERNAME_RE.test(v)) return userMsg("bad", "Lowercase letters, numbers, and dashes only, 3 to 30 characters");
  userMsg("", "Checking");
  userTimer = setTimeout(async () => {
    try {
      me = await patchMe({ username: v });
      userMsg("ok", `Saved. Your profile is at ${profileHref(v)}`);
      paintProfile();
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) userMsg("bad", "That username is taken. Try another one");
      else if (e instanceof ApiError && e.status === 400) userMsg("bad", e.message || "That username isn't allowed");
      else userMsg("bad", "Couldn't save. Check your connection and try again");
    }
  }, 300);
}

function onName(v: string): void {
  clearTimeout(nameTimer);
  nameTimer = setTimeout(async () => {
    try {
      me = await patchMe({ display_name: v.trim() || null });
      showSaved("ok");
    } catch {
      showSaved("err");
    }
  }, 500);
}

async function exportLocal(): Promise<void> {
  const blob = await exportEvents();
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "events.jsonl";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

/** An events.jsonl file, or the events inside an account export. */
function extractEvents(text: string): string | null {
  const t = text.trim();
  if (!t) return null;
  try {
    const j = JSON.parse(t) as { t?: string; events_jsonl?: string; progress?: { events_jsonl?: string } };
    if (j && typeof j === "object" && !("t" in j)) return j.progress?.events_jsonl ?? j.events_jsonl ?? null;
  } catch {
    // Several lines: an events.jsonl.
  }
  return t;
}

async function importFile(file: File): Promise<void> {
  const events = extractEvents(await file.text());
  if (events === null) {
    toast("That file isn't an events.jsonl or a myleet export");
    return;
  }
  const before = await readEvents();
  const merged = mergeEvents(before, events);
  const count = (s: string) => s.split("\n").filter((l) => l.trim()).length;
  const added = count(merged) - count(before);
  const problems = new Set(
    events
      .split("\n")
      .map((l) => {
        try {
          return (JSON.parse(l) as { problem?: string }).problem ?? "";
        } catch {
          return "";
        }
      })
      .filter(Boolean),
  );
  if (added <= 0) {
    toast("Nothing new in that file. Your progress already has all of it");
    return;
  }
  const ok = await confirmDialog({
    title: "Import this progress?",
    body: `Adds ${added} events across ${problems.size} problems. Nothing already here is removed or changed`,
    confirm: "Import",
  });
  if (!ok) return;
  await importEvents(events);
  toast(`Imported ${added} events`);
}

/** When this device's session began, or null when the list can't be read (the Worker decides then). */
async function signedInAt(): Promise<number | null> {
  try {
    return (await listSessions()).sessions.find((s) => s.current)?.created_at ?? null;
  } catch {
    return null;
  }
}

async function passwordFlow(): Promise<void> {
  if (!me) return;
  const account = me;
  const had = !!account.password;
  const at = await signedInAt();
  const recent = at !== null && recentSignIn(at, Date.now());
  const providers = await fetchProviders();
  const d = document.createElement("dialog");
  d.className = "dlg pw-dlg";
  d.style.setProperty("--dlg-w", "460px");
  d.setAttribute("aria-labelledby", "pw-h");
  d.setAttribute("aria-describedby", "pw-d");
  const title = had ? "Change your password" : "Add a password";
  const field = (id: string, label: string, auto: string, help?: string) =>
    html`<div class="field"><label for="${id}">${label}</label><div class="pw-wrap"><input class="input" id="${id}" type="password" autocomplete="${auto}" aria-describedby="${id}-err${help ? ` ${id}-help` : ""}" /><button class="icon-btn pw-eye" type="button" data-eye aria-label="Show password" aria-pressed="false">${icon("eye")}</button></div>${
      help ? html`<p class="help" id="${id}-help">${help}</p>` : ""
    }<p class="err" id="${id}-err" hidden></p></div>`;

  const reauth = (note?: string) => {
    const again = signInMethods(providers).oauth.filter((p) => account.providers.includes(p));
    const name = { github: "GitHub", google: "Google" } as const;
    render(
      d,
      html`<div class="dlg-head"><h2 id="pw-h">Sign in again first</h2></div>
      <div class="dlg-body"><p id="pw-d">${note ?? "You signed in on this device more than 10 minutes ago. Sign in again so we know it's you, and then you can add a password here for the next 10 minutes"}</p></div>
      <div class="dlg-actions"><button class="btn btn-secondary" type="button" data-cancel>Cancel</button>${again.map(
        (p) => html`<button class="btn btn-primary" type="button" data-again="${p}">Sign in again with ${name[p]}</button>`,
      )}${!again.length && providers.email ? html`<button class="btn btn-primary" type="button" data-link>Email me a code</button>` : ""}</div>`,
    );
    d.querySelector("[data-cancel]")?.addEventListener("click", () => closeDialog(d));
    d.querySelectorAll<HTMLElement>("[data-again]").forEach((b) =>
      b.addEventListener("click", () => startOAuth(b.dataset.again as "github" | "google", `${ROUTES.settings}#signin`)),
    );
    d.querySelector<HTMLButtonElement>("[data-link]")?.addEventListener("click", async (e) => {
      const b = e.currentTarget as HTMLButtonElement;
      b.setAttribute("aria-busy", "true");
      try {
        await sendCode(account.user.email);
        codeStep();
      } catch (err) {
        reauth(
          err instanceof ApiError && err.status === 429
            ? "We've sent this address a lot of emails in the last hour. Wait a little, then try again"
            : "We couldn't send the code. Check your connection and try again",
        );
      }
    });
    d.querySelector<HTMLElement>("[data-cancel]")?.focus();
  };

  // Entering an emailed sign-in code opens a fresh session, which is all the 10-minute rule asks.
  let wrongs = 0;
  const codeStep = (fieldError?: string) => {
    render(
      d,
      html`<div class="dlg-head"><h2 id="pw-h">Enter the code</h2></div>
      <form novalidate><div class="dlg-body">
        <p id="pw-d">We sent a 6-digit code to ${account.user.email}. It works once and lasts 10 minutes</p>
        <div class="field"><label for="pw-code">Code</label><input class="input code-input" id="pw-code" type="text" inputmode="numeric" autocomplete="one-time-code" spellcheck="false" autocapitalize="off" placeholder="000000" aria-invalid="${fieldError ? "true" : "false"}" aria-describedby="pw-code-err" /><p class="err" id="pw-code-err" role="alert"></p></div>
        <button class="btn btn-ghost" type="button" data-resend>Send a new code</button>
      </div><div class="dlg-actions"><button class="btn btn-secondary" type="button" data-cancel>Cancel</button><button class="btn btn-primary" type="submit" data-confirm>Continue</button></div></form>`,
    );
    const input = d.querySelector<HTMLInputElement>("#pw-code");
    const f = d.querySelector("form");
    const confirm = d.querySelector<HTMLButtonElement>("[data-confirm]");
    if (fieldError) {
      requestAnimationFrame(() => {
        const err = d.querySelector<HTMLElement>("#pw-code-err");
        if (err) err.textContent = fieldError;
      });
    }
    d.querySelector("[data-cancel]")?.addEventListener("click", () => closeDialog(d));
    d.querySelector<HTMLButtonElement>("[data-resend]")?.addEventListener("click", async (e) => {
      const b = e.currentTarget as HTMLButtonElement;
      b.setAttribute("aria-busy", "true");
      b.disabled = true;
      try {
        await sendCode(account.user.email);
        wrongs = 0;
        codeStep();
        toast(`Sent a new code to ${account.user.email}. The earlier one no longer works`);
      } catch {
        codeStep("We couldn't send the code. Check your connection and try again");
      }
    });
    input?.addEventListener("input", () => {
      const digits = codeDigits(input.value);
      if (digits !== input.value) input.value = digits;
      if (digits.length === 6) f?.requestSubmit();
    });
    input?.focus();
    let checking = false;
    f?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const code = parseCode(input?.value ?? "");
      if (checking) return;
      if (!code) return codeStep("Enter the 6-digit code from the email");
      checking = true;
      if (input) input.readOnly = true;
      if (confirm) {
        confirm.setAttribute("aria-busy", "true");
        confirm.textContent = "Checking the code";
      }
      try {
        await verifyCode(account.user.email, code, "signin");
        form(false);
      } catch (err) {
        const tries = err instanceof ApiError && err.status === 400 ? err.triesLeft : undefined;
        if (tries === 0) {
          reauth(
            wrongs > 0
              ? "Too many wrong tries, so this code no longer works. Send a new one to keep going"
              : "This code has expired. Send a new one to keep going",
          );
        } else if (tries !== undefined) {
          wrongs += 1;
          codeStep(`That code isn't right. You have ${tries === 1 ? "1 try" : `${tries} tries`} left`);
        } else {
          codeStep("We couldn't reach myleet. Check your connection and try again");
        }
      }
    });
  };


  const form = (needCurrent: boolean, error?: string) => {
    render(
      d,
      html`<div class="dlg-head"><h2 id="pw-h">${title}</h2></div>
      <form novalidate><div class="dlg-body">
        <p id="pw-d">${
          had
            ? needCurrent
              ? "Enter your current password, then choose a new one"
              : "Choose a new password. You signed in a few minutes ago, so you don't need the old one"
            : `You'll sign in with ${account.user.email} and this password. Emailed codes and your other sign-in methods keep working`
        }</p>
        ${error ? html`<p class="auth-alert" role="alert">${icon("circle-alert")}<span>${error}</span></p>` : ""}
        ${needCurrent ? field("pw-cur", "Current password", "current-password") : ""}
        ${field("pw-new", "New password", "new-password", "At least 10 characters. A long phrase is easy to remember and hard to guess")}
      </div><div class="dlg-actions"><button class="btn btn-secondary" type="button" data-cancel>Cancel</button><button class="btn btn-primary" type="submit" data-save>${had ? "Change password" : "Add password"}</button></div></form>`,
    );
    const cur = d.querySelector<HTMLInputElement>("#pw-cur");
    const next = d.querySelector<HTMLInputElement>("#pw-new");
    const bad = (input: HTMLInputElement | null, msg: string | null) => {
      if (!input) return;
      input.setAttribute("aria-invalid", msg ? "true" : "false");
      const err = d.querySelector<HTMLElement>(`#${input.id}-err`);
      if (err) {
        err.hidden = !msg;
        err.textContent = msg ?? "";
      }
    };
    d.querySelector("[data-cancel]")?.addEventListener("click", () => closeDialog(d));
    d.querySelectorAll<HTMLButtonElement>("[data-eye]").forEach((eye) =>
      eye.addEventListener("click", () => {
        const input = eye.previousElementSibling as HTMLInputElement;
        const show = input.type === "password";
        input.type = show ? "text" : "password";
        eye.setAttribute("aria-pressed", String(show));
        eye.setAttribute("aria-label", show ? "Hide password" : "Show password");
        render(eye, icon(show ? "eye-off" : "eye"));
      }),
    );
    (cur ?? next)?.focus();
    d.querySelector("form")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      if (cur && !cur.value) {
        bad(cur, "Enter your current password");
        return cur.focus();
      }
      bad(cur, null);
      const problem = passwordProblem(next?.value ?? "");
      bad(next, problem);
      if (problem) return next?.focus();
      const save = d.querySelector<HTMLButtonElement>("[data-save]");
      save?.setAttribute("aria-busy", "true");
      if (save) save.disabled = true;
      try {
        await setPassword(next?.value ?? "", cur?.value || undefined);
        me = { ...account, password: true };
        void fetchMe(true);
        closeDialog(d);
        toast(had ? "Password changed" : "Password added. Next time you can sign in with it");
        void paintMethods();
      } catch (err) {
        const code = err instanceof ApiError ? err.code : undefined;
        if (code === "reauth") return reauth();
        if (code === "current_password") return form(true, "Enter your current password to change it");
        if (code === "wrong_password") {
          const typed = next?.value ?? "";
          form(true);
          const n = d.querySelector<HTMLInputElement>("#pw-new");
          if (n) n.value = typed;
          const c = d.querySelector<HTMLInputElement>("#pw-cur");
          bad(c, "That isn't your current password");
          return c?.focus();
        }
        form(
          needCurrent,
          err instanceof ApiError && err.status === 429
            ? "That's a lot of password tries. Wait 15 minutes, then try again"
            : err instanceof ApiError && err.status === 400
              ? "Use 10 to 128 characters for your new password"
              : "We couldn't reach the server, so your password didn't change. Try again in a moment",
        );
      }
    });
  };

  if (!had && !recent && at !== null) reauth();
  else form(had && !recent);
  d.addEventListener("close", () => d.remove());
  document.body.append(d);
  openDialog(d);
}
// Back would otherwise restore Settings from the cache with the dialog open and the button spinning.
const reloadOnRestore = (): void => window.addEventListener("pageshow", (e) => e.persisted && location.reload(), { once: true });

function resetFlow(): void {
  if (!me) return;
  const d = document.createElement("dialog");
  d.className = "dlg confirm-del";
  d.style.setProperty("--dlg-w", "500px");
  d.setAttribute("role", "alertdialog");
  d.setAttribute("aria-labelledby", "rc");
  d.setAttribute("aria-describedby", "rcd");
  render(
    d,
    html`<div class="dlg-head"><h2 id="rc">Reset your progress?</h2></div>
    <div class="dlg-body"><p id="rcd">This deletes, on our servers and in this browser:</p>
      <ul><li>Every attempt, review, and streak day</li><li>Your plan, goals, and practice schedule</li></ul>
      <p style="margin-top:var(--space-3)">Your account, sign-in, and calendar connection stay, and you start again from setup. It can't be undone, so download your data first if you want a copy</p>
      <label for="rc-in">Type <code>reset</code> to confirm</label>
      <input class="input" id="rc-in" autocomplete="off" spellcheck="false" autocapitalize="off" style="margin-top:var(--space-2)" />
      <p class="err" data-rst-err hidden style="margin-top:var(--space-2);font-size:var(--text-xs);color:var(--fail);font-weight:600"></p>
    </div>
    <div class="dlg-actions"><a class="btn btn-ghost" href="/api/me/export" download>Download data</a><button class="btn btn-secondary" type="button" data-cancel autofocus>Cancel</button><button class="btn btn-danger" type="button" data-confirm disabled>Reset progress</button></div>`,
  );
  const input = d.querySelector<HTMLInputElement>("#rc-in");
  const confirm = d.querySelector<HTMLButtonElement>("[data-confirm]");
  input?.addEventListener("input", () => {
    if (confirm) confirm.disabled = input.value.trim().toLowerCase() !== "reset";
  });
  d.querySelector("[data-cancel]")?.addEventListener("click", () => closeDialog(d));
  confirm?.addEventListener("click", async () => {
    confirm.setAttribute("aria-busy", "true");
    try {
      await resetProgress();
      await clearDevice(true);
      reloadOnRestore();
      location.assign(ROUTES.onboarding);
    } catch {
      confirm.removeAttribute("aria-busy");
      const err = d.querySelector<HTMLElement>("[data-rst-err]");
      if (err) {
        err.hidden = false;
        err.textContent = "Couldn't reach the server, so nothing was reset. Try again in a moment";
      }
    }
  });
  d.addEventListener("close", () => d.remove());
  document.body.append(d);
  openDialog(d);
}

function deleteFlow(): void {
  if (!me) return;
  const username = me.user.username;
  const d = document.createElement("dialog");
  d.className = "dlg confirm-del";
  d.style.setProperty("--dlg-w", "500px");
  d.setAttribute("role", "alertdialog");
  d.setAttribute("aria-labelledby", "dc");
  d.setAttribute("aria-describedby", "dcd");
  render(
    d,
    html`<div class="dlg-head"><h2 id="dc">Delete your account?</h2></div>
    <div class="dlg-body"><p id="dcd">This removes from our servers:</p>
      <ul><li>Your synced progress and every attempt in it</li><li>Your public profile at ${profileHref(username)}</li><li>Sign-in methods, sessions, and settings</li></ul>
      <p style="margin-top:var(--space-3)">It can't be undone, and this browser's copy is cleared too. Download your data first if you want a copy</p>
      <label for="dc-in">Type <code>${username}</code> to confirm</label>
      <input class="input" id="dc-in" autocomplete="off" spellcheck="false" autocapitalize="off" style="margin-top:var(--space-2)" />
      <p class="err" data-del-err hidden style="margin-top:var(--space-2);font-size:var(--text-xs);color:var(--fail);font-weight:600"></p>
    </div>
    <div class="dlg-actions"><a class="btn btn-ghost" href="/api/me/export" download>Download data</a><button class="btn btn-secondary" type="button" data-cancel autofocus>Cancel</button><button class="btn btn-danger" type="button" data-confirm disabled>Delete account</button></div>`,
  );
  const input = d.querySelector<HTMLInputElement>("#dc-in");
  const confirm = d.querySelector<HTMLButtonElement>("[data-confirm]");
  input?.addEventListener("input", () => {
    if (confirm) confirm.disabled = input.value.trim() !== username;
  });
  d.querySelector("[data-cancel]")?.addEventListener("click", () => closeDialog(d));
  confirm?.addEventListener("click", async () => {
    confirm.setAttribute("aria-busy", "true");
    try {
      await deleteAccount();
      unlinkDevice();
      await clearDevice(false);
      reloadOnRestore();
      location.assign(ROUTES.home);
    } catch {
      confirm.removeAttribute("aria-busy");
      const err = d.querySelector<HTMLElement>("[data-del-err]");
      if (err) {
        err.hidden = false;
        err.textContent = "Couldn't reach the server, so nothing was deleted. Try again in a moment";
      }
    }
  });
  d.addEventListener("close", () => d.remove());
  document.body.append(d);
  openDialog(d);
}

function onChange(e: Event): void {
  if (!root()) return;
  const el = e.target as HTMLInputElement | HTMLSelectElement;
  if (el.name === "mode" || el.name === "family" || el.name === "variant") {
    const fam = FAMILIES.find((f) => f.id === el.value);
    if (el.name === "mode") setMode(el.value === "light" ? "light" : "dark");
    else if (fam) setFamily(fam);
    else if (isFlavor(el.value)) setTheme(el.value);
    showSaved("ok");
    return;
  }
  if (el.matches("[data-import]")) {
    const f = (el as HTMLInputElement).files?.[0];
    if (f) void importFile(f);
    (el as HTMLInputElement).value = "";
    return;
  }
  const path = el.dataset.pref;
  if (!path) return;
  let value: unknown = el instanceof HTMLInputElement && el.type === "checkbox" ? el.checked : el.value;
  if (path === "editor.vim") return changed({ editor: { keymap: value ? "vim" : "standard" } });
  if (path === "editor.indent" || path.startsWith("timeTargets.")) value = Number(value);
  changed(patchFor(path, value));
  paintPrefs();
}

function onClick(e: MouseEvent): void {
  if (!root()) return;
  const t = e.target as Element;
  const step = t.closest<HTMLElement>("[data-step]");
  const revoke = t.closest<HTMLElement>("[data-revoke]");
  const connect = t.closest<HTMLElement>("[data-connect]");
  if (step) {
    const path = step.dataset.step ?? "";
    const [lo, hi] = LIMITS[path] ?? [0, 99];
    const next = Math.max(lo, Math.min(hi, Number(get(readPrefs(), path)) + Number(step.dataset.by)));
    changed(patchFor(path, next));
    paintPrefs();
  } else if (revoke?.dataset.revoke) {
    revoke.setAttribute("aria-busy", "true");
    void revokeSession(revoke.dataset.revoke)
      .then(() => (toast("Signed out on that device"), paintSessions()))
      .catch(() => toast("Couldn't sign that device out. Try again"));
  } else if (t.closest("[data-revoke-others]")) {
    void listSessions()
      .then(({ sessions }) => Promise.all(sessions.filter((s) => !s.current).map((s) => revokeSession(s.id))))
      .then(() => (toast("Signed out everywhere else"), paintSessions()))
      .catch(() => toast("Couldn't sign out every device. Try again"));
  } else if (t.closest("[data-reload-sessions]")) void paintSessions();
  else if (connect?.dataset.connect) startOAuth(connect.dataset.connect as "github" | "google", `${ROUTES.settings}#signin`);
  else if (t.closest("[data-export-local]")) void exportLocal();
  else if (t.closest("[data-delete]")) deleteFlow();
  else if (t.closest("[data-reset]")) resetFlow();
  else if (t.closest("[data-password]")) void passwordFlow();
}

function onInput(e: Event): void {
  const el = e.target as HTMLInputElement;
  if (!root()) return;
  if (el.matches("[data-set-user]")) {
    const v = el.value.toLowerCase();
    if (v !== el.value) el.value = v;
    onUsername(v);
  } else if (el.matches("[data-set-name]")) onName(el.value);
}

let observer: IntersectionObserver | undefined;
function trackSections(): void {
  observer?.disconnect();
  const links = [...(root()?.querySelectorAll<HTMLAnchorElement>(".side a") ?? [])];
  const mark = (id: string) => links.forEach((a) => a.setAttribute("aria-current", String(a.hash === `#${id}`)));
  observer = new IntersectionObserver(
    (entries) => {
      const top = entries.filter((x) => x.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
      if (top) mark(top.target.id);
    },
    { rootMargin: "-60px 0px -60% 0px" },
  );
  root()?.querySelectorAll(".grp > h2, .danger h2").forEach((h) => observer?.observe(h));
  mark(location.hash.slice(1) || "profile");
}

async function init(): Promise<void> {
  if (!root()) return;
  paintPrefs();
  trackSections();
  me = await fetchMe();
  document.documentElement.dataset.auth = me ? "in" : "out";
  paintPrefs();
  const lc = $("[data-lc-settings]");
  if (lc && !lc.dataset.mounted) {
    lc.dataset.mounted = "1";
    void import("../lib/ui/leetcode-connect").then((m) => m.mountLeetcodePanel(lc, { rows: true }));
  }
  if (me) {
    paintProfile();
    void paintMethods();
    void paintSessions();
  }
}

document.addEventListener("change", onChange);
document.addEventListener("click", onClick);
document.addEventListener("input", onInput);
document.addEventListener("astro:page-load", () => void init());
addEventListener("myleet:prefs-saved", (e) => root() && showSaved((e as CustomEvent<{ ok: boolean }>).detail.ok ? "ok" : "err"));
addEventListener("myleet:prefs", () => root() && paintPrefs());
addEventListener("myleet:theme", () => root() && paintPrefs());
addEventListener("online", () => root() && void paintSessions());
