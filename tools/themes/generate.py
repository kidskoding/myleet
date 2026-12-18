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

# One block per theme: `id mode [wall partner]`, then indented lines of hex colours. Bare hexes are
# the 14 hues in HUES order (mauve is the accent); `slot=hex` pairs are neutrals. Missing neutrals
# sit where Macchiato (dark) or Latte (light) puts them between base and text. A light theme's
# wall (the dark band on the landing page) uses its partner's colours.
PALETTES = """
gruvbox-dark dark
  ebdbb2 d65d0e d3869b fe8019 fb4934 cc241d fe8019 fabd2f b8bb26 8ec07c 83a598 689d6a 83a598 b16286
  text=ebdbb2 subtext1=d5c4a1 subtext0=bdae93 overlay2=a89984 overlay1=928374 overlay0=7c6f64
  surface2=665c54 surface1=504945 surface0=3c3836 base=282828 crust=1d2021
gruvbox-light light gruvbox-dark
  af3a03 af3a03 8f3f71 af3a03 9d0006 cc241d af3a03 b57614 79740e 427b58 076678 427b58 076678 8f3f71
  text=282828 subtext1=3c3836 subtext0=504945 overlay2=665c54 overlay1=7c6f64 overlay0=928374
  surface2=a89984 surface1=bdae93 surface0=d5c4a1 base=fbf1c7 mantle=f2e5bc crust=ebdbb2
solarized-dark dark
  eee8d5 cb4b16 d33682 268bd2 dc322f dc322f cb4b16 b58900 859900 2aa198 2aa198 268bd2 268bd2 6c71c4
  text=93a1a1 subtext1=8a9899 subtext0=839496 overlay2=7a8d91 overlay1=6c8186 overlay0=586e75
  surface0=073642 base=002b36 crust=001f27
solarized-light light solarized-dark
  cb4b16 cb4b16 d33682 268bd2 dc322f dc322f cb4b16 b58900 859900 2aa198 2aa198 268bd2 268bd2 6c71c4
  text=073642 subtext1=586e75 subtext0=657b83 base=fdf6e3 mantle=eee8d5 crust=e6dfca
tokyo-night dark
  c0caf5 ff9e64 bb9af7 7aa2f7 f7768e db4b4b ff9e64 e0af68 9ece6a 73daca 7dcfff 2ac3de 7aa2f7 9d7cd8
  text=c0caf5 subtext1=a9b1d6 subtext0=9aa5ce overlay2=787c99 overlay1=737aa2 overlay0=565f89
  surface2=414868 surface1=3b4261 surface0=292e42 base=1a1b26 mantle=16161e crust=121218
tokyo-night-storm dark
  c0caf5 ff9e64 bb9af7 7aa2f7 f7768e db4b4b ff9e64 e0af68 9ece6a 73daca 7dcfff 2ac3de 7aa2f7 9d7cd8
  text=c0caf5 subtext1=a9b1d6 subtext0=9aa5ce overlay2=787c99 overlay1=737aa2 overlay0=565f89
  surface2=414868 surface1=3b4261 surface0=2f344d base=24283b mantle=1f2335 crust=1b1e2d
tokyo-night-moon dark
  c8d3f5 ff966c fca7ea 82aaff ff757f c53b53 ff966c ffc777 c3e88d 4fd6be 86e1fc 65bcff 82aaff c099ff
  text=c8d3f5 overlay2=828bb8 overlay1=737aa2 overlay0=636da6
  surface2=444a73 surface1=3b4261 surface0=2f334d base=222436 mantle=1e2030 crust=191a2a
tokyo-night-day light tokyo-night
  3760bf b15c00 9854f1 2e7de9 f52a65 c64343 b15c00 8c6c3e 587539 118c74 007197 006a83 2e7de9 7847bd
  text=3760bf subtext1=4c5a96 overlay2=737ba3 overlay0=a8aecb surface0=c4c8da base=e1e2e7 mantle=d6d8df crust=d0d5e3
dracula dark
  f8f8f2 ffb86c ff79c6 bd93f9 ff5555 ff6e6e ffb86c f1fa8c 50fa7b 8be9fd 8be9fd 8be9fd 6272a4 bd93f9
  text=f8f8f2 overlay0=6272a4 surface1=44475a base=282a36 mantle=21222c crust=191a21
dracula-alucard light dracula
  1f1f1f a34d14 a3144d 644ac9 cb3a2a cb3a2a a34d14 846e15 14710a 036a96 036a96 036a96 644ac9 644ac9
  text=1f1f1f overlay1=6c664b base=fffbeb mantle=f5f0dc crust=ece6cc
nord dark
  d8dee9 d08770 b48ead 88c0d0 bf616a bf616a d08770 ebcb8b a3be8c 8fbcbb 88c0d0 81a1c1 5e81ac b48ead
  text=eceff4 subtext1=d8dee9 surface2=4c566a surface1=434c5e surface0=3b4252
  base=2e3440 mantle=292e39 crust=242933
nord-light light nord
  d8dee9 d08770 b48ead 5e81ac bf616a bf616a d08770 ebcb8b a3be8c 8fbcbb 88c0d0 81a1c1 5e81ac b48ead
  text=2e3440 subtext1=3b4252 subtext0=434c5e overlay2=4c566a surface0=d8dee9
  base=eceff4 mantle=e5e9f0 crust=dfe4ec
one-dark dark
  d7dae0 d19a66 c678dd 61afef e06c75 be5046 d19a66 e5c07b 98c379 56b6c2 56b6c2 61afef 61afef c678dd
  text=d7dae0 subtext1=abb2bf overlay0=5c6370 surface0=3e4451 base=282c34 mantle=21252b crust=181a1f
one-light light one-dark
  383a42 986801 a626a4 4078f2 e45649 ca1243 986801 c18401 50a14f 0184bc 0184bc 4078f2 4078f2 a626a4
  text=383a42 overlay0=a0a1a7 surface0=e5e5e6 base=fafafa mantle=f0f0f1 crust=eaeaeb
rose-pine dark
  ebbcba ebbcba ebbcba c4a7e7 eb6f92 eb6f92 f6c177 f6c177 9ccfd8 3e8fb0 9ccfd8 3e8fb0 9ccfd8 c4a7e7
  text=e0def4 subtext0=908caa overlay0=6e6a86 surface2=524f67 surface1=403d52 surface0=26233a
  base=1f1d2e crust=191724
rose-pine-moon dark
  ea9a97 ea9a97 ea9a97 c4a7e7 eb6f92 eb6f92 f6c177 f6c177 9ccfd8 3e8fb0 9ccfd8 3e8fb0 9ccfd8 c4a7e7
  text=e0def4 subtext0=9a96b4 overlay0=6e6a86 surface2=56526e surface1=44415a surface0=393552
  base=2a273f crust=232136
rose-pine-dawn light rose-pine
  d7827e d7827e d7827e 907aa9 b4637a b4637a ea9d34 ea9d34 56949f 286983 56949f 286983 56949f 907aa9
  text=575279 subtext1=6e6a86 overlay0=9893a5 surface1=cecacd surface0=dfdad9
  base=fffaf3 mantle=faf4ed crust=f2e9e1
kanagawa-wave dark
  c8c093 ffa066 d27e99 7e9cd8 e46876 c34043 ffa066 e6c384 98bb6c 7aa89f 7fb4ca 7fb4ca 7e9cd8 957fb8
  text=dcd7ba subtext1=c8c093 overlay0=727169 surface2=54546d surface1=363646 surface0=2a2a37
  base=1f1f28 mantle=1a1a22 crust=16161d
kanagawa-dragon dark
  c8c093 b6927b a292a3 8ba4b0 c4746e c4746e b6927b c4b28a 87a987 8ea4a2 8ea4a2 8ba4b0 8ba4b0 8992a7
  text=c5c9c5 subtext1=a6a69c subtext0=9e9b93 overlay1=7a8382 overlay0=625e5a
  surface2=4a4845 surface1=393836 surface0=282727 base=181616 mantle=12120f crust=0d0c0c
kanagawa-lotus light kanagawa-wave
  545464 cc6d00 b35b79 4d699b c84053 c84053 cc6d00 77713f 6f894e 597b75 4e8ca2 6693bf 4d699b 624c83
  text=545464 overlay0=8a8980 surface0=dcd5ac base=f2ecbc mantle=e5ddb0 crust=e7dba0
everforest-dark dark
  d3c6aa e69875 d699b6 7fbbb3 e67e80 e67e80 e69875 dbbc7f a7c080 83c092 7fbbb3 7fbbb3 7fbbb3 d699b6
  text=d3c6aa overlay2=9da9a0 overlay1=859289 overlay0=7a8478 surface2=475258 surface1=3d484d
  surface0=343f44 base=2d353b mantle=272e33 crust=232a2e
everforest-light light everforest-dark
  5c6a72 f57d26 df69ba 3a94c5 f85552 f85552 f57d26 dfa000 8da101 35a77c 3a94c5 3a94c5 3a94c5 df69ba
  text=5c6a72 subtext1=5c6a72 overlay2=829181 overlay1=939f91 overlay0=a6b0a0 surface2=bdc3af surface1=e0dcc7
  surface0=e6e2cc base=fdf6e3 mantle=f4f0d9 crust=efebd4
gruvbox-dark-hard dark
  ebdbb2 d65d0e d3869b fe8019 fb4934 cc241d fe8019 fabd2f b8bb26 8ec07c 83a598 689d6a 83a598 b16286
  text=ebdbb2 subtext1=d5c4a1 subtext0=bdae93 overlay2=a89984 overlay1=928374 overlay0=7c6f64
  surface2=665c54 surface1=504945 surface0=3c3836 base=1d2021 mantle=181a1b crust=141617
gruvbox-dark-soft dark
  ebdbb2 d65d0e d3869b fe8019 fb4934 cc241d fe8019 fabd2f b8bb26 8ec07c 83a598 689d6a 83a598 b16286
  text=ebdbb2 subtext1=d5c4a1 subtext0=bdae93 overlay2=a89984 overlay1=928374 overlay0=7c6f64
  surface2=665c54 surface1=504945 surface0=45403d base=32302f mantle=2c2a29 crust=282828
gruvbox-light-hard light gruvbox-dark-hard
  af3a03 af3a03 8f3f71 af3a03 9d0006 cc241d af3a03 b57614 79740e 427b58 076678 427b58 076678 8f3f71
  text=282828 subtext1=3c3836 subtext0=504945 overlay2=665c54 overlay1=7c6f64 overlay0=928374
  surface2=a89984 surface1=bdae93 surface0=ebdbb2 base=f9f5d7 mantle=fbf1c7 crust=f2e5bc
gruvbox-light-soft light gruvbox-dark-soft
  af3a03 af3a03 8f3f71 af3a03 9d0006 cc241d af3a03 b57614 79740e 427b58 076678 427b58 076678 8f3f71
  text=282828 subtext1=3c3836 subtext0=504945 overlay2=665c54 overlay1=7c6f64 overlay0=928374
  surface2=a89984 surface1=bdae93 surface0=d5c4a1 base=f2e5bc mantle=ebdbb2 crust=e5d5ad
everforest-dark-hard dark
  d3c6aa e69875 d699b6 7fbbb3 e67e80 e67e80 e69875 dbbc7f a7c080 83c092 7fbbb3 7fbbb3 7fbbb3 d699b6
  text=d3c6aa overlay2=9da9a0 overlay1=859289 overlay0=7a8478
  surface2=414b50 surface1=374145 surface0=2e383c base=272e33 mantle=22282c crust=1e2326
everforest-dark-soft dark
  d3c6aa e69875 d699b6 7fbbb3 e67e80 e67e80 e69875 dbbc7f a7c080 83c092 7fbbb3 7fbbb3 7fbbb3 d699b6
  text=d3c6aa overlay2=9da9a0 overlay1=859289 overlay0=7a8478
  surface2=4d5960 surface1=434f55 surface0=3a464c base=333c43 mantle=2d353b crust=293136
everforest-light-hard light everforest-dark-hard
  5c6a72 f57d26 df69ba 3a94c5 f85552 f85552 f57d26 dfa000 8da101 35a77c 3a94c5 3a94c5 3a94c5 df69ba
  text=5c6a72 subtext1=5c6a72 overlay2=829181 overlay1=939f91 overlay0=a6b0a0
  surface2=bdc3af surface1=e8e5d5 surface0=edeada base=fffbef mantle=f8f5e4 crust=f2efdf
everforest-light-soft light everforest-dark-soft
  5c6a72 f57d26 df69ba 3a94c5 f85552 f85552 f57d26 dfa000 8da101 35a77c 3a94c5 3a94c5 3a94c5 df69ba
  text=5c6a72 subtext1=5c6a72 overlay2=829181 overlay1=939f91 overlay0=a6b0a0
  overlay2=6f7e6f surface2=bdc3af surface1=d8d3ba surface0=ddd8be base=f3ead3 mantle=eae4ca crust=e5dfc5
github-dark dark
  ffdcd7 ffa198 f778ba 58a6ff ff7b72 f85149 ffa657 d29922 3fb950 39c5cf 79c0ff 56d4dd 58a6ff d2a8ff
  text=e6edf3 subtext1=c9d1d9 subtext0=b1bac4 overlay2=8b949e overlay1=6e7681 overlay0=484f58
  surface2=30363d surface1=21262d surface0=161b22 base=0d1117 mantle=090c10 crust=010409
github-dark-dimmed dark
  ffb8b0 ff938a fc8dc7 539bf5 f47067 e5534b f69d50 c69026 57ab5a 39c5cf 6cb6ff 56d4dd 539bf5 dcbdfb
  text=adbac7 subtext1=a1adb9 subtext0=909dab overlay2=7d8a97 overlay1=6f7a87 overlay0=545d68
  surface2=444c56 surface1=373e47 surface0=2d333b base=22272e mantle=1e2228 crust=1c2128
github-light light github-dark
  a40e26 d1242f bf3989 0969da cf222e a40e26 bc4c00 9a6700 1a7f37 1b7c83 0550ae 1b7c83 0969da 8250df
  text=1f2328 subtext1=424a53 subtext0=57606a overlay2=656d76 overlay1=6e7781 overlay0=8c959f
  surface2=afb8c1 surface1=d0d7de surface0=eaeef2 base=ffffff mantle=f6f8fa crust=eaeef2
dracula-soft dark
  f6f6f4 f7c67f f286c4 bf9eee ee6666 f28c8c f7c67f e7ee98 62e884 97e1f1 97e1f1 97e1f1 7b7f8b bf9eee
  text=f6f6f4 overlay0=7b7f8b surface1=44475a base=282a36 mantle=21222c crust=191a21
one-dark-darker dark
  d7dae0 d19a66 c678dd 61afef e06c75 be5046 d19a66 e5c07b 98c379 56b6c2 56b6c2 61afef 61afef c678dd
  text=d7dae0 subtext1=abb2bf overlay0=5c6370 surface0=333842 base=23272e mantle=1e2227 crust=16191d
github-dark-high-contrast dark
  ffd6d4 ffb1af ff8dc7 71b7ff ff9492 ff6a69 ffb757 f0b72f 4ae168 56d4dd 91cbff 56d4dd 71b7ff dbb7ff
  text=f0f3f6 subtext1=d9dee3 subtext0=c4ccd4 overlay2=9ea7b3 overlay1=8b949e overlay0=7a828e
  surface2=525964 surface1=272b33 surface0=151b23 base=0a0c10 mantle=05070a crust=010409
github-dark-colorblind dark
  ffdfb6 fdac54 f778ba 58a6ff ec8e2c d47616 ffa657 d29922 58a6ff 39c5cf 79c0ff 56d4dd 58a6ff d2a8ff
  text=e6edf3 subtext1=c9d1d9 subtext0=b1bac4 overlay2=8b949e overlay1=6e7681 overlay0=484f58
  surface2=30363d surface1=21262d surface0=161b22 base=0d1117 mantle=090c10 crust=010409
github-dark-tritanopia dark
  ffdcd7 ffa198 f778ba 58a6ff ff7b72 f85149 ffa657 d29922 58a6ff 39c5cf 79c0ff 56d4dd 58a6ff d2a8ff
  text=e6edf3 subtext1=c9d1d9 subtext0=b1bac4 overlay2=8b949e overlay1=6e7681 overlay0=484f58
  surface2=30363d surface1=21262d surface0=161b22 base=0d1117 mantle=090c10 crust=010409
github-light-high-contrast light github-dark-high-contrast
  86061d a0111f 971368 0349b4 a0111f 86061d 702c00 744500 055d20 1b7c83 023b95 1b7c83 0349b4 622cbc
  text=0e1116 subtext1=1f2328 subtext0=343b43 overlay2=4b535d overlay1=66707b overlay0=88929d
  surface2=acb6c0 surface1=ced5dc surface0=e7ecf0 base=ffffff mantle=f6f8fa crust=e7ecf0
github-light-colorblind light github-dark-colorblind
  953800 bc4c00 bf3989 0969da bc4c00 953800 bc4c00 9a6700 0969da 1b7c83 0550ae 1b7c83 0969da 8250df
  text=1f2328 subtext1=424a53 subtext0=57606a overlay2=656d76 overlay1=6e7781 overlay0=8c959f
  surface2=afb8c1 surface1=d0d7de surface0=eaeef2 base=ffffff mantle=f6f8fa crust=eaeef2
github-light-tritanopia light github-dark-tritanopia
  a40e26 d1242f bf3989 0969da cf222e a40e26 bc4c00 9a6700 0969da 1b7c83 0550ae 1b7c83 0969da 8250df
  text=1f2328 subtext1=424a53 subtext0=57606a overlay2=656d76 overlay1=6e7781 overlay0=8c959f
  surface2=afb8c1 surface1=d0d7de surface0=eaeef2 base=ffffff mantle=f6f8fa crust=eaeef2
ayu-dark dark
  e6b673 f29668 d2a6ff e6b450 f07178 d95757 ff8f40 ffb454 aad94c 95e6cb 39bae6 59c2ff 59c2ff d2a6ff
  text=bfbdb6 subtext1=b3b1ad subtext0=a6a49f overlay2=8a8986 overlay1=6c7380 overlay0=565b66
  surface2=3d424d surface1=2d3640 surface0=1c212b base=0b0e14 mantle=080a0f crust=05070a
ayu-mirage dark
  ffdfb3 f29e74 dfbfff ffcc66 f28779 ff6666 ffad66 ffd173 d5ff80 95e6cb 5ccfe6 73d0ff 73d0ff dfbfff
  text=cccac2 subtext1=bfbdb6 subtext0=b0aea7 overlay2=8a9199 overlay1=707a8c overlay0=5c6773
  surface2=4a5263 surface1=343b4c surface0=2a3140 base=1f2430 mantle=1c212b crust=171b24
ayu-light light ayu-mirage
  e6ba7e ed9366 a37acc ffaa33 f07171 e65050 fa8d3e f2ae49 86b300 4cbf99 55b4d4 399ee6 399ee6 a37acc
  text=5c6166 subtext1=5c6166 subtext0=6b7075 overlay2=787b80 overlay1=8a9199 overlay0=adaeb1
  surface2=cfd1d2 surface1=e1e2e3 surface0=eceff1 base=fcfcfc mantle=f3f4f5 crust=e7eaed
nightfox dark
  f6b079 d16983 d67ad2 719cd6 c94f6d d16983 f4a261 dbc074 81b29a 63cdcf 7ad5d6 86abdc 719cd6 9d79d6
  text=cdcecf subtext1=aeafb0 overlay2=738091 overlay0=71839b
  surface2=39506d surface1=29394f surface0=212e3f base=192330 crust=131a24
duskfox dark
  ea9a97 f083a2 eb98c3 c4a7e7 eb6f92 f083a2 ea9a97 f6c177 a3be8c 9ccfd8 a6dae3 65b1cd 569fba c4a7e7
  text=e0def4 subtext1=cdcbe0 overlay2=817c9c overlay0=6e6a86
  surface2=4b4673 surface1=373354 surface0=2d2a45 base=232136 crust=191726
nordfox dark
  d89079 d06f79 bf88bc 81a1c1 bf616a d06f79 c9826b ebcb8b a3be8c 88c0d0 93ccdc 8cafd2 81a1c1 b48ead
  text=cdcecf subtext1=abb1bb overlay2=7e8188 overlay0=60728a
  surface2=5a657d surface1=444c5e surface0=39404f base=2e3440 crust=232831
terafox dark
  fdb292 eb746b cb7985 a1cdd8 e85c51 eb746b ff8349 fda47f 7aa4a1 a1cdd8 afd4de 73a3b7 5a93aa ad5c7c
  text=e6eaea subtext1=cbd9d8 overlay2=6d7f8b overlay0=587b7b
  surface2=2d4f56 surface1=254147 surface0=1d3337 base=152528 crust=0f1c1e
carbonfox dark
  ff7eb6 f16da6 ff7eb6 78a9ff ee5396 f16da6 3ddbd9 08bdba 25be6a 3ddbd9 52bdff 33b1ff 78a9ff be95ff
  text=f2f4f8 subtext1=b6b8bb overlay2=7b7c7e overlay0=6e6f70
  surface2=535353 surface1=353535 surface0=252525 base=161616 crust=0c0c0c
dayfox light nightfox
  955f61 b3434e a440b5 2848a9 a5222f b3434e ac5402 b86e28 396847 287980 488d93 4863b6 2848a9 6e33ce
  text=3d2b5a subtext1=643f61 subtext0=824d5b overlay2=837a72
  surface2=aab0ad surface1=d3c7bb surface0=e4dcd4 base=f6f2ee mantle=efe9e3 crust=e4dcd4
dawnfox light duskfox
  d7827e c26d85 d685af 907aa9 b4637a c26d85 d7827e ea9d34 618774 56949f 5ca7b4 2d81a3 286983 907aa9
  text=575279 subtext1=6e6a86 overlay2=7f7b93
  surface2=bdbfc9 surface1=ebdfe4 surface0=ebe0df base=faf4ed crust=ebe5df
material-oceanic dark
  c17e70 ff5370 bb80b3 80cbc4 f07178 ff5370 f78c6c ffcb6b c3e88d 89ddff 89ddff b2ccd6 82aaff c792ea
  text=eeffff subtext1=b0bec5 overlay0=546e7a surface2=37474f surface1=314549 surface0=2e3c43
  base=263238 crust=192227
material-darker dark
  c17e70 ff5370 bb80b3 80cbc4 f07178 ff5370 f78c6c ffcb6b c3e88d 89ddff 89ddff b2ccd6 82aaff c792ea
  text=eeffff subtext1=b0bec5 overlay0=545454 surface2=424242 surface1=2c2c2c surface0=292929
  base=212121 crust=1a1a1a
material-palenight dark
  c17e70 ff5370 bb80b3 80cbc4 f07178 ff5370 f78c6c ffcb6b c3e88d 89ddff 89ddff b2ccd6 82aaff c792ea
  text=a6accd subtext1=959dcb subtext0=9aa2c8 overlay1=7b82ad overlay0=676e95 surface2=444267 surface1=3a3f58 surface0=32374d
  base=292d3e crust=1b1e2b
material-deep-ocean dark
  c17e70 ff5370 bb80b3 80cbc4 f07178 ff5370 f78c6c ffcb6b c3e88d 89ddff 89ddff b2ccd6 82aaff c792ea
  text=a6accd subtext1=8f93a2 overlay0=464b5d surface2=3b3f51 surface1=2b2f40 surface0=1f2233
  base=0f111a crust=090b10
material-lighter light material-oceanic
  8d6e63 e53935 ff5370 39adb5 e53935 e53935 f76d47 f6a434 91b859 39adb5 39adb5 6182b8 6182b8 7c4dff
  text=546e7a subtext1=546e7a subtext0=607d8b overlay2=78909c surface2=cfd8dc surface1=e7eaec
  surface0=eeeeee base=fafafa mantle=f4f4f4 crust=eeeeee
flexoki-dark dark
  da702c d14d41 ce5d97 3aa99f d14d41 af3029 da702c d0a215 879a39 3aa99f 3aa99f 4385be 4385be 8b7ec8
  text=cecdc3 subtext1=b7b5ac subtext0=9f9d96 overlay2=878580 overlay1=6f6e69 overlay0=575653
  surface2=343331 surface1=282726 surface0=1c1b1a base=100f0f mantle=0d0c0c crust=0b0a0a
flexoki-light light flexoki-dark
  bc5215 af3029 a02f6f 24837b af3029 af3029 bc5215 ad8301 66800b 24837b 24837b 205ea6 205ea6 5e409d
  text=100f0f subtext1=403e3c subtext0=575653 overlay2=6f6e69 overlay1=878580 overlay0=b7b5ac
  surface2=cecdc3 surface1=dad8ce surface0=e6e4d9 base=fffcf0 mantle=f2f0e5 crust=e6e4d9
night-owl dark
  ecc48d ff5874 c792ea 82aaff ef5350 ff5874 f78c6c ffcb8b addb67 7fdbca 7fdbca 21c7a8 82aaff c792ea
  text=d6deeb subtext1=c5cfdd overlay2=7e97ac overlay1=5f7e97 overlay0=4b6479
  surface2=1d3b53 surface1=0e293f surface0=0b2942 base=011627 crust=010e1a
light-owl light night-owl
  c96765 bc5454 aa0982 4876d6 de3d3b bc5454 c96765 daaa01 08916a 0c969b 2aa298 288ed7 4876d6 994cc3
  text=403f53 subtext1=4f4f63 overlay2=7f869a surface2=d9d9d9 surface1=e0e7ea surface0=f0f0f0
  base=fbfbfb mantle=f6f6f6 crust=f0f0f0
"""

Theme = tuple[bool, str | None, list[str], dict[str, str]]


def parse_palettes(text: str) -> dict[str, Theme]:
    out: dict[str, Theme] = {}
    tid = ""
    for line in text.strip().split("\n"):
        if not line.startswith(" "):
            tid, mode, *partner = line.split()
            out[tid] = (mode == "light", partner[0] if partner else None, [], {})
            continue
        for tok in line.split():
            if "=" in tok:
                k, v = tok.split("=")
                out[tid][3][k] = f"#{v}"
            else:
                out[tid][2].append(f"#{tok}")
    for tid, (_, partner, hues, given) in out.items():
        assert len(hues) == len(HUES), tid
        assert {"text", "base", "crust"} <= given.keys(), tid
        assert partner is None or partner in out, tid
    return out


THEMES = parse_palettes(PALETTES)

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
    data = {f: data[f] for f in CATPPUCCIN}  # drop themes no longer in PALETTES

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
