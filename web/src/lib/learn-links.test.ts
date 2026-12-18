import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { renderNote } from "./build-note-html";
import { ALL_LINKS, habitLink, missLink } from "./learn-links";
import { ROOT } from "./test-util";

const REPO = join(ROOT, "..");

describe("learn links", () => {
  it("points every link at a heading that exists", () => {
    for (const l of ALL_LINKS) {
      const [path, anchor] = l.href.replace(/^\/notes\//, "").split("#");
      const md = readFileSync(join(REPO, `${path}.md`), "utf8");
      const ids = renderNote(md, `${path}.md`).html.match(/<h[1-6] id="([^"]+)"/g)?.map((h) => /id="([^"]+)"/.exec(h)?.[1]) ?? [];
      expect(ids, l.href).toContain(anchor);
    }
  });

  it("gives every habit the core reports a reading", () => {
    const src = readFileSync(join(REPO, "crates/core/src/mistakes.rs"), "utf8");
    const body = /pub enum Habit \{([^}]+)\}/.exec(src)?.[1] ?? "";
    const habits = body.split(",").map((s) => s.trim()).filter(Boolean).map((s) => s.replace(/[A-Z]/g, (c, i) => (i ? "_" : "") + c.toLowerCase()));
    expect(habits.length).toBeGreaterThan(8);
    for (const h of habits) expect(habitLink(h), h).not.toBeNull();
  });

  it("sends an approach miss to the technique note and an edge-case miss to the guide", () => {
    const note = { path: "curriculum/04_sliding_window/notes/02_variable_size_window.md", technique: "Variable Window" };
    expect(missLink("wrong_approach", note)).toEqual({ href: "/notes/curriculum/04_sliding_window/notes/02_variable_size_window", text: "Re-read the variable window note" });
    expect(missLink(null, note)?.text).toBe("Re-read the variable window note");
    expect(missLink(null, note, true)?.href).toContain("guide/05_interview_problem_solving#");
    expect(missLink("wrong_approach", note, true)?.text).toBe("Re-read the variable window note");
    expect(missLink("edge_cases", note)?.href).toContain("guide/05_interview_problem_solving#");
    expect(missLink("too_slow", null)?.href).toContain("guide/03_time_and_space_complexity#");
    expect(missLink("forgetting", note)).toBeNull();
    expect(missLink("cant_start", null)).toBeNull();
  });
});
