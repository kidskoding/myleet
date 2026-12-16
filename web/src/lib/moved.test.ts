import { IDBFactory } from "fake-indexeddb";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { carried, handoffToken, LEGACY_ORIGIN, movedBoot, movedBootScript, movedUrl, unionEvents } from "./moved";
import { mergeEvents } from "./progress";

const SITE = "https://myleet.dev";
const TOKEN = "ab".repeat(32);
const fns = { carried, movedUrl, handoffToken, unionEvents };

function memoryStorage(): Storage {
  const m = new Map<string, string>();
  return {
    get length() {
      return m.size;
    },
    key: (i: number) => [...m.keys()][i] ?? null,
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, String(v)),
    removeItem: (k: string) => void m.delete(k),
    clear: () => m.clear(),
  };
}

const FROM_OLD = `${LEGACY_ORIGIN}/`;

function page(href: string, referrer = "") {
  const u = new URL(href);
  const replace = vi.fn<(to: string) => void>();
  vi.stubGlobal("location", { origin: u.origin, pathname: u.pathname, search: u.search, hash: u.hash, href, replace });
  vi.stubGlobal("document", { referrer, documentElement: { style: { visibility: "" } } });
  return replace;
}

function put(db: IDBDatabase, entries: Record<string, unknown>): Promise<void> {
  return new Promise((resolve) => {
    const tx = db.transaction("kv", "readwrite");
    for (const [k, v] of Object.entries(entries)) tx.objectStore("kv").put(v, k);
    tx.oncomplete = () => resolve();
  });
}

function openKv(): Promise<IDBDatabase> {
  return new Promise((resolve) => {
    const r = indexedDB.open("myleet", 1);
    r.onupgradeneeded = () => r.result.createObjectStore("kv");
    r.onsuccess = () => resolve(r.result);
  });
}

function getAll(): Promise<Record<string, unknown>> {
  return openKv().then(
    (db) =>
      new Promise((resolve) => {
        const out: Record<string, unknown> = {};
        const c = db.transaction("kv").objectStore("kv").openCursor();
        c.onsuccess = () => {
          if (!c.result) {
            db.close();
            return resolve(out);
          }
          out[String(c.result.key)] = c.result.value;
          c.result.continue();
        };
      }),
  );
}

const settle = () => new Promise((r) => setTimeout(r, 30));

beforeEach(() => {
  vi.stubGlobal("indexedDB", new IDBFactory());
  vi.stubGlobal("localStorage", memoryStorage());
});
afterEach(() => vi.unstubAllGlobals());

describe("moved helpers", () => {
  it("keeps everything but the cached account", () => {
    expect(carried("myleet:streak")).toBe(true);
    expect(carried("myleet-theme")).toBe(true);
    expect(carried("myleet:me")).toBe(false);
    expect(carried("other")).toBe(false);
  });

  it("builds the new address with the token", () => {
    expect(movedUrl(SITE, "/plan", "", "", null)).toBe("https://myleet.dev/plan");
    expect(movedUrl(SITE, "/p/two-sum", "?lang=java", "#notes", TOKEN)).toBe(`https://myleet.dev/p/two-sum?lang=java&handoff=${TOKEN}#notes`);
    expect(movedUrl(SITE, "/", "", "", TOKEN)).toBe(`https://myleet.dev/?handoff=${TOKEN}`);
  });

  it("drops a token that came in with the link", () => {
    const planted = "cd".repeat(32);
    expect(movedUrl(SITE, "/", `?handoff=${planted}`, "", null)).toBe("https://myleet.dev/");
    expect(movedUrl(SITE, "/plan", `?a=1&handoff=${planted}&b=2`, "", TOKEN)).toBe(`https://myleet.dev/plan?a=1&b=2&handoff=${TOKEN}`);
  });

  it("reads only a well-formed token", () => {
    expect(handoffToken(`?handoff=${TOKEN}`)).toBe(TOKEN);
    expect(handoffToken(`?a=1&handoff=${TOKEN}&b=2`)).toBe(TOKEN);
    expect(handoffToken("?handoff=abc")).toBeNull();
    expect(handoffToken(`?xhandoff=${TOKEN}`)).toBeNull();
  });

  it("unions events the same way as progress", () => {
    const a = '{"t":"2026-12-01T10:00:00Z","k":1}\n{"t":"2026-12-03T10:00:00Z","k":3}\n';
    const b = '{"t":"2026-12-02T10:00:00Z","k":2}\n{"t":"2026-12-01T10:00:00Z","k":1}\nnot json\n';
    expect(unionEvents(a, b)).toBe(mergeEvents(a, b));
  });

  it("inlines as a script that parses", () => {
    expect(() => new Function(movedBootScript(SITE))).not.toThrow();
  });
});

describe("moving a browser over", () => {
  it("forwards an empty browser without a hand-off", async () => {
    const replace = page(`${LEGACY_ORIGIN}/learn?x=1#top`);
    const fetcher = vi.fn();
    vi.stubGlobal("fetch", fetcher);
    movedBoot(SITE, LEGACY_ORIGIN, fns);
    await settle();
    expect(fetcher).not.toHaveBeenCalled();
    expect(replace).toHaveBeenCalledWith("https://myleet.dev/learn?x=1#top");
    expect(await indexedDB.databases()).toEqual([]);
  });

  it("carries progress from the old address to the new one", async () => {
    const events = '{"t":"2026-12-01T10:00:00Z","k":1}\n';
    const db = await openKv();
    await put(db, { events, meta: { version: 0, dirty: true }, "draft:two-sum": { code: "pass", savedAt: 1 } });
    db.close();
    localStorage.setItem("myleet:streak", "3");
    localStorage.setItem("myleet:me", '{"id":"u"}');
    localStorage.setItem("unrelated", "1");

    const replace = page(`${LEGACY_ORIGIN}/plan`);
    let body = "";
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: string, init: RequestInit) => {
        body = String(init.body);
        return new Response(JSON.stringify({ token: TOKEN }), { status: 201 });
      }),
    );
    movedBoot(SITE, LEGACY_ORIGIN, fns);
    await settle();
    expect(replace).toHaveBeenCalledWith(`https://myleet.dev/plan?handoff=${TOKEN}`);
    expect(JSON.parse(body)).toEqual({
      ls: { "myleet:streak": "3" },
      kv: { events, meta: { version: 0, dirty: true }, "draft:two-sum": { code: "pass", savedAt: 1 } },
    });

    // The new address: a fresh browser profile for that origin.
    vi.stubGlobal("indexedDB", new IDBFactory());
    vi.stubGlobal("localStorage", memoryStorage());
    const replace2 = page(`https://myleet.dev/plan?handoff=${TOKEN}`, FROM_OLD);
    const fetcher = vi.fn(async () => new Response(body, { status: 200 }));
    vi.stubGlobal("fetch", fetcher);
    movedBoot(SITE, LEGACY_ORIGIN, fns);
    await settle();
    expect(fetcher).toHaveBeenCalledWith(`/api/handoff/${TOKEN}`);
    expect(localStorage.getItem("myleet:streak")).toBe("3");
    expect(localStorage.getItem("myleet:me")).toBeNull();
    expect(await getAll()).toEqual({ events, meta: { version: 0, dirty: true }, "draft:two-sum": { code: "pass", savedAt: 1 } });
    expect(replace2).toHaveBeenCalledWith("https://myleet.dev/plan");
  });

  it("merges into a browser that already used the new address", async () => {
    const mine = '{"t":"2026-12-05T10:00:00Z","k":5}\n';
    const theirs = '{"t":"2026-12-01T10:00:00Z","k":1}\n';
    const db = await openKv();
    await put(db, { events: mine, meta: { version: 4, dirty: false }, "draft:a": { code: "new", savedAt: 9 } });
    db.close();
    localStorage.setItem("myleet-theme", "latte");
    const handoff = { ls: { "myleet-theme": "mocha", "myleet:streak": "2" }, kv: { events: theirs, meta: { version: 1, dirty: false }, "draft:a": { code: "old", savedAt: 1 } } };
    const replace = page(`https://myleet.dev/?handoff=${TOKEN}`, FROM_OLD);
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(handoff), { status: 200 })));
    movedBoot(SITE, LEGACY_ORIGIN, fns);
    await settle();
    expect(await getAll()).toEqual({ events: theirs + mine, meta: { version: 4, dirty: true }, "draft:a": { code: "new", savedAt: 9 } });
    expect(localStorage.getItem("myleet-theme")).toBe("latte");
    expect(localStorage.getItem("myleet:streak")).toBe("2");
    expect(replace).toHaveBeenCalledWith("https://myleet.dev/");
  });

  it("stays on the old page when the hand-off fails", async () => {
    localStorage.setItem("myleet:streak", "3");
    const replace = page(`${LEGACY_ORIGIN}/`);
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 429 })));
    movedBoot(SITE, LEGACY_ORIGIN, fns);
    await settle();
    expect(replace).not.toHaveBeenCalled();
    expect(document.documentElement.style.visibility).toBe("");
  });

  it("opens the page anyway when the token was already used", async () => {
    const replace = page(`https://myleet.dev/learn?handoff=${TOKEN}`, FROM_OLD);
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 404 })));
    movedBoot(SITE, LEGACY_ORIGIN, fns);
    await settle();
    expect(replace).toHaveBeenCalledWith("https://myleet.dev/learn");
  });

  it("ignores a token that did not come from the old page", async () => {
    const replace = page(`https://myleet.dev/plan?handoff=${TOKEN}`, "https://evil.example/");
    const fetcher = vi.fn();
    vi.stubGlobal("fetch", fetcher);
    movedBoot(SITE, LEGACY_ORIGIN, fns);
    await settle();
    expect(fetcher).not.toHaveBeenCalled();
    expect(localStorage.length).toBe(0);
    expect(replace).toHaveBeenCalledWith("https://myleet.dev/plan");
  });

  it("does nothing on other addresses", async () => {
    const replace = page(`https://pr-62-myleet.anirudhkonidala.workers.dev/?handoff=${TOKEN}`);
    const fetcher = vi.fn();
    vi.stubGlobal("fetch", fetcher);
    movedBoot(SITE, LEGACY_ORIGIN, fns);
    await settle();
    expect(fetcher).not.toHaveBeenCalled();
    expect(replace).not.toHaveBeenCalled();
  });
});
