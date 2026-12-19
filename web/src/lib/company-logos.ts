// Company logos: one SVG sprite (`/company-logos.svg`, built from Simple Icons) holds a
// symbol per company, a monochrome brand mark or a monogram tile, so pages only reference it.
import { esc, raw, type SafeHtml } from "./ui/html";
import logoManifest from "../assets/logos/manifest.json";

// A new manifest gets a new URL, including during client-side navigation.
const revision = [...JSON.stringify(logoManifest)].reduce((hash, c) => (Math.imul(hash, 31) + c.charCodeAt(0)) >>> 0, 0).toString(36);
export const LOGO_SPRITE = `/company-logos.svg?v=${revision}`;

/** True when the company has a real brand mark rather than a generated monogram tile. */
export const hasLogo = (slug: string): boolean => Object.hasOwn(logoManifest, slug);

/** A lettered tile in the page's ink, drawn behind a mark until it loads and left in place if it never does. */
function letterTile(letters: string): string {
  const size = letters.length > 2 ? 7.5 : letters.length > 1 ? 10 : 13;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" style="color-scheme:light dark"><g fill="CanvasText"><rect width="24" height="24" rx="6" fill-opacity=".14"/><text x="12" y="12" dy=".36em" text-anchor="middle" font-family="system-ui,-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif" font-size="${size}" font-weight="700" fill-opacity=".8">${esc(letters)}</text></g></svg>`;
  return `url('data:image/svg+xml,${encodeURIComponent(svg).replace(/'/g, "%27")}')`;
}

/** The mark before a company name; decorative, since the name sits beside it. `title` gives truer initials than the slug. */
export const companyLogo = (slug: string, cls = "", title = slug.replace(/_/g, " ")): SafeHtml =>
  // Inline size so every page (palette, landing) gets it without extra CSS; a consistent 24px box on the baseline.
  raw(
    `<img class="co-logo${cls ? ` ${esc(cls)}` : ""}" src="/company-marks/${esc(slug)}.svg?v=${revision}" width="24" height="24" style="width:24px;height:24px;object-fit:contain;flex:none;display:inline-block;vertical-align:-0.2em;background:${letterTile(monogram(title))} center/contain no-repeat" alt="" aria-hidden="true" loading="lazy" decoding="async"/>`,
  );

/** "Jane Street" -> "JS", "Ramp" -> "R", "Susquehanna (SIG)" -> "SIG", "IMC Trading" -> "IMC". */
export function monogram(title: string): string {
  const paren = /\(([A-Z0-9&]{2,4})\)/.exec(title)?.[1];
  if (paren) return paren;
  const words = title
    .replace(/\(.*?\)/g, "")
    .split(/[\s/]+/)
    .map((w) => w.replace(/[^A-Za-z0-9]/g, ""))
    .filter((w) => w && w.toLowerCase() !== "the");
  const first = words[0] ?? "?";
  if (/^[A-Z0-9]{2,4}$/.test(first)) return first;
  if (words.length === 1) return first.charAt(0).toUpperCase();
  return words
    .slice(0, 2)
    .map((w) => w.charAt(0).toUpperCase())
    .join("");
}
