// The public repo: the star link in the top bar and account menu, and issue reports.
export const REPO_URL = "https://github.com/kidskoding/myleet";
export const ISSUES_URL = `${REPO_URL}/issues/new/choose`;

let stars: Promise<number | null> | undefined;

/** The Worker's hour-cached count; `null` when GitHub or the Worker can't say. */
export function starCount(): Promise<number | null> {
  stars ??= fetch("/api/github-stars")
    .then((r) => (r.ok ? (r.json() as Promise<{ stars?: unknown }>) : null))
    .then((b) => (typeof b?.stars === "number" ? b.stars : null))
    .catch(() => null);
  return stars;
}

export const formatStars = (n: number): string => (n >= 1000 ? `${(n / 1000).toFixed(1).replace(/\.0$/, "")}k` : String(n));

/** Fills every `[data-gh-count]` under `root` once the count arrives. */
export function paintStars(root: ParentNode = document): void {
  const spots = [...root.querySelectorAll<HTMLElement>("[data-gh-count]")];
  if (!spots.length) return;
  void starCount().then((n) => {
    if (n === null) return;
    for (const s of spots) {
      s.textContent = formatStars(n);
      s.hidden = false;
      s.closest("a")?.setAttribute("aria-label", `myleet on GitHub, ${n} ${n === 1 ? "star" : "stars"}`);
    }
  });
}
