// Draws the notes' Mermaid diagrams. Mermaid loads only on a page that has one, and the
// Mermaid source stays in the page as the fallback if it can't load.

type Mermaid = typeof import("mermaid").default;

let mermaid: Promise<Mermaid> | null = null;
let n = 0;

/** A token resolved to a computed color, since Mermaid can't read CSS variables. */
function token(name: string): string {
  const probe = document.createElement("span");
  probe.style.color = `var(${name})`;
  document.body.append(probe);
  const c = getComputedStyle(probe).color;
  probe.remove();
  return c;
}

function themeVariables() {
  const font = getComputedStyle(document.body).fontFamily;
  return {
    fontFamily: font,
    fontSize: "14px",
    background: token("--surface"),
    primaryColor: token("--surface-sunk"),
    primaryTextColor: token("--ink"),
    primaryBorderColor: token("--line-strong"),
    lineColor: token("--ink-3"),
    textColor: token("--ink-2"),
    edgeLabelBackground: token("--surface"),
    clusterBkg: token("--surface-sunk"),
    clusterBorder: token("--line"),
  };
}

export async function drawDiagrams(root: ParentNode = document): Promise<void> {
  const figs = [...root.querySelectorAll<HTMLElement>("[data-mermaid]")];
  if (!figs.length) return;
  try {
    mermaid ??= import("mermaid").then((m) => m.default);
    const m = await mermaid;
    m.initialize({ startOnLoad: false, securityLevel: "strict", theme: "base", themeVariables: themeVariables(), flowchart: { minNodeWidth: 24, padding: 6, nodeSpacing: 24, rankSpacing: 32 } });
    for (const fig of figs) {
      const src = fig.querySelector("code")?.textContent ?? "";
      const { svg } = await m.render(`diagram-${++n}`, src);
      let out = fig.querySelector<HTMLElement>(".diagram-svg");
      if (!out) {
        out = document.createElement("div");
        out.className = "diagram-svg";
        fig.prepend(out);
      }
      out.innerHTML = svg;
      // Shrinks to fit, but never below 86% (12px text); past that the diagram scrolls
      const el = out.querySelector("svg");
      const w = el?.viewBox.baseVal.width;
      if (el && w) Object.assign(el.style, { width: `${w}px`, maxWidth: "100%", minWidth: `${Math.round(w * 0.86)}px` });
      fig.dataset.drawn = "";
    }
  } catch (err) {
    // The source stays visible, so a failed render still leaves something to read.
    console.warn("Mermaid diagram failed to render", err);
  }
}
