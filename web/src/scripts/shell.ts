// The app shell: theme, keys, top bar state, banners, account bootstrap, service worker,
// reminders. Runs once per full load; `astro:page-load` refreshes per-page state.
import { navigate } from "astro:transitions/client";
import { AUTH_ERRORS, cachedMe, fetchMe, initials, takeReturn, type Me } from "../lib/account";
import { afterSignIn, needsSetup, signinHref } from "../lib/gate";
import { applyFontPrefs, applyMotionPref, applyTheme, readPrefs } from "../lib/prefs";
import { disablePush, enablePush, pushOn, pushSupported, syncPush } from "../lib/push";
import { readRemindPlan, reminderSchedule, reminderSupport, showReminder } from "../lib/reminders";
import { ISSUES_URL, paintStars, REPO_URL } from "../lib/github";
import { ROUTES } from "../lib/routes";
import { localDay, readStreak, STREAK_MILESTONES, streakNow } from "../lib/streak";
import { html } from "../lib/ui/html";
import { icon } from "../lib/ui/icons";
import { hideBanner, installDrawerGuard, showBanner, toast } from "../lib/ui/overlay";

export const isMac = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);

const $ = <T extends Element = HTMLElement>(sel: string, root: ParentNode = document) => root.querySelector<T>(sel);

/** A company mark that loaded drops its lettered tile, so the letters can't show through it; one that failed becomes the tile. */
function settleLogo(img: EventTarget | null): void {
  if (!(img instanceof HTMLImageElement) || !img.classList.contains("co-logo") || !img.complete) return;
  const tile = /^url\("(.*)"\)$/.exec(img.style.backgroundImage)?.[1];
  if (img.naturalWidth) img.style.backgroundImage = "none";
  else if (tile) img.src = tile;
}

function typing(): boolean {
  const a = document.activeElement as HTMLElement | null;
  if (!a) return false;
  return /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) || a.isContentEditable || !!a.closest(".cm-editor");
}

function dialogOpen(): boolean {
  return !!document.querySelector("dialog[open]");
}

export const openPalette = () => import("./palette").then((m) => m.openPalette());
export const openShortcuts = () => import("./shortcuts").then((m) => m.openShortcuts());
export const openFeedback = () => import("../lib/ui/feedback").then((m) => m.openFeedback());
export const openSignIn = (error?: string) =>
  import("./auth-ui").then((m) => m.openSignIn(error ? { error } : { mode: "signin" }));

const G_ROUTES: Record<string, string> = {
  t: ROUTES.today,
  s: ROUTES.plan,
  l: ROUTES.learn,
  c: ROUTES.companies,
  m: ROUTES.mock,
  p: ROUTES.progress,
  ",": ROUTES.settings,
};
let gAt = 0;

document.addEventListener("keydown", (e) => {
  if ((e.metaKey || e.ctrlKey) && !e.altKey && e.key.toLowerCase() === "k") {
    e.preventDefault();
    void openPalette();
    return;
  }
  if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || typing() || dialogOpen()) return;
  if (e.key === "?") {
    e.preventDefault();
    void openShortcuts();

  } else if (e.key === "g" && !e.shiftKey) {
    gAt = Date.now();
  } else if (gAt && Date.now() - gAt < 1200 && G_ROUTES[e.key]) {
    e.preventDefault();
    gAt = 0;
    void navigate(G_ROUTES[e.key] ?? ROUTES.today);
  } else {
    gAt = 0;
  }
});

// Delegated, so clicks survive page swaps.

document.addEventListener("click", (e) => {
  const t = e.target as Element;
  if (t.closest("[data-open-palette]")) void openPalette();
  else if (t.closest("[data-open-shortcuts]")) void openShortcuts();
  else if (t.closest("[data-open-feedback]")) void openFeedback();
  else if (t.closest("[data-signin]")) {
    e.preventDefault();
    void openSignIn();
  } else if (t.closest("[data-account-menu]")) toggleAccountMenu(t.closest<HTMLElement>("[data-account-menu]"));
});

let menu: HTMLElement | undefined;

function closeMenu(): void {
  if (!menu || menu.hidden) return;
  menu.hidden = true;
  $("[data-account-menu]")?.setAttribute("aria-expanded", "false");
}

function toggleAccountMenu(btn: HTMLElement | null): void {
  if (!btn) return;
  if (menu && !menu.hidden) return closeMenu();
  const me = cachedMe();
  menu?.remove();
  menu = document.createElement("div");
  menu.className = "menu";
  menu.id = "account-menu";
  menu.setAttribute("role", "menu");
  menu.setAttribute("aria-label", "Account");
  menu.innerHTML = html`${me ? html`<div class="menu-head"><strong>${me.user.display_name || me.user.username}</strong><span>${me.user.email}</span></div>` : ""}
    <a role="menuitem" href="${ROUTES.progress}">${icon("calendar-check")}Progress</a>
    <a role="menuitem" href="${ROUTES.settings}">${icon("settings")}Settings</a>
    ${me ? html`<a role="menuitem" href="/u/${me.user.username}">${icon("user")}Public profile</a>` : ""}
    <button role="menuitem" type="button" data-open-shortcuts>${icon("keyboard")}Keyboard shortcuts</button>
    <hr /><button role="menuitem" type="button" data-open-feedback>${icon("message-square")}Send feedback</button>
    <a role="menuitem" href="${ISSUES_URL}" target="_blank" rel="noopener">${icon("circle-alert")}Report an issue on GitHub</a>
    <a role="menuitem" href="${REPO_URL}" target="_blank" rel="noopener">${icon("github")}myleet on GitHub<span class="meta" data-gh-count hidden></span></a>
    <hr /><button role="menuitem" type="button" data-signout>${icon("log-out")}Sign out</button>`.value;
  document.body.append(menu);
  paintStars(menu);
  const r = btn.getBoundingClientRect();
  menu.style.top = `${r.bottom + 6}px`;
  menu.style.right = `${Math.max(8, innerWidth - r.right)}px`;
  btn.setAttribute("aria-expanded", "true");
  const items = [...menu.querySelectorAll<HTMLElement>('[role="menuitem"]')];
  items[0]?.focus();
  menu.addEventListener("keydown", (e) => {
    const i = items.indexOf(document.activeElement as HTMLElement);
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      items[(i + (e.key === "ArrowDown" ? 1 : items.length - 1)) % items.length]?.focus();
    } else if (e.key === "Escape") {
      closeMenu();
      btn.focus();
    } else if (e.key === "Tab") closeMenu();
  });
  menu.addEventListener("click", (e) => {
    if ((e.target as Element).closest("[data-signout]")) void import("./auth-ui").then((m) => m.signOutFlow());
    closeMenu();
  });
}
document.addEventListener("pointerdown", (e) => {
  if (menu && !menu.hidden && !menu.contains(e.target as Node) && !(e.target as Element).closest("[data-account-menu]")) closeMenu();
});

export function paintAccount(me: Me | null): void {
  document.documentElement.dataset.auth = me ? "in" : "out";
  const av = $("[data-avatar]");
  if (!av) return;
  if (me?.user.avatar_url) av.innerHTML = html`<img src="${me.user.avatar_url}" alt="" width="30" height="30" referrerpolicy="no-referrer" />`.value;
  else av.textContent = me ? initials(me.user) : "";
}

let shownStreak = -1;
function paintStreak(): void {
  const el = $<HTMLAnchorElement>("[data-streak]");
  if (!el) return;
  const c = readStreak();
  const s = streakNow(c);
  el.hidden = c.last === null;
  const num = $("[data-streak-num]", el);
  const unit = $("[data-streak-unit]", el);
  if (num && String(s.n) !== num.textContent) {
    num.textContent = String(s.n);
    // Roll only for a solve that extends the streak while the page is open.
    if (shownStreak >= 0 && s.n === shownStreak + 1) {
      num.classList.remove("roll");
      void num.offsetWidth;
      num.classList.add("roll");
      if (STREAK_MILESTONES.includes(s.n)) toast(`That's a ${s.n}-day streak!`);
    }
  }
  shownStreak = s.n;
  el.classList.toggle("at-risk", s.atRisk);
  // The flame grows with the streak: out at 0, then 1-2, 3-6, 7-29 and 30+ days.
  el.dataset.heat = String(s.n >= 30 ? 4 : s.n >= 7 ? 3 : s.n >= 3 ? 2 : s.n >= 1 ? 1 : 0);
  if (unit) unit.textContent = s.atRisk ? `${s.n === 1 ? "day" : "days"}, solve one to keep it` : s.n === 1 ? "day" : "days";
  el.setAttribute(
    "aria-label",
    `${s.n}-day streak${s.atRisk ? ", solve one today to keep it" : ""}. Open progress`,
  );
}

/** Sign-in links come back to this page, except from pages that are sign-in steps themselves. */
function paintSigninLinks(): void {
  const here = location.pathname + location.search;
  const back = location.pathname === ROUTES.home || location.pathname.startsWith(ROUTES.signin) ? null : here;
  for (const a of document.querySelectorAll<HTMLAnchorElement>("[data-signin-link]")) {
    const q = new URLSearchParams();
    q.set("mode", a.dataset.signinLink === "up" ? "signup" : "signin");
    if (back) q.set("next", back);
    a.href = `${ROUTES.signin}${q.size ? `?${q}` : ""}`;
  }
}

/** A focused page's way out: back to the page the learner came from when it's one of ours, else home. */
function paintExit(): void {
  const a = document.querySelector<HTMLAnchorElement>(".exit-home");
  const label = a?.querySelector("[data-exit-label]");
  if (!a || !label) return;
  // shortcut: the Navigation API only lists same-origin entries; browsers without it get "Back to home"
  const back = !!(window as { navigation?: { canGoBack?: boolean } }).navigation?.canGoBack;
  label.textContent = back ? "Back" : "Back to home";
  a.onclick = back
    ? (e) => {
        e.preventDefault();
        history.back();
      }
    : null;
}

function paintNav(): void {
  const cur = document.body.dataset.nav;
  for (const a of document.querySelectorAll<HTMLAnchorElement>(".nav a, .tabbar a")) {
    if (a.dataset.nav === cur) a.setAttribute("aria-current", "page");
    else a.removeAttribute("aria-current");
  }
  const streak = $("[data-streak]");
  if (cur === "progress") streak?.setAttribute("aria-current", "page");
  else streak?.removeAttribute("aria-current");
  const kbd = $("[data-mod-k]");
  if (kbd) kbd.textContent = isMac ? "⌘K" : "Ctrl K";
}

function paintOnline(): void {
  if (navigator.onLine) hideBanner("offline");
  else
    showBanner("offline", {
      icon: "wifi-off",
      body: html`<strong>You're offline.</strong> You can keep practicing, because the problems you've opened and Python are saved on this device. Your progress syncs when you're back online`,
      live: true,
    });
}
addEventListener("online", paintOnline);
addEventListener("offline", paintOnline);

// A deploy leaves its new worker waiting. Rather than ask for a reload, the next link the
// learner follows becomes a full page load on the new version, so nothing in progress is lost
// and no banner follows them from page to page.
let waitingWorker: ServiceWorker | null = null;

async function registerServiceWorker(): Promise<void> {
  if (!("serviceWorker" in navigator) || import.meta.env.DEV) return;
  const reg = await navigator.serviceWorker.register("/sw.js");
  const track = (w: ServiceWorker | null) => {
    w?.addEventListener("statechange", () => {
      if (w.state === "installed" && navigator.serviceWorker.controller) waitingWorker = w;
    });
  };
  if (reg.waiting && navigator.serviceWorker.controller) waitingWorker = reg.waiting;
  reg.addEventListener("updatefound", () => track(reg.installing));
}

document.addEventListener("astro:before-preparation", (e) => {
  // A form post has to stay a router navigation: a plain page load would send it as a GET.
  if (!waitingWorker || e.formData) return;
  waitingWorker.postMessage("skip-waiting");
  waitingWorker = null;
  // A prevented navigation goes to the browser as a normal page load.
  e.preventDefault();
});

// Chromium's install prompt, offered from Today, Settings and the palette.

addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  const w = window as { __myleetInstall?: () => void };
  w.__myleetInstall = () => {
    void (e as Event & { prompt(): Promise<void> }).prompt();
    delete w.__myleetInstall;
  };
});

let reminderTimer: ReturnType<typeof setTimeout> | undefined;
let reminderRun = 0;
const PUSH_TRIED = "myleet:push-tried";

function todayQueue(): { day: string; due: number; mins: number; left?: number } | null {
  try {
    return JSON.parse(localStorage.getItem("myleet:today") ?? "null") as { day: string; due: number; mins: number; left?: number } | null;
  } catch {
    return null;
  }
}

/** Subscribes a device that has reminders on but no push yet, once a day at most. */
async function ensurePush(): Promise<void> {
  if (pushOn() || !pushSupported()) return;
  try {
    if (localStorage.getItem(PUSH_TRIED) === localDay()) return;
    localStorage.setItem(PUSH_TRIED, localDay());
  } catch {
    return;
  }
  await enablePush();
}

/**
 * Works out the next week of reminders and hands them to push. Without push (no
 * support, offline, or the server refused), the next one shows from this tab instead.
 */
async function scheduleReminder(): Promise<void> {
  clearTimeout(reminderTimer);
  const run = ++reminderRun;
  const p = readPrefs();
  if (!p.reminders.on || reminderSupport() !== "granted") {
    if (pushOn()) await disablePush();
    return;
  }
  await ensurePush();
  const items = reminderSchedule(new Date(), readRemindPlan(), {
    lead: p.reminders.lead,
    time: p.reminders.time,
    quietFrom: p.reminders.quietFrom,
    quietTo: p.reminders.quietTo,
    solvedToday: streakNow(readStreak()).solvedToday,
    today: todayQueue(),
  });
  if ((await syncPush(items)) || run !== reminderRun) return;
  const next = items[0];
  // Timers past a day are unreliable; the 10-minute refresh picks it up later.
  if (!next || next.at_ms - Date.now() > 86_400_000) return;
  reminderTimer = setTimeout(() => void showReminder(next).then(scheduleReminder), Math.max(0, next.at_ms - Date.now()));
}

/** Pages that would sit half empty before setup; a new or reset account goes to onboarding instead, as after sign-up. */
const SETUP_FIRST: string[] = [ROUTES.today, ROUTES.plan, ROUTES.progress];
/** Set on the page a sign-in lands on, where the cached account can still be the one signed in before. */
let signInLanding = new URLSearchParams(location.search).has("signed_in");
function routeToSetup(me: Me | null): boolean {
  if (!me || !SETUP_FIRST.includes(location.pathname.replace(/\/$/, "")) || !needsSetup(me, readPrefs().plan.onboarded)) return false;
  void navigate(ROUTES.onboarding, { history: "replace" });
  return true;
}

async function bootAccount(): Promise<void> {
  const params = new URLSearchParams(location.search);
  if (params.has("signed_in")) {
    params.delete("signed_in");
    history.replaceState(history.state, "", location.pathname + (params.size ? `?${params}` : "") + location.hash);
  }
  const err = params.get("auth_error");
  const onSignInPage = location.pathname.replace(/\/$/, "") === ROUTES.signin;
  if (onSignInPage) {
    // The /signin page renders the panel inline with the same error.
  } else if (err !== null) {
    params.delete("auth_error");
    history.replaceState(history.state, "", location.pathname + (params.size ? `?${params}` : "") + location.hash);
    void openSignIn(AUTH_ERRORS[err] ?? "Sign-in didn't go through. Try again, or pick another way to sign in");
  } else if (params.get("auth") === "signin") {
    void openSignIn();
  }
  const me = await fetchMe();
  const here = location.pathname + location.search;
  const sync = me ? await import("../lib/sync") : null;
  if (me && sync?.heldByOther(me.user.id)) {
    // A new sign-in over another account's session: its progress, plan and streak leave this
    // browser before anything paints, then the page loads fresh as the new account.
    const back = takeReturn();
    await sync.clearDevice(true);
    location.replace(afterSignIn(me, back ?? (location.pathname === ROUTES.home ? null : here), false));
    return;
  }
  paintAccount(me);
  if (!me) {
    // The head script let this account page paint on a stale cached account.
    if (document.documentElement.hasAttribute("data-gated")) location.replace(signinHref(here));
    return;
  }
  void import("./auth-ui").then((m) => m.rememberAccount());
  const back = takeReturn();
  // The footer's Home page link (/?home) lets a signed-in learner read the landing.
  if (back === null && routeToSetup(me)) {
    // Onboarding next; sync still starts below.
  } else if (back !== null || (location.pathname === ROUTES.home && !new URLSearchParams(location.search).has("home"))) {
    const dest = afterSignIn(me, back ?? ROUTES.today, readPrefs().plan.onboarded);
    if (dest !== here) await navigate(dest);
  }
  void import("./account-sync").then((m) => m.startAccountSync(me));
}

/** A returning guest with solves from an earlier day: once a day, say what an account would keep. */
async function keepNudge(): Promise<void> {
  const [{ signedIn }, { parseEvents }, { readEvents }, k] = await Promise.all([import("../lib/account"), import("../lib/attempts"), import("../lib/progress"), import("../lib/keep-nudge")]);
  if (signedIn() || [ROUTES.signin, ROUTES.diagnostic].some((r) => location.pathname.startsWith(r))) return;
  const today = localDay();
  let last: string | null = null;
  try {
    last = localStorage.getItem(k.KEEP_KEY);
  } catch {
    return;
  }
  const text = k.keepNudge(parseEvents(await readEvents()), today, last);
  if (!text) return;
  try {
    localStorage.setItem(k.KEEP_KEY, today);
  } catch {
    return;
  }
  const { signupHref } = await import("../lib/access");
  toast(text, { ms: 12_000, action: { label: "Sign up for free", run: () => location.assign(signupHref("signup")) } });
}

function onPage(): void {
  const landing = signInLanding;
  signInLanding = false;
  // bootAccount routes a fresh sign-in once /api/me answers, so a stale cached account can't send it to setup.
  if (!landing && routeToSetup(cachedMe())) return;
  paintAccount(cachedMe());
  if (!cachedMe()) setTimeout(() => void keepNudge(), 2500);
  paintNav();
  paintSigninLinks();
  paintExit();
  paintStreak();
  paintOnline();
  if (document.body.dataset.shell === "public") paintStars($(".topbar") ?? document);
  closeMenu();
  document.querySelectorAll("img.co-logo").forEach(settleLogo);
  const bar = $(".topbar");
  if (bar) bar.classList.toggle("is-scrolled", scrollY > 4);
}

applyTheme();
applyMotionPref();
applyFontPrefs();
paintAccount(cachedMe());
installDrawerGuard();
document.addEventListener("astro:page-load", onPage);
// `load` and `error` don't bubble, so catch them on the way down for marks rendered after this page loaded.
for (const type of ["load", "error"]) document.addEventListener(type, (e) => settleLogo(e.target), true);
addEventListener("scroll", () => $(".topbar")?.classList.toggle("is-scrolled", scrollY > 4), { passive: true });
addEventListener("myleet:streak", paintStreak);
addEventListener("myleet:prefs", () => {
  applyMotionPref();
  applyFontPrefs();
  void scheduleReminder();
});
addEventListener("myleet:reminders", () => void scheduleReminder());
addEventListener("myleet:progress", () => {
  // Pages that write progress already run the trainer; refresh the streak from it.
  void Promise.all([import("../lib/trainer"), import("../lib/progress"), import("../lib/streak")]).then(
    async ([t, p, s]) => s.recordStats((await t.loadTrainer()).stats(await p.readEvents())),
  );
});

void bootAccount();
// The palette loads on idle so the first Cmd/Ctrl+K opens at once and catches what you type.
(window.requestIdleCallback ?? ((fn: () => void) => setTimeout(fn, 2000)))(() => void import("./palette"));
void registerServiceWorker();
void scheduleReminder();
setInterval(() => (paintStreak(), void scheduleReminder()), 10 * 60_000);

