// Web push for reminders (worker/src/push.rs). The server gets this device's push
// endpoint and the times of its next reminders, nothing else. The words go into a
// cache the service worker reads when a push arrives.
import type { ReminderItem } from "./reminders";

const CACHE = "myleet-reminders";
const ENTRY = "/reminders.json";
/** "1" while this device is subscribed. */
const ON = "myleet:push";
/** What the server last accepted, so an unchanged schedule isn't uploaded again. */
const SENT = "myleet:push-sent";

export function pushSupported(): boolean {
  return typeof navigator !== "undefined" && "serviceWorker" in navigator && typeof PushManager !== "undefined";
}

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
    // The next sync tries again.
  }
}

export function pushOn(): boolean {
  return get(ON) === "1";
}

function keyBytes(b64: string): Uint8Array<ArrayBuffer> {
  const s = atob(b64.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (b64.length % 4)) % 4));
  const out = new Uint8Array(new ArrayBuffer(s.length));
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

async function registration(): Promise<ServiceWorkerRegistration | null> {
  if (!pushSupported()) return null;
  return Promise.race([navigator.serviceWorker.ready, new Promise<null>((r) => setTimeout(() => r(null), 5000))]);
}

/** Subscribes this device. Needs notification permission already granted. */
export async function enablePush(): Promise<boolean> {
  try {
    const reg = await registration();
    if (!reg) return false;
    const res = await fetch("/api/push/key");
    if (!res.ok) return false;
    const { key } = (await res.json()) as { key: string };
    const opts = { userVisibleOnly: true, applicationServerKey: keyBytes(key) };
    let sub: PushSubscription;
    try {
      sub = await reg.pushManager.subscribe(opts);
    } catch {
      // Subscribed earlier with another key: start over.
      await (await reg.pushManager.getSubscription())?.unsubscribe();
      sub = await reg.pushManager.subscribe(opts);
    }
    set(ON, sub.endpoint ? "1" : null);
    set(SENT, null);
    return pushOn();
  } catch {
    return false;
  }
}

/** Unsubscribes this device and tells the server to forget it. */
export async function disablePush(): Promise<void> {
  set(ON, null);
  set(SENT, null);
  try {
    const sub = await (await registration())?.pushManager.getSubscription();
    if (!sub) return;
    await fetch("/api/push", { method: "DELETE", headers: { "content-type": "application/json" }, body: JSON.stringify({ endpoint: sub.endpoint }) }).catch(() => null);
    await sub.unsubscribe();
  } catch {
    // Already gone.
  }
}

async function saveWords(items: ReminderItem[]): Promise<void> {
  try {
    const cache = await caches.open(CACHE);
    await cache.put(ENTRY, new Response(JSON.stringify(items), { headers: { "content-type": "application/json" } }));
  } catch {
    // The service worker falls back to a plain line.
  }
}

/**
 * Saves the words for the service worker and, while subscribed, uploads the times.
 * True when the server holds this exact schedule, so the page needn't time them too.
 */
export async function syncPush(items: ReminderItem[]): Promise<boolean> {
  await saveWords(items);
  if (!pushOn()) return false;
  try {
    const sub = await (await registration())?.pushManager.getSubscription();
    if (!sub) {
      set(ON, null);
      return false;
    }
    const times = items.map((i) => i.at_ms);
    const sig = `${sub.endpoint} ${times.join(",")}`;
    if (get(SENT) === sig) return true;
    const res = await fetch("/api/push", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ endpoint: sub.endpoint, times }) });
    if (!res.ok) return false;
    set(SENT, sig);
    return true;
  } catch {
    return false;
  }
}
