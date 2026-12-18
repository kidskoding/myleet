import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { renderNote } from "./build-note-html";
import { ALL_LINKS, followUpLink, habitLink, missLink, selfCheckLinks } from "./learn-links";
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

  it("sends a wrong follow-up to its habit, then its module, then the problem's note", () => {
    const modules = [{ id: "heaps", number: 8, title: "Heaps", techniques: [{ title: "Heap Basics", note: "curriculum/08_heaps/notes/01_heap_basics.md" }] }];
    const note = { path: "curriculum/01_arrays_and_hashing/notes/02_hashing.md", technique: "Hashing" };
    expect(followUpLink({ habit: "duplicates", module: "heaps" }, modules, note)?.href).toContain("guide/05_interview_problem_solving#");
    expect(followUpLink({ module: "heaps" }, modules, note)).toEqual({ href: "/notes/curriculum/08_heaps/notes/01_heap_basics", text: "Read the heap basics note" });
    expect(followUpLink({ habit: "unknown" }, modules, note)?.text).toBe("Re-read the hashing note");
    expect(followUpLink({}, modules, null)).toBeNull();
  });

  it("links a no on complexity or edge cases in a mock self-check", () => {
    expect(selfCheckLinks(null)).toEqual([]);
    expect(selfCheckLinks([false, true, null])).toEqual([]);
    expect(selfCheckLinks([true, false, false]).map((l) => l.href.split("#")[0])).toEqual(["/notes/guide/03_time_and_space_complexity", "/notes/guide/05_interview_problem_solving"]);
  });
});
