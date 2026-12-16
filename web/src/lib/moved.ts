// myleet moved from workers.dev to myleet.dev. Browser storage belongs to one address, so a
// page on the old address packs this browser's myleet data, leaves it with the Worker for a
// few minutes (worker/src/moved.rs) and opens the same page on the new address, which
// unpacks it once and reloads without the token.

export const LEGACY_ORIGIN = "https://myleet.anirudhkonidala.workers.dev";

export interface Handoff {
  /** localStorage entries, as stored. */
  ls: Record<string, string>;
  /** The "myleet" IndexedDB store (events, sync meta, drafts), as stored. */
  kv: Record<string, unknown>;
}

/** Self-contained: MOVED_BOOT inlines it. The cached account stays behind with its session cookie. */
export function carried(key: string): boolean {
  return key.startsWith("myleet") && key !== "myleet:me";
}

/** Self-contained. The same page on the new address, with this browser's own hand-off token and never one from the link. */
export function movedUrl(site: string, path: string, search: string, hash: string, token: string | null): string {
  const parts = search
    .replace(/^\?/, "")
    .split("&")
    .filter((p) => p && p.split("=")[0] !== "handoff");
  if (token) parts.push("handoff=" + token);
  return site + path + (parts.length ? "?" + parts.join("&") : "") + hash;
}

/** Self-contained. The token in a new-address URL, if it carries one. */
export function handoffToken(search: string): string | null {
  const m = /[?&]handoff=([0-9a-f]{64})(?:&|$)/.exec(search);
  return m?.[1] ?? null;
}

/** Self-contained. The same union as mergeEvents in progress.ts, for a browser that already has lines here. */
export function unionEvents(a: string, b: string): string {
  const time = (line: string): number => {
    try {
      const t = Date.parse((JSON.parse(line) as { t?: string }).t ?? "");
      return Number.isNaN(t) ? Infinity : t;
    } catch {
      return Infinity;
    }
  };
  const seen = new Set<string>();
  const lines: { l: string; i: number; t: number }[] = [];
  for (const raw of `${a}\n${b}`.split("\n")) {
    const l = raw.trim();
    if (l && !seen.has(l)) {
      seen.add(l);
      lines.push({ l, i: lines.length, t: time(l) });
    }
  }
  lines.sort((x, y) => x.t - y.t || x.i - y.i);
  return lines.map((x) => `${x.l}\n`).join("");
}

type Fns = {
  carried: typeof carried;
  movedUrl: typeof movedUrl;
  handoffToken: typeof handoffToken;
  unionEvents: typeof unionEvents;
};

/** Self-contained apart from `f`: runs in the page head before anything reads storage. */
export function movedBoot(site: string, legacy: string, f: Fns): void {
  const root = document.documentElement;
  const DB = "myleet";
  const STORE = "kv";
  const LS_PREFIX = "myleet:";
  const empty = (o: object) => Object.keys(o).length === 0;

  const openDb = (create: boolean) =>
    new Promise<IDBDatabase | null>((resolve) => {
      let r: IDBOpenDBRequest;
      try {
        r = indexedDB.open(DB, 1);
      } catch {
        resolve(null);
        return;
      }
      r.onupgradeneeded = () => {
        if (create) r.result.createObjectStore(STORE);
        else r.transaction?.abort();
      };
      r.onsuccess = () => resolve(r.result.objectStoreNames.contains(STORE) ? r.result : null);
      r.onerror = () => resolve(null);
    });

  const readAll = (db: IDBDatabase) =>
    new Promise<Record<string, unknown>>((resolve, reject) => {
      const out: Record<string, unknown> = {};
      const c = db.transaction(STORE, "readonly").objectStore(STORE).openCursor();
      c.onsuccess = () => {
        const cur = c.result;
        if (!cur) return resolve(out);
        out[String(cur.key)] = cur.value;
        cur.continue();
      };
      c.onerror = () => reject(c.error);
    });

  if (location.origin === legacy) {
    root.style.visibility = "hidden";
    const ls: Record<string, string> = {};
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        const v = k === null ? null : localStorage.getItem(k);
        if (k !== null && v !== null && f.carried(k)) ls[k] = v;
      }
    } catch {
      // No storage, so nothing to carry.
    }
    const go = (token: string | null) =>
      location.replace(f.movedUrl(site, location.pathname, location.search, location.hash, token));
    openDb(false)
      .then((db) => (db ? readAll(db).finally(() => db.close()) : {}))
      .then((kv) => {
        if (empty(ls) && empty(kv)) return go(null);
        return fetch("/api/handoff", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ ls, kv }),
        })
          .then((r) => (r.ok ? (r.json() as Promise<{ token: string }>) : Promise.reject(new Error(String(r.status)))))
          .then((j) => go(j.token));
      })
      // The old page keeps working here, and the next visit tries again.
      .catch(() => {
        root.style.visibility = "";
      });
    return;
  }

  const token = location.origin === site ? f.handoffToken(location.search) : null;
  if (!token) return;
  const clean = () => {
    const u = new URL(location.href);
    u.searchParams.delete("handoff");
    location.replace(u.href);
  };
  // Only the old page itself may hand progress over, so a token planted in a link is dropped unread.
  const ref = document.referrer;
  if (ref !== legacy && !ref.startsWith(legacy + "/")) return clean();
  root.style.visibility = "hidden";

  const unpackLocal = (kv: Record<string, unknown>) => {
    for (const k of Object.keys(kv)) {
      const key = LS_PREFIX + k;
      const old = localStorage.getItem(key);
      if (k === "events" && old) {
        localStorage.setItem(key, JSON.stringify(f.unionEvents(JSON.parse(old) as string, String(kv[k]))));
      } else if (old === null) {
        localStorage.setItem(key, JSON.stringify(kv[k]));
      }
    }
  };

  const unpackDb = (db: IDBDatabase, kv: Record<string, unknown>) =>
    new Promise<void>((resolve) => {
      const tx = db.transaction(STORE, "readwrite");
      const s = tx.objectStore(STORE);
      let merged = false;
      const keys = Object.keys(kv).sort((a, b) => Number(b === "events") - Number(a === "events") || Number(a === "meta") - Number(b === "meta"));
      for (const k of keys) {
        const g = s.get(k);
        g.onsuccess = () => {
          const old: unknown = g.result;
          if (k === "events" && typeof old === "string" && old.trim()) {
            const next = f.unionEvents(old, String(kv[k]));
            if (next !== old) {
              s.put(next, k);
              merged = true;
            }
          } else if (k === "meta" && old !== undefined) {
            if (merged) s.put({ ...(old as object), dirty: true }, k);
          } else if (old === undefined) {
            s.put(kv[k], k);
          }
        };
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    }).finally(() => db.close());

  fetch("/api/handoff/" + token)
    .then((r) => (r.ok ? (r.json() as Promise<Handoff>) : null))
    .then((h) => {
      if (!h) return;
      const ls = h.ls ?? {};
      for (const [k, v] of Object.entries(ls)) if (f.carried(k) && localStorage.getItem(k) === null) localStorage.setItem(k, v);
      const kv = h.kv ?? {};
      if (empty(kv)) return;
      return openDb(true).then((db) => (db ? unpackDb(db, kv) : unpackLocal(kv)));
    })
    .catch(() => {
      // Without the hand-off the page still opens; progress stays on the old address.
    })
    .then(clean);
}

/** The head script for every page; `site` is the canonical origin. */
export const movedBootScript = (site: string): string =>
  `(${movedBoot.toString()})(${JSON.stringify(site)}, ${JSON.stringify(LEGACY_ORIGIN)}, {carried: ${carried.toString()}, movedUrl: ${movedUrl.toString()}, handoffToken: ${handoffToken.toString()}, unionEvents: ${unionEvents.toString()}});`;
