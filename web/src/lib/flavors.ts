// Themes (Catppuccin, https://catppuccin.com, MIT, plus the other well-known editor themes). Each
// theme fills the Catppuccin colour slots: flavors.css holds the four Catppuccin flavors and
// themes.css the rest, generated with the resolved colours in flavors.json by
// tools/themes/generate.py. Use flavors.json only where CSS variables can't reach (canvas,
// theme-color, the boot script).
import data from "./flavors.json";

export const THEME_GROUPS = [
  { name: "Catppuccin", themes: ["latte", "frappe", "macchiato", "mocha"] },
  { name: "Gruvbox", themes: ["gruvbox-dark", "gruvbox-light"] },
  { name: "Solarized", themes: ["solarized-dark", "solarized-light"] },
  { name: "More dark themes", themes: ["tokyo-night", "dracula", "nord", "one-dark", "rose-pine", "kanagawa", "everforest"] },
] as const;
export type Flavor = (typeof THEME_GROUPS)[number]["themes"][number];
export const FLAVORS: readonly Flavor[] = THEME_GROUPS.flatMap((g) => g.themes);
export const LIGHT_FLAVORS: readonly Flavor[] = ["latte", "gruvbox-light", "solarized-light"];
/** Kept for the account's `night_flavor` field, which older Workers require. */
export type NightFlavor = "frappe" | "macchiato" | "mocha";

export const SITE_FLAVOR = "macchiato" satisfies Flavor;
export const DEFAULT_NIGHT: NightFlavor = SITE_FLAVOR;
/** Every theme draws its accent from its own palette; the account still stores this name. */
export const DEFAULT_ACCENT = "mauve";

export const FLAVOR_NAMES: Record<Flavor, string> = {
  latte: "Latte",
  frappe: "Frappé",
  macchiato: "Macchiato",
  mocha: "Mocha",
  "gruvbox-dark": "Gruvbox Dark",
  "gruvbox-light": "Gruvbox Light",
  "solarized-dark": "Solarized Dark",
  "solarized-light": "Solarized Light",
  "tokyo-night": "Tokyo Night",
  dracula: "Dracula",
  nord: "Nord",
  "one-dark": "One Dark",
  "rose-pine": "Rosé Pine",
  kanagawa: "Kanagawa",
  everforest: "Everforest",
};

export const isFlavor = (v: unknown): v is Flavor => FLAVORS.includes(v as Flavor);
export const isLight = (f: Flavor): boolean => LIGHT_FLAVORS.includes(f);

type Tokens = Record<string, string>;
const DATA = data as Record<Flavor, Tokens>;

/** Resolved hex per token name (as in CSS, without `--`) for one theme. */
export function flavorTokens(flavor: Flavor): Tokens {
  return DATA[flavor];
}

/**
 * The blocking head script: sets data-flavor, the derived data-theme and the browser chrome
 * colour before first paint. The storage key matches lib/prefs.ts.
 */
export const THEME_BOOT = `(function () {
  var GROUND = ${JSON.stringify(Object.fromEntries(FLAVORS.map((f) => [f, DATA[f].ground])))};
  var LIGHT = ${JSON.stringify(LIGHT_FLAVORS)};
  function apply() {
    var r = document.documentElement;
    var f = "${SITE_FLAVOR}";
    try {
      var t = localStorage.getItem("myleet-theme");
      if (t && Object.prototype.hasOwnProperty.call(GROUND, t)) f = t;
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
