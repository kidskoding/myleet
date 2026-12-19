// Where the workspace back arrow returns: the page the learner came from, named, else Today.
import { ROUTES } from "./routes";

// Skills before Progress, so /progress/skills is Skills.
const PLACES: [string, string][] = [
  [ROUTES.today, "Today"],
  [ROUTES.plan, "Plan"],
  [ROUTES.skills, "Skills"],
  [ROUTES.progress, "Progress"],
  [ROUTES.review, "Review"],
  [ROUTES.learn, "Learn"],
  [ROUTES.companies, "Companies"],
  ["/notes", "the note"],
];

const placeName = (path: string): string | null => PLACES.find(([route]) => path === route || path.startsWith(`${route}/`))?.[1] ?? null;

export interface BackTarget {
  href: string;
  label: string;
  /** The previous history entry is that page, so going back restores its scroll and state. */
  history: boolean;
}

/** `previous` is the same-origin URL of the previous history entry; `from` a `ROUTES` key such as `skills`. */
export function backTarget(previous: string | null, from: string | null): BackTarget {
  if (previous) {
    const url = new URL(previous);
    const name = placeName(url.pathname);
    if (name) return { href: url.pathname + url.search + url.hash, label: `Back to ${name}`, history: true };
  }
  const route = from && Object.hasOwn(ROUTES, from) ? ROUTES[from as keyof typeof ROUTES] : null;
  const name = route && placeName(route.split(/[?#]/)[0] ?? "");
  if (route && name) return { href: route, label: `Back to ${name}`, history: false };
  return { href: ROUTES.today, label: "Back to Today", history: false };
}
