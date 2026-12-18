// Themes (Catppuccin, https://catppuccin.com, MIT, plus the other well-known editor themes). Each
// theme fills the Catppuccin colour slots: flavors.css holds the four Catppuccin flavors and
// themes.css the rest, generated with the resolved colours in flavors.json by
// tools/themes/generate.py. Use flavors.json only where CSS variables can't reach (canvas,
// theme-color, the boot script).
import data from "./flavors.json";

/** Theme families, each with its dark and light variants (the first of each is the family default). */
export const FAMILIES = [
  { id: "catppuccin", name: "Catppuccin", dark: ["macchiato", "frappe", "mocha"], light: ["latte"] },
  { id: "gruvbox", name: "Gruvbox", dark: ["gruvbox-dark"], light: ["gruvbox-light"] },
  { id: "tokyo-night", name: "Tokyo Night", dark: ["tokyo-night", "tokyo-night-storm", "tokyo-night-moon"], light: ["tokyo-night-day"] },
  { id: "rose-pine", name: "Rosé Pine", dark: ["rose-pine", "rose-pine-moon"], light: ["rose-pine-dawn"] },
  { id: "kanagawa", name: "Kanagawa", dark: ["kanagawa-wave", "kanagawa-dragon"], light: ["kanagawa-lotus"] },
  { id: "nord", name: "Nord", dark: ["nord"], light: ["nord-light"] },
  { id: "dracula", name: "Dracula", dark: ["dracula"], light: ["dracula-alucard"] },
  { id: "one", name: "One", dark: ["one-dark"], light: ["one-light"] },
  { id: "everforest", name: "Everforest", dark: ["everforest-dark"], light: ["everforest-light"] },
  { id: "solarized", name: "Solarized", dark: ["solarized-dark"], light: ["solarized-light"] },
] as const;
export type Family = (typeof FAMILIES)[number];
export type DarkFlavor = Family["dark"][number];
export type LightFlavor = Family["light"][number];
export type Flavor = DarkFlavor | LightFlavor;
export type Mode = "light" | "dark";
export const DARK_FLAVORS: readonly DarkFlavor[] = FAMILIES.flatMap((f) => f.dark);
export const LIGHT_FLAVORS: readonly LightFlavor[] = FAMILIES.flatMap((f) => f.light);
export const FLAVORS: readonly Flavor[] = [...DARK_FLAVORS, ...LIGHT_FLAVORS];
/** Kept for the account's `night_flavor` field, which older Workers require. */
export type NightFlavor = "frappe" | "macchiato" | "mocha";

export const SITE_FLAVOR = "macchiato" satisfies DarkFlavor;
export const SITE_LIGHT = "latte" satisfies LightFlavor;
export const DEFAULT_NIGHT: NightFlavor = SITE_FLAVOR;
/** Every theme draws its accent from its own palette; the account still stores this name. */
export const DEFAULT_ACCENT = "mauve";

/** The variant's own name, shown under its family. */
export const VARIANT_NAMES: Record<Flavor, string> = {
  latte: "Latte",
  frappe: "Frappé",
  macchiato: "Macchiato",
  mocha: "Mocha",
  "gruvbox-dark": "Dark",
  "gruvbox-light": "Light",
  "tokyo-night": "Night",
  "tokyo-night-storm": "Storm",
  "tokyo-night-moon": "Moon",
  "tokyo-night-day": "Day",
  "rose-pine": "Main",
  "rose-pine-moon": "Moon",
  "rose-pine-dawn": "Dawn",
  "kanagawa-wave": "Wave",
  "kanagawa-dragon": "Dragon",
  "kanagawa-lotus": "Lotus",
  nord: "Dark",
  "nord-light": "Light",
  dracula: "Dark",
  "dracula-alucard": "Alucard",
  "one-dark": "Dark",
  "one-light": "Light",
  "everforest-dark": "Dark",
  "everforest-light": "Light",
  "solarized-dark": "Dark",
  "solarized-light": "Light",
};

export const isFlavor = (v: unknown): v is Flavor => FLAVORS.includes(v as Flavor);
export const isLight = (f: Flavor): f is LightFlavor => LIGHT_FLAVORS.includes(f as LightFlavor);
export const familyOf = (f: Flavor): Family => FAMILIES.find((x) => (x.dark as readonly Flavor[]).includes(f) || (x.light as readonly Flavor[]).includes(f)) ?? FAMILIES[0];
/** "Catppuccin Macchiato", "Tokyo Night Storm", "Nord Light"; a family's plain variant is just "Nord". */
export function flavorName(f: Flavor): string {
  const v = VARIANT_NAMES[f];
  return ["Dark", "Main", "Night"].includes(v) ? familyOf(f).name : `${familyOf(f).name} ${v}`;
}

type Tokens = Record<string, string>;
const DATA = data as Record<Flavor, Tokens>;

/** Resolved hex per token name (as in CSS, without `--`) for one theme. */
export function flavorTokens(flavor: Flavor): Tokens {
  return DATA[flavor];
}

/**
 * The blocking head script: sets data-flavor, the derived data-theme and the browser chrome
 * colour before first paint. The storage keys match lib/prefs.ts.
 */
export const THEME_BOOT = `(function () {
  var GROUND = ${JSON.stringify(Object.fromEntries(FLAVORS.map((f) => [f, DATA[f].ground])))};
  var LIGHT = ${JSON.stringify(LIGHT_FLAVORS)};
  function apply() {
    var r = document.documentElement;
    var f = "${SITE_FLAVOR}";
    try {
      var light = localStorage.getItem("myleet-mode") === "light";
      var t = localStorage.getItem(light ? "myleet-light" : "myleet-dark");
      f = t && Object.prototype.hasOwnProperty.call(GROUND, t) && (LIGHT.indexOf(t) >= 0) === light ? t : light ? "${SITE_LIGHT}" : "${SITE_FLAVOR}";
      var p = JSON.parse(localStorage.getItem("myleet-prefs") || "{}");
      if (p.reduceMotion) r.dataset.motion = "reduce";
      if (p.font === "mono") r.dataset.font = "mono";
      if (p.readFont === "mono") r.dataset.readFont = "mono";
      // Fresh from a sign-in: the cached account may be someone else's, so don't paint it.
      if (/[?&]signed_in\b/.test(location.search)) localStorage.removeItem("myleet:me");
      r.dataset.auth = localStorage.getItem("myleet:me") ? "in" : "out";
    } catch (e) { r.dataset.auth = "out"; }
    r.dataset.flavor = f;
    r.dataset.theme = LIGHT.indexOf(f) >= 0 ? "light" : "dark";
    document.querySelectorAll('meta[name="theme-color"]').forEach(function (m) { m.content = GROUND[f]; });
  }
  apply();
  document.addEventListener("astro:after-swap", apply);
})();`;
