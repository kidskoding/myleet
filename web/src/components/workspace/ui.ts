// Small DOM helpers for the workspace island: element builder, anchored popovers that
// close on Esc / outside click and return focus, the toast, and the polite live region.

import { toast as sharedToast } from "../../lib/ui/overlay";

type Child = Node | string | null | undefined | false;

export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs: Record<string, string | number | boolean | null | undefined | ((e: Event) => void)> = {},
  ...children: (Child | Child[])[]
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === null || v === undefined || v === false) continue;
    if (typeof v === "function") el.addEventListener(k.replace(/^on/, "").toLowerCase(), v);
    else if (k === "html") el.innerHTML = String(v);
    else if (k === "class") el.className = String(v);
    else el.setAttribute(k, v === true ? "" : String(v));
  }
  for (const c of children.flat()) if (c !== null && c !== undefined && c !== false) el.append(c);
  return el;
}

export function $<T extends Element = HTMLElement>(root: ParentNode, sel: string): T {
  const el = root.querySelector<T>(sel);
  if (!el) throw new Error(`workspace: missing ${sel}`);
  return el as T;
}

export function $$<T extends Element = HTMLElement>(root: ParentNode, sel: string): T[] {
  return [...root.querySelectorAll<T>(sel)];
}

let openPop: { close(restore?: boolean): void } | null = null;

export function closePopover(): boolean {
  if (!openPop) return false;
  openPop.close(true);
  return true;
}

const GAP = 6;

/** Whether a popover of height `h` goes above its anchor: only when it would run past the
 * viewport's bottom (an anchor in the phone's bottom bar) and there is more room above. */
export function opensAbove(a: { top: number; bottom: number }, h: number, viewH: number): boolean {
  return a.bottom + GAP + h > viewH - 8 && a.top > viewH - a.bottom;
}

/**
 * Shows `el` anchored under `anchor` (above it when there's no room below), right-aligned to
 * it or left-aligned with `align: "start"`, inside `host`. One at a time; Esc or a click outside closes it and returns
 * focus to the anchor.
 */
export function popover(
  host: HTMLElement,
  anchor: HTMLElement,
  el: HTMLElement,
  opts: { onClose?(): void; focus?: HTMLElement | null; align?: "start" | "end" } = {},
): () => void {
  openPop?.close(false);
  el.classList.add("popover");
  host.append(el);
  const place = () => {
    const a = anchor.getBoundingClientRect();
    const hb = host.getBoundingClientRect();
    const w = el.offsetWidth;
    let left = opts.align === "start" ? a.left - hb.left : a.right - hb.left - w;
    left = Math.max(8, Math.min(left, hb.width - w - 8));
    el.style.left = `${left}px`;
    const above = opensAbove(a, el.offsetHeight, innerHeight);
    el.classList.toggle("above", above);
    el.style.top = `${(above ? a.top - el.offsetHeight - GAP : a.bottom + GAP) - hb.top}px`;
  };
  place();
  anchor.setAttribute("aria-expanded", "true");
  const onKey = (e: KeyboardEvent) => {
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      close(true);
    }
  };
  const onDown = (e: PointerEvent) => {
    if (!el.contains(e.target as Node) && !anchor.contains(e.target as Node)) close(false);
  };
  const close = (restore = true) => {
    if (!el.isConnected) return;
    el.remove();
    anchor.setAttribute("aria-expanded", "false");
    document.removeEventListener("keydown", onKey, true);
    document.removeEventListener("pointerdown", onDown, true);
    window.removeEventListener("resize", place);
    if (openPop?.close === close) openPop = null;
    if (restore) anchor.focus();
    opts.onClose?.();
  };
  document.addEventListener("keydown", onKey, true);
  document.addEventListener("pointerdown", onDown, true);
  window.addEventListener("resize", place);
  openPop = { close };
  (opts.focus ?? el.querySelector<HTMLElement>("button, input, select, [tabindex]"))?.focus();
  return () => close(false);
}

/** A confirm with the consequence stated; the safe choice has focus. */
export function confirmPop(
  host: HTMLElement,
  anchor: HTMLElement,
  o: { title: string; body: string; ok: string; cancel: string; danger?: boolean },
): Promise<boolean> {
  return new Promise((resolve) => {
    let done = false;
    const finish = (v: boolean) => {
      if (done) return;
      done = true;
      close();
      resolve(v);
    };
    const cancel = h("button", { class: "btn btn-ghost", onclick: () => finish(false) }, o.cancel);
    const el = h(
      "div",
      { class: "confirm", role: "alertdialog", "aria-labelledby": "wsx-confirm-h", "aria-describedby": "wsx-confirm-p" },
      h("h3", { id: "wsx-confirm-h" }, o.title),
      h("p", { id: "wsx-confirm-p" }, o.body),
      h("div", { class: "acts" }, cancel, h("button", { class: o.danger ? "btn btn-quiet-danger" : "btn btn-primary", onclick: () => finish(true) }, o.ok)),
    );
    const close = popover(host, anchor, el, { focus: cancel, onClose: () => finish(false) });
  });
}

/** The shared toast (lib/ui/overlay), so the workspace looks and behaves like every page. */
export function toast(_slot: HTMLElement, text: string, undo?: () => void): void {
  sharedToast(text, undo ? { action: { label: "Undo", run: undo } } : {});
}

export function announcer(region: HTMLElement): (msg: string) => void {
  return (msg) => {
    region.textContent = "";
    // A fresh text node after a tick is read even when the message repeats.
    setTimeout(() => (region.textContent = msg), 40);
  };
}

export function formatDateTime(ms: number, now = Date.now()): string {
  const d = new Date(ms);
  const today = new Date(now);
  const same = d.toDateString() === today.toDateString();
  const yesterday = new Date(now - 86_400_000).toDateString() === d.toDateString();
  const time = d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" }).toLowerCase().replace(/\s/g, " ");
  if (same) return `Today, ${time}`;
  if (yesterday) return `Yesterday, ${time}`;
  return `${d.toLocaleDateString(undefined, { month: "short", day: "numeric" })}, ${time}`;
}

export function formatDay(ms: number): string {
  return new Date(ms).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}
