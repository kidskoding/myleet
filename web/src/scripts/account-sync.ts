// Signed-in housekeeping: link this device's progress on first sign-in (merge if both
// sides have history), keep progress and settings synced, report sync trouble.
import { fromServer, googleState, isDefaultServer, patchMe, pushGoogleSessions, putPlan, toServer, type Me, type ServerSettings } from "../lib/account";
import { GCAL_KEY, GCAL_SENT, mergeGoogle, upcoming } from "../lib/google-calendar";
import { DEFAULT_ACCENT, DEFAULT_NIGHT } from "../lib/flavors";
import { adoptAppearance, onPrefsChange, planSettings, readAppearance, readPrefs, readTheme, resolvedTheme, updatePrefs } from "../lib/prefs";
import { apiTransport, readEvents, readMeta, syncProgress, type SyncTransport } from "../lib/progress";
import { publicSummary } from "../lib/summary";
import { clearDevice, createSyncer, discardDeviceAndPull, firstSync, heldByOther, isLinked, mergeIntoAccount, syncNotice } from "../lib/sync";
import { takePending } from "../lib/access";
import { loadTrainer, type TrainerApi } from "../lib/trainer";
import { html } from "../lib/ui/html";
import { confirmDialog, hideBanner, showBanner, toast } from "../lib/ui/overlay";
import { plural } from "../lib/ui/bits";

let started = false;
/** The Worker stores night flavor and accent too; they no longer change, but it still expects them. */
let appearanceSynced = false;

function appearance(): Partial<ServerSettings> {
  const theme = readTheme();
  const { dark, light } = readAppearance();
  if (appearanceSynced) return { theme, dark_theme: dark, light_theme: light, night_flavor: DEFAULT_NIGHT, accent: DEFAULT_ACCENT };
  return { theme: resolvedTheme(theme) };
}

/** An account whose appearance was never chosen (the Worker's defaults) takes this device's. */
function defaultAppearance(s: ServerSettings): boolean {
  return s.theme === "system";
}
let trainer: TrainerApi | undefined;

function transport(): SyncTransport {
  return apiTransport({ summary: (ev) => (trainer ? publicSummary(trainer, ev) : { streak: 0, mastered: 0, solved: 0, heatmap: {} }) });
}

function syncFailed(retry: () => void): void {
  window.dispatchEvent(new Event("myleet:sync-failed"));
  const b = showBanner("sync", {
    icon: "triangle-alert",
    tone: "error",
    body: html`<strong>We couldn't sync your progress just now.</strong> It's safe on this device, and we'll sync it as soon as the server responds`,
    actions: html`<button class="btn btn-secondary btn-sm" type="button" data-retry>Retry</button>`,
  });
  b?.querySelector("[data-retry]")?.addEventListener("click", retry);
}

const PLAN_SENT = "myleet:plan-sent";
/** A connected tab reads Google at most this often (open, return to the tab). */
const GCAL_PULL_MS = 60_000;

interface GcalSeen {
  at: number;
  connected: boolean;
  /** False after a free/busy answer that couldn't be read in full. */
  complete: boolean;
}

function session(key: string): string | null {
  try {
    return sessionStorage.getItem(key);
  } catch {
    return null;
  }
}

function setSession(key: string, value: string | null): void {
  try {
    if (value === null) sessionStorage.removeItem(key);
    else sessionStorage.setItem(key, value);
  } catch {
    // This tab asks again next time; harmless.
  }
}

const seen = (): GcalSeen | null => {
  try {
    return JSON.parse(session(GCAL_KEY) ?? "null") as GcalSeen | null;
  } catch {
    return null;
  }
};

/**
 * Changes made in Google become moves and skips, and busy time reaches the planner.
 * Runs before any push, so a push never puts back a session the learner just moved.
 */
async function pullGoogle(): Promise<void> {
  const last = seen();
  if (!trainer || !navigator.onLine || (last?.connected && Date.now() - last.at < GCAL_PULL_MS)) return;
  const state = await googleState().catch(() => null);
  if (!state) return;
  setSession(GCAL_KEY, JSON.stringify({ at: Date.now(), connected: state.connected, complete: state.busy_complete !== false } satisfies GcalSeen));
  const p = readPrefs();
  if (!state.connected) {
    setSession(GCAL_SENT, null);
    if (p.plan.busy.length) updatePrefs({ plan: { busy: [] } });
    return;
  }
  const patch = mergeGoogle(state, trainer.plan(await readEvents(), planSettings(p)), p.plan);
  if (!patch) return;
  updatePrefs({ plan: patch });
  if (state.moves?.length || state.skips?.length) toast("Your plan now matches the changes you made in Google Calendar");
}

let pulling: Promise<void> = Promise.resolve();

function pullNow(): Promise<void> {
  pulling = pulling.then(pullGoogle).catch(() => undefined);
  return pulling;
}

/** Sends the next four weeks of sessions to Google when they changed. */
async function pushGoogle(): Promise<void> {
  await pulling;
  const s = seen();
  // Unreadable busy time plans nothing, and sending that would empty the calendar.
  if (!trainer || !navigator.onLine || !s?.connected || !s.complete) return;
  const sessions = upcoming(trainer.plan(await readEvents(), planSettings()), Date.now());
  const key = JSON.stringify(sessions);
  if (session(GCAL_SENT) === key) return;
  // Each call writes up to 40 events; a first sync of four weeks may need a few.
  for (let i = 0; i < 5; i++) {
    const r = await pushGoogleSessions(sessions);
    if (!r.connected) return setSession(GCAL_KEY, null);
    if (r.failed) return;
    if (!r.more) return setSession(GCAL_SENT, key);
  }
}

/** After a sync or a settings change: upload the plan only when its content changed. */
async function uploadPlan(): Promise<void> {
  if (!trainer || !navigator.onLine) return;
  void pushGoogle().catch(() => undefined);
  const plan = trainer.plan(await readEvents(), planSettings());
  const key = JSON.stringify({ ...plan, generated_ms: 0 });
  let last: string | null = null;
  try {
    last = localStorage.getItem(PLAN_SENT);
  } catch {
    // Upload anyway; the Worker skips identical plans.
  }
  if (last === key) return;
  await putPlan(plan);
  try {
    localStorage.setItem(PLAN_SENT, key);
  } catch {
    // Re-uploads next time; harmless.
  }
}

let syncedUser: string | null = null;

/** Sends practice that hasn't reached the account yet; false when some of it couldn't be sent. */
export async function flushProgress(): Promise<boolean> {
  if (syncedUser === null || !isLinked(syncedUser)) return !(await readMeta()).dirty;
  try {
    await syncProgress(transport());
    return true;
  } catch {
    return false;
  }
}

/** Practice from after someone signed out here joins this account only if the learner says yes. */
async function askAboutGuest(t: SyncTransport, user: string, local: string): Promise<void> {
  const n = trainer ? Object.values(trainer.states(local)).filter((s) => s.status !== "unseen").length : 0;
  const yes = await confirmDialog({
    title: "Add the practice from this browser to your account?",
    body: `${n ? plural(n, "problem was", "problems were") : "Some problems were"} practiced on this browser while no one was signed in. If that was you, add it to your account. If it was someone else, leave it out and you'll see only your own`,
    confirm: "Add to my account",
    cancel: "Leave it out",
  });
  if (yes) {
    await mergeIntoAccount(t, user);
    toast("Saved to your account");
  } else await discardDeviceAndPull(t, user);
  window.dispatchEvent(new Event("myleet:synced"));
}

export async function startAccountSync(me: Me): Promise<void> {
  if (started) return;
  started = true;
  const user = me.user.id;
  // Another account's session ended without a sign-out: its progress and settings leave this
  // browser before anything syncs, and the page starts over as this account.
  if (heldByOther(user)) {
    await clearDevice(true);
    return location.reload();
  }
  syncedUser = user;
  trainer = await loadTrainer().catch(() => undefined);
  void pullNow();
  const t = transport();

  // Settings: a fresh account takes this device's plan; otherwise the account wins. Appearance
  // follows the account once it has one; until then this device's choice is sent up.
  appearanceSynced = "accent" in me.settings;
  if (isDefaultServer(me.settings)) void patchMe({ settings: { ...toServer(readPrefs()), ...appearance() } }).catch(() => undefined);
  else updatePrefs(fromServer(me.settings), { silent: true });
  if (appearanceSynced && !defaultAppearance(me.settings)) adoptAppearance(me.settings);
  else if (appearanceSynced && !isDefaultServer(me.settings)) void patchMe({ settings: appearance() }).catch(() => undefined);

  // Settings changes go to the account, debounced; the Settings page shows Saved / Couldn't save.
  let timer: ReturnType<typeof setTimeout> | undefined;
  let tries = 0;
  const push = (theme = false) => {
    clearTimeout(timer);
    timer = setTimeout(async () => {
      try {
        await patchMe({ settings: theme ? { ...toServer(readPrefs()), ...appearance() } : toServer(readPrefs()) });
        tries = 0;
        window.dispatchEvent(new CustomEvent("myleet:prefs-saved", { detail: { ok: true } }));
        void uploadPlan().catch(() => undefined);
      } catch {
        window.dispatchEvent(new CustomEvent("myleet:prefs-saved", { detail: { ok: false } }));
        tries += 1;
        if (tries < 6) setTimeout(() => push(theme), 2000 * 2 ** tries);
      }
    }, 600);
  };
  onPrefsChange(() => push());
  addEventListener("myleet:theme", () => push(true));
  // Pages that seed first-run defaults (setup's practice times) put them back now that the
  // account's settings have landed, and the change goes up like any other.
  window.dispatchEvent(new Event("myleet:account-prefs"));

  const linkDevice = async () => {
    const r = await firstSync(t, user);
    // Guest work moves into the account without a question: merging keeps both histories.
    if (r.kind === "merge") {
      await mergeIntoAccount(t, user);
      window.dispatchEvent(new Event("myleet:synced"));
    } else if (r.kind === "ask") await askAboutGuest(t, user, r.local);
    else if (r.kind === "synced") window.dispatchEvent(new Event("myleet:synced"));
    const pending = takePending();
    if (r.kind === "uploaded" || r.kind === "merge" || (pending !== null && pending !== "calendar-sync")) toast("Saved to your account");
    if (r.kind !== "deferred") void uploadPlan().catch(() => undefined);
    void syncLeetcode();
  };
  let firstDone = false;
  const notice = syncNotice(
    () => syncFailed(() => syncer.request(true)),
    () => hideBanner("sync"),
  );
  // The first sync runs through the syncer too, so Retry, coming back online or a later
  // sync can finish it, and its success clears the banner.
  const syncer = createSyncer(
    async () => {
      if (!navigator.onLine) return;
      if (!firstDone) {
        await linkDevice();
        firstDone = true;
        return;
      }
      if (!isLinked(user)) return;
      const before = await readEvents();
      const after = await import("../lib/progress").then((m) => m.syncProgress(t));
      if (after !== before) window.dispatchEvent(new Event("myleet:synced"));
      await uploadPlan().catch(() => undefined);
    },
    (s) => notice.report(s.ok),
  );
  syncer.request(true);
  // A client-side page change swaps out the banner area; the banner comes back while sync still fails.
  document.addEventListener("astro:after-swap", () => notice.repaint());

  addEventListener("myleet:progress", () => syncer.request());
  addEventListener("online", () => syncer.request(true));
  // refreshIfDue keeps this to one LeetCode read an hour, however often it is called.
  setInterval(() => void syncLeetcode(), 15 * 60 * 1000);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") syncer.request(true);
    else {
      void pullNow();
      // Back from a LeetCode tab: what was just solved shows up without a Refresh button.
      void syncLeetcode();
    }
  });

}

/** Runs the hourly LeetCode sync and says so when it found new solves. */
async function syncLeetcode(): Promise<void> {
  try {
    const n = await (await import("../lib/leetcode")).refreshIfDue();
    if (n > 0) toast(n === 1 ? "We picked up 1 new solve from LeetCode and added it to your reviews" : `We picked up ${n} new solves from LeetCode and added them to your reviews`);
  } catch {
    // The next visit tries again.
  }
}
