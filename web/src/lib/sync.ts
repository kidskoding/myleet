// Linking local progress to an account and keeping it synced. Local always wins first:
// writes land in IndexedDB, then a debounced sync pushes them (lib/progress.ts).
import { clearNotes } from "./annotations";
import { clearEvents, readEvents, readMeta, resetSyncMeta, syncProgress, type RemoteProgress, type SyncTransport } from "./progress";
import { DARK_KEY, LIGHT_KEY, MODE_KEY } from "./prefs";

const LINKED = "myleet:linked";
const LATER = "myleet:merge-later";
/** Set when an account signs out here: practice after that may be someone else's, so it waits for a yes. */
const SIGNED_OUT = "myleet:signed-out";
const HAD_ACCOUNT = "myleet:had-account";
const APPEARANCE = [MODE_KEY, DARK_KEY, LIGHT_KEY];

function get(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function set(key: string, value: string | null): void {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    // Without storage the flags only last this page; sync still works.
  }
}

/** Device progress is tied to this account and syncs. */
export const isLinked = (userId: string): boolean => get(LINKED) === userId && get(LATER) !== userId;
export const deferredMerge = (userId: string): boolean => get(LATER) === userId;
/** This account's first pull hasn't finished on this browser, so an empty history here means nothing yet. */
export const awaitingFirstPull = (userId: string): boolean => get(LINKED) !== userId;
/** This browser still holds another account's progress and settings (its session ended without a sign-out). */
export const heldByOther = (userId: string): boolean => get(LINKED) !== null && get(LINKED) !== userId;

export type FirstSync =
  /** Already linked, or nothing on this device: synced (pulled) quietly. */
  | { kind: "synced" }
  /** Account was empty: this device's progress is on the account now. */
  | { kind: "uploaded" }
  /** Both sides have history: ask before merging. */
  | { kind: "merge"; local: string; remote: RemoteProgress }
  /** The learner chose "Decide later" for this account: stay local. */
  | { kind: "deferred" }
  /** Practice from after an earlier sign-out on this browser: it joins the account only if the learner says so. */
  | { kind: "ask"; local: string; remote: RemoteProgress };

/**
 * Runs once per page load when signed in. A different account than the one this device
 * last synced with starts over as a first sign-in, so one person's history never flows
 * silently into another's account.
 */
export async function firstSync(t: SyncTransport, userId: string): Promise<FirstSync> {
  if (get(LINKED) === userId) {
    if (get(LATER) === userId) return { kind: "deferred" };
    await syncProgress(t);
    return { kind: "synced" };
  }
  if (heldByOther(userId)) {
    await clearEvents();
    clearNotes();
  }
  if (get(LINKED) !== null || (await readMeta()).version > 0) await resetSyncMeta();
  const local = await readEvents();
  const remote = await t.get();
  if (local.trim() && get(SIGNED_OUT) !== null) return { kind: "ask", local, remote };
  if (!local.trim() || !remote.events_jsonl.trim()) {
    const uploaded = local.trim() !== "" && !remote.events_jsonl.trim();
    await syncProgress(t);
    linked(userId);
    return uploaded ? { kind: "uploaded" } : { kind: "synced" };
  }
  if (get(LATER) === userId) return { kind: "deferred" };
  return { kind: "merge", local, remote };
}

function linked(userId: string): void {
  set(LINKED, userId);
  set(LATER, null);
  set(SIGNED_OUT, null);
}

/** "Merge into my account": union both histories (higher rung wins because events are kept). */
export async function mergeIntoAccount(t: SyncTransport, userId: string): Promise<string> {
  const text = await syncProgress(t);
  linked(userId);
  return text;
}

/** "Decide later": keep this device's progress local and unsynced for this account. */
export function decideLater(userId: string): void {
  set(LATER, userId);
  set(LINKED, userId);
}

/** "Use account only, discard this device": drop local events and notes, then pull the account's. */
export async function discardDeviceAndPull(t: SyncTransport, userId: string): Promise<string> {
  await clearEvents();
  clearNotes();
  const text = await syncProgress(t);
  linked(userId);
  return text;
}

/**
 * Wipes this browser's myleet data, resolving once the database is gone. A reset keeps the
 * sign-in; a deleted account keeps only the appearance; `extra` keeps more keys.
 */
export function clearDevice(keepAccount: boolean, extra: string[] = []): Promise<void> {
  const keep = new Set([...APPEARANCE, ...extra, ...(keepAccount ? ["myleet:me", "myleet:auth"] : [])]);
  for (const store of [localStorage, sessionStorage]) {
    try {
      const keys = Array.from({ length: store.length }, (_, i) => store.key(i) ?? "");
      for (const k of keys) if (k.startsWith("myleet") && !keep.has(k)) store.removeItem(k);
    } catch {
      /* storage refused: nothing was stored to clear */
    }
  }
  return new Promise((done) => {
    try {
      const r = indexedDB.deleteDatabase("myleet");
      r.onsuccess = r.onerror = r.onblocked = () => done();
    } catch {
      done();
    }
  });
}

/**
 * Signing out takes the account's progress, notes, plan and settings off this browser (they
 * stay on the account), so the next person to use it starts as a guest. Appearance stays.
 */
export async function signOutDevice(): Promise<void> {
  await clearDevice(false, [HAD_ACCOUNT, "myleet-editor", "myleet-panes"]);
  set(SIGNED_OUT, "1");
}

export function unlinkDevice(): void {
  set(LINKED, null);
  set(LATER, null);
}

/** Keeps a failed sync's notice up, across page swaps too, until a later sync succeeds. */
export function syncNotice(show: () => void, hide: () => void): { report(ok: boolean): void; repaint(): void } {
  let failing = false;
  return {
    report(ok) {
      failing = !ok;
      if (ok) hide();
      else show();
    },
    repaint() {
      if (failing) show();
    },
  };
}

export function createSyncer(
  run: () => Promise<unknown>,
  onState: (s: { ok: boolean; error?: unknown }) => void,
  delayMs = 2000,
): { request(now?: boolean): void } {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let running: Promise<unknown> | undefined;
  let again = false;
  const go = async () => {
    if (running) {
      again = true;
      return;
    }
    running = run();
    try {
      await running;
      onState({ ok: true });
    } catch (error) {
      onState({ ok: false, error });
    } finally {
      running = undefined;
      if (again) {
        again = false;
        void go();
      }
    }
  };
  return {
    request(now = false) {
      clearTimeout(timer);
      timer = setTimeout(() => void go(), now ? 0 : delayMs);
    },
  };
}
