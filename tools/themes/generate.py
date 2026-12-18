"""Generate web/src/styles/themes.css and the matching entries in web/src/lib/flavors.json.

Every non-Catppuccin theme fills the same 26 Catppuccin colour slots, so the whole interface
(tokens.css, components, the editor) works unchanged. Each theme's slots are written as
`--ctp-<id>-<slot>` and its token blocks reuse the Macchiato (dark) or Latte (light) blocks
from flavors.css, with text colours deepened or lightened until they pass WCAG AA on the
theme's surface. `mauve` is the theme's accent.

Run from the repo root after editing a palette: `uv run python tools/themes/generate.py`.
"""

from __future__ import annotations

import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
WEB = ROOT / "web"
FLAVORS_CSS = WEB / "src/styles/flavors.css"
THEMES_CSS = WEB / "src/styles/themes.css"
FLAVORS_JSON = WEB / "src/lib/flavors.json"
CTP_CSS = WEB / "node_modules/@catppuccin/palette/css/catppuccin.css"

HUES = [
    "rosewater",
    "flamingo",
    "pink",
    "mauve",
    "red",
    "maroon",
    "peach",
    "yellow",
    "green",
    "teal",
    "sky",
    "sapphire",
    "blue",
    "lavender",
]
NEUTRALS = [
    "text",
    "subtext1",
    "subtext0",
    "overlay2",
    "overlay1",
    "overlay0",
    "surface2",
    "surface1",
    "surface0",
    "base",
    "mantle",
    "crust",
]
CATPPUCCIN = ["latte", "frappe", "macchiato", "mocha"]

# id: (light, wall partner for light themes, 14 hues in HUES order, neutrals given; the rest are
# placed between base and text where Macchiato or Latte puts them).
THEMES: dict[str, tuple[bool, str | None, list[str], dict[str, str]]] = {
    "gruvbox-dark": (
        False,
        None,
        [
            "#ebdbb2",
            "#d65d0e",
            "#d3869b",
            "#fe8019",
            "#fb4934",
            "#cc241d",
            "#fe8019",
            "#fabd2f",
            "#b8bb26",
            "#8ec07c",
            "#83a598",
            "#689d6a",
            "#83a598",
            "#b16286",
        ],
        {
            "text": "#ebdbb2",
            "subtext1": "#d5c4a1",
            "subtext0": "#bdae93",
            "overlay2": "#a89984",
            "overlay1": "#928374",
            "overlay0": "#7c6f64",
            "surface2": "#665c54",
            "surface1": "#504945",
            "surface0": "#3c3836",
            "base": "#282828",
            "crust": "#1d2021",
        },
    ),
    "gruvbox-light": (
        True,
        "gruvbox-dark",
        [
            "#af3a03",
            "#af3a03",
            "#8f3f71",
            "#af3a03",
            "#9d0006",
            "#cc241d",
            "#af3a03",
            "#b57614",
            "#79740e",
            "#427b58",
            "#076678",
            "#427b58",
            "#076678",
            "#8f3f71",
        ],
        {
            "text": "#282828",
            "subtext1": "#3c3836",
            "subtext0": "#504945",
            "overlay2": "#665c54",
            "overlay1": "#7c6f64",
            "overlay0": "#928374",
            "surface2": "#a89984",
            "surface1": "#bdae93",
            "surface0": "#d5c4a1",
            "base": "#fbf1c7",
            "mantle": "#f2e5bc",
            "crust": "#ebdbb2",
        },
    ),
    "tokyo-night": (
        False,
        None,
        [
            "#c0caf5",
            "#ff9e64",
            "#bb9af7",
            "#7aa2f7",
            "#f7768e",
            "#db4b4b",
            "#ff9e64",
            "#e0af68",
            "#9ece6a",
            "#73daca",
            "#7dcfff",
            "#2ac3de",
            "#7aa2f7",
            "#9d7cd8",
        ],
        {
            "text": "#c0caf5",
            "subtext1": "#a9b1d6",
            "subtext0": "#9aa5ce",
            "overlay2": "#787c99",
            "overlay1": "#737aa2",
            "overlay0": "#565f89",
            "surface2": "#414868",
            "surface1": "#3b4261",
            "surface0": "#292e42",
            "base": "#1a1b26",
            "mantle": "#16161e",
            "crust": "#121218",
        },
    ),
    "dracula": (
        False,
        None,
        [
            "#f8f8f2",
            "#ffb86c",
            "#ff79c6",
            "#bd93f9",
            "#ff5555",
            "#ff6e6e",
            "#ffb86c",
            "#f1fa8c",
            "#50fa7b",
            "#8be9fd",
            "#8be9fd",
            "#8be9fd",
            "#6272a4",
            "#bd93f9",
        ],
        {
            "text": "#f8f8f2",
            "overlay0": "#6272a4",
            "surface1": "#44475a",
            "base": "#282a36",
            "mantle": "#21222c",
            "crust": "#191a21",
        },
    ),
    "nord": (
        False,
        None,
        [
            "#d8dee9",
            "#d08770",
            "#b48ead",
            "#88c0d0",
            "#bf616a",
            "#bf616a",
            "#d08770",
            "#ebcb8b",
            "#a3be8c",
            "#8fbcbb",
            "#88c0d0",
            "#81a1c1",
            "#5e81ac",
            "#b48ead",
        ],
        {
            "text": "#eceff4",
            "subtext1": "#d8dee9",
            "surface2": "#4c566a",
            "surface1": "#434c5e",
            "surface0": "#3b4252",
            "base": "#2e3440",
            "mantle": "#292e39",
            "crust": "#242933",
        },
    ),
    "one-dark": (
        False,
        None,
        [
            "#d7dae0",
            "#d19a66",
            "#c678dd",
            "#61afef",
            "#e06c75",
            "#be5046",
            "#d19a66",
            "#e5c07b",
            "#98c379",
            "#56b6c2",
            "#56b6c2",
            "#61afef",
            "#61afef",
            "#c678dd",
        ],
        {
            "text": "#d7dae0",
            "subtext1": "#abb2bf",
            "overlay0": "#5c6370",
            "surface0": "#3e4451",
            "base": "#282c34",
            "mantle": "#21252b",
            "crust": "#181a1f",
        },
    ),
    "rose-pine": (
        False,
        None,
        [
            "#ebbcba",
            "#ebbcba",
            "#ebbcba",
            "#c4a7e7",
            "#eb6f92",
            "#eb6f92",
            "#f6c177",
            "#f6c177",
            "#9ccfd8",
            "#3e8fb0",
            "#9ccfd8",
            "#3e8fb0",
            "#9ccfd8",
            "#c4a7e7",
        ],
        {
            "text": "#e0def4",
            "subtext0": "#908caa",
            "overlay0": "#6e6a86",
            "surface2": "#524f67",
            "surface1": "#403d52",
            "surface0": "#26233a",
            "base": "#1f1d2e",
            "crust": "#191724",
        },
    ),
    "kanagawa": (
        False,
        None,
        [
            "#c8c093",
            "#ffa066",
            "#d27e99",
            "#7e9cd8",
            "#e46876",
            "#c34043",
            "#ffa066",
            "#e6c384",
            "#98bb6c",
            "#7aa89f",
            "#7fb4ca",
            "#7fb4ca",
            "#7e9cd8",
            "#957fb8",
        ],
        {
            "text": "#dcd7ba",
            "subtext1": "#c8c093",
            "overlay0": "#727169",
            "surface2": "#54546d",
            "surface1": "#363646",
            "surface0": "#2a2a37",
            "base": "#1f1f28",
            "mantle": "#1a1a22",
            "crust": "#16161d",
        },
    ),
    "everforest": (
        False,
        None,
        [
            "#d3c6aa",
            "#e69875",
            "#d699b6",
            "#7fbbb3",
            "#e67e80",
            "#e67e80",
            "#e69875",
            "#dbbc7f",
            "#a7c080",
            "#83c092",
            "#7fbbb3",
            "#7fbbb3",
            "#7fbbb3",
            "#d699b6",
        ],
        {
            "text": "#d3c6aa",
            "overlay2": "#9da9a0",
            "overlay1": "#859289",
            "overlay0": "#7a8478",
            "surface2": "#475258",
            "surface1": "#3d484d",
            "surface0": "#343f44",
            "base": "#2d353b",
            "mantle": "#272e33",
            "crust": "#232a2e",
        },
    ),
    "solarized-dark": (
        False,
        None,
        [
            "#eee8d5",
            "#cb4b16",
            "#d33682",
            "#268bd2",
            "#dc322f",
            "#dc322f",
            "#cb4b16",
            "#b58900",
            "#859900",
            "#2aa198",
            "#2aa198",
            "#268bd2",
            "#268bd2",
            "#6c71c4",
        ],
        {
            "text": "#93a1a1",
            "subtext1": "#8a9899",
            "subtext0": "#839496",
            "overlay2": "#7a8d91",
            "overlay1": "#6c8186",
            "overlay0": "#586e75",
            "surface0": "#073642",
            "base": "#002b36",
            "crust": "#001f27",
        },
    ),
    "solarized-light": (
        True,
        "solarized-dark",
        [
            "#cb4b16",
            "#cb4b16",
            "#d33682",
            "#268bd2",
            "#dc322f",
            "#dc322f",
            "#cb4b16",
            "#b58900",
            "#859900",
            "#2aa198",
            "#2aa198",
            "#268bd2",
            "#268bd2",
            "#6c71c4",
        ],
        {
            "text": "#073642",
            "subtext1": "#586e75",
            "subtext0": "#657b83",
            "base": "#fdf6e3",
            "mantle": "#eee8d5",
            "crust": "#e6dfca",
        },
    ),
}

# Tokens read as text on the surface; mixed toward the theme's text colour until they reach 4.5:1.
TEXT_TOKENS = ["pass", "fail", "due", "weak", "sharp", "accent", "code-gutter-active"] + [
    f"syn-{s}" for s in ["keyword", "def", "builtin", "string", "number", "operator", "type", "member", "param", "escape"]
]
AA = 4.5

Rgb = tuple[float, float, float, float]


def hex_rgb(h: str) -> Rgb:
    h = h.lstrip("#")
    return (int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16), 1.0)


def rgb_hex(c: Rgb) -> str:
    return "#" + "".join(f"{round(v):02x}" for v in c[:3])


def lum(c: Rgb) -> float:
    def ch(v: float) -> float:
        v /= 255
        return v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4

    r, g, b = (ch(v) for v in c[:3])
    return 0.2126 * r + 0.7152 * g + 0.0722 * b


def contrast(a: Rgb, b: Rgb) -> float:
    la, lb = sorted((lum(a), lum(b)), reverse=True)
    return (la + 0.05) / (lb + 0.05)


def mix(a: Rgb, b: Rgb, p: float) -> Rgb:
    # color-mix(in srgb) with premultiplied alpha, then unpremultiplied.
    al = a[3] * p + b[3] * (1 - p)
    if al == 0:
        return (0, 0, 0, 0)
    r, g, bl = (((a[i] * a[3] * p) + (b[i] * b[3] * (1 - p))) / al for i in range(3))
    return (r, g, bl, al)


def split_args(s: str) -> list[str]:
    out, depth, cur = [], 0, ""
    for ch in s:
        if ch == "," and depth == 0:
            out.append(cur.strip())
            cur = ""
            continue
        depth += ch == "("
        depth -= ch == ")"
        cur += ch
    out.append(cur.strip())
    return out


class Resolver:
    def __init__(self, defs: dict[str, str]):
        self.defs = defs

    def colour(self, expr: str) -> Rgb:
        expr = expr.strip()
        if expr.startswith("#"):
            return hex_rgb(expr)
        if expr == "transparent":
            return (0, 0, 0, 0)
        m = re.fullmatch(r"var\(--([\w-]+)\)", expr)
        if m:
            return self.colour(self.defs[m.group(1)])
        m = re.fullmatch(r"color-mix\(in srgb, (.*)\)", expr)
        if m:
            (a, pa), (b, pb) = (self._part(x) for x in split_args(m.group(1)))
            p = pa if pa is not None else (1 - pb if pb is not None else 0.5)
            return mix(self.colour(a), self.colour(b), p)
        raise ValueError(expr)

    def _part(self, s: str) -> tuple[str, float | None]:
        m = re.fullmatch(r"(.*\S)\s+([\d.]+)%", s)
        return (m.group(1), float(m.group(2)) / 100) if m else (s, None)

    def hex(self, name: str) -> str:
        c = self.colour(self.defs[name])
        if c[3] < 1:  # translucent tokens are listed as they look on the surface
            c = mix((c[0], c[1], c[2], 1), self.colour("var(--surface)"), c[3])
        return rgb_hex(c)


def decls(line: str) -> dict[str, str]:
    """Custom properties in every `{ ... }` block of one CSS line."""
    out: dict[str, str] = {}
    for body in re.findall(r"\{([^{}]*)\}", line):
        for d in body.split(";"):
            if ":" in d and d.strip().startswith("--"):
                k, v = d.split(":", 1)
                out[k.strip()[2:]] = v.strip()
    return out


def ctp_palette() -> dict[str, dict[str, str]]:
    css = CTP_CSS.read_text()
    out: dict[str, dict[str, str]] = {f: {} for f in CATPPUCCIN}
    for f, slot, v in re.findall(r"--ctp-(\w+)-(\w+): (#[0-9a-f]{6});", css):
        out[f][slot] = v
    return out


def flavor_lines(css: list[str], flavor: str) -> list[str]:
    sel = ':root, :root[data-flavor="latte"]' if flavor == "latte" else f':root[data-flavor="{flavor}"]'
    return [line for line in css if line.startswith(sel) or line.startswith(f':root[data-flavor="{flavor}"] [data-hue]')]


def fill_neutrals(given: dict[str, str], ref: dict[str, str]) -> dict[str, str]:
    """Missing neutrals sit where the reference flavor puts them between its base and text."""
    base, text = hex_rgb(given["base"]), hex_rgb(given["text"])
    rb, rt = hex_rgb(ref["base"]), hex_rgb(ref["text"])
    out = dict(given)
    for n in NEUTRALS:
        if n in out:
            continue
        if n == "mantle":
            out[n] = rgb_hex(mix(base, hex_rgb(given["crust"]), 0.5))
            continue
        rn = hex_rgb(ref[n])
        t = sum((rn[i] - rb[i]) / (rt[i] - rb[i]) for i in range(3) if rt[i] != rb[i]) / 3
        out[n] = rgb_hex(mix(text, base, t))
    return out


def deepest(res: Resolver, hue: str, toward: str, against: str, target: float) -> int:
    """Largest share (step 5) of `hue` mixed into `toward` that keeps `target` contrast on `against`."""
    bg = res.colour(against)
    for k in range(100, -1, -5):
        c = res.colour(f"color-mix(in srgb, {hue} {k}%, {toward})") if k < 100 else res.colour(hue)
        if contrast(c, bg) >= target:
            return k
    return 0


def as_mix(hue: str, k: int, toward: str) -> str:
    return hue if k == 100 else f"color-mix(in srgb, {hue} {k}%, {toward})"


def hue_of(value: str) -> str:
    m = re.fullmatch(r"color-mix\(in srgb, (.*)\)", value)
    if m and m.group(1).endswith("var(--ctp-text)"):
        return re.sub(r"\s+[\d.]+%$", "", split_args(m.group(1))[0])
    return value


def build(
    tid: str,
    light: bool,
    partner: str | None,
    hues: list[str],
    given: dict[str, str],
    tmpl: list[str],
    generic: dict[str, str],
    ref: dict[str, str],
) -> tuple[list[str], dict[str, str]]:
    palette = dict(zip(HUES, hues, strict=True)) | fill_neutrals(given, ref)
    src = "latte" if light else "macchiato"
    lines = []
    for line in tmpl:
        line = line.replace(':root, :root[data-flavor="latte"]', f':root[data-flavor="{tid}"]').replace(
            f'data-flavor="{src}"', f'data-flavor="{tid}"'
        )
        line = line.replace(f"--ctp-{src}-", f"--ctp-{tid}-")
        if partner:
            line = line.replace("--ctp-mocha-", f"--ctp-{partner}-")
        lines.append(line)
    defs = {f"ctp-{tid}-{k}": v for k, v in palette.items()}
    if partner:
        p_light, _, p_hues, p_given = THEMES[partner]
        defs |= {f"ctp-{partner}-{k}": v for k, v in (dict(zip(HUES, p_hues, strict=True)) | fill_neutrals(p_given, ref)).items()}
    for line in lines:
        if "[data-hue]" not in line:
            defs |= decls(line)
    defs |= generic
    res = Resolver(defs)

    # Text tokens: as much of the hue as AA allows.
    def put(tok: str, val: str) -> None:
        for i, ln in enumerate(lines):
            lines[i] = re.sub(rf"(?<![\w-])--{tok}: [^;]*;", lambda _m: f"--{tok}: {val};", ln)
        defs[tok] = val

    for tok in TEXT_TOKENS:
        hue = hue_of(defs[tok])
        put(tok, as_mix(hue, deepest(res, hue, "var(--ctp-text)", "var(--ctp-base)", AA), "var(--ctp-text)"))
    # Button fill against its label.
    put(
        "accent-fill",
        as_mix("var(--ctp-mauve)", deepest(res, "var(--ctp-mauve)", "var(--ctp-text)", defs["on-accent"], AA), "var(--ctp-text)"),
    )

    # Module hues: --mod-ink = color-mix(--mod mod-k, text) must read on the surface.
    def mod_k(slot: str) -> int:
        return deepest(res, f"var(--ctp-{slot})", "var(--ctp-text)", "var(--ctp-base)", AA)

    sel = f':root[data-flavor="{tid}"] [data-hue'
    hue_line = [f"{sel}] {{ --mod-k: {mod_k('overlay2')}%; }}"]
    hue_line += [f'{sel}="{i:02d}"] {{ --mod-k: {mod_k(slot)}%; }}' for i, slot in enumerate(HUE_ORDER, 1)]
    lines = [ln for ln in lines if "[data-hue]" not in ln] + [" ".join(hue_line)]
    vars_line = f":root {{ {' '.join(f'--ctp-{tid}-{k}: {v};' for k, v in palette.items())} }}"
    return [vars_line, *lines], defs


HUE_ORDER: list[str] = []


def main() -> None:
    css = FLAVORS_CSS.read_text().split("\n")
    generic = decls(next(ln for ln in css if ln.startswith(":root {")))
    HUE_ORDER.extend(re.findall(r"--mod: var\(--ctp-(\w+)\)", next(ln for ln in css if ln.startswith('[data-hue="01"]'))))
    ctp = ctp_palette()
    data = json.loads(FLAVORS_JSON.read_text())
    keys = [k for k in data["macchiato"] if k != "accents"] + [
        "ctp-accent",
        "accent",
        "accent-fill",
        "on-accent",
        "accent-soft",
        "wall-accent",
    ]

    # Catppuccin keeps its hand-tuned values, flattened to the one accent.
    for f in CATPPUCCIN:
        accents = data[f].pop("accents", None)
        if accents:
            data[f] |= accents["mauve"]

    out = ["/* GENERATED by tools/themes/generate.py. Do not hand-edit; change the palettes there and re-run. */"]
    report = []
    for tid, (light, partner, hues, given) in THEMES.items():
        ref = ctp["latte" if light else "macchiato"]
        lines, defs = build(tid, light, partner, hues, given, flavor_lines(css, "latte" if light else "macchiato"), generic, ref)
        out += lines
        res = Resolver(defs)
        data[tid] = {k: res.hex(k) for k in keys}
        surf = res.colour("var(--surface)")
        for tok, need in [("ink-3", AA), ("control-edge", 3.0), *((t, AA) for t in TEXT_TOKENS)]:
            c = contrast(res.colour(f"var(--{tok})"), surf)
            if c < need:
                report.append(f"{tid}: --{tok} {c:.2f}:1")
        c = contrast(res.colour("var(--accent-fill)"), res.colour("var(--on-accent)"))
        if c < AA:
            report.append(f"{tid}: button label {c:.2f}:1")
    THEMES_CSS.write_text("\n".join(out) + "\n")
    FLAVORS_JSON.write_text(json.dumps(data, indent=1) + "\n")
    print("\n".join(report) or "all text tokens pass AA")


if __name__ == "__main__":
    main()
