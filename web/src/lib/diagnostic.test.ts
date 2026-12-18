import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { ItemProgress } from "./attempts";
import { CODING_MAX, codingLead, DONT_KNOW_COPY, excerpt, failingSubmitCopy, stepBack, targetLine, topicOf, findings, findingText, startCopy, summaryLine, countsLine, gradeAnswer, gradeCoding, nextCoding, OPTIONS, placementItems, QUESTIONS, questions, QUICK_MS, topicById, topicProblems, type DiagnosticState, type Finding, type Grade } from "./diagnostic";
import { ROOT } from "./test-util";
import { createTrainer } from "./trainer";
import type { Catalog } from "./types";

const catalogText = readFileSync(join(ROOT, "public/data/catalog.json"), "utf8");
const c = JSON.parse(catalogText) as Catalog;
const byId = new Map(c.problems.map((p) => [p.id, p]));

const state = (seed: number, over: Partial<DiagnosticState> = {}): DiagnosticState => ({ seed, started: 0, answers: [], coding: [], ...over });

/** Answers every question: right for `right` topics, "I don't know" for the rest. */
function answerAll(seed: number, right: string[]) {
  const qs = questions(c, seed);
  const answers = qs.map((q) => ({ topic: q.topic, problem: q.problem, choice: right.includes(q.topic) ? q.answer : null, ms: 20_000 }));
  return { qs, s: state(seed, { answers }) };
}

const finished = (passed: boolean, extra: Partial<NonNullable<ItemProgress["finished"]>> = {}): ItemProgress => ({
  problem: "x",
  started: true,
  finished: { id: "a", problem: "x", mode: "placement", start: 0, end: 1, passed, gaveUp: false, hints: 0, peeks: 0, elapsedMs: 60_000, ...extra },
});

describe("questions", () => {
  it("are the same for the same seed and differ across seeds", () => {
    expect(questions(c, 7)).toEqual(questions(c, 7));
    const seen = new Set(Array.from({ length: 20 }, (_, i) => questions(c, i).map((q) => q.problem).join()));
    expect(seen.size).toBeGreaterThan(1);
  });

  it("ask eight distinct topics from real problems, the answer among four options", () => {
    for (let seed = 0; seed < 200; seed++) {
      const qs = questions(c, seed);
      expect(qs).toHaveLength(QUESTIONS);
      expect(new Set(qs.map((q) => q.topic)).size).toBe(QUESTIONS);
      for (const q of qs) {
        const p = byId.get(q.problem);
        const t = topicById(q.topic);
        expect(p && t).toBeTruthy();
        expect(c.modules[p?.module ?? -1]?.id).toBe(t?.module);
        expect(["easy", "medium"]).toContain(p?.difficulty);
        expect(q.options).toHaveLength(OPTIONS);
        expect(new Set(q.options).size).toBe(OPTIONS);
        expect(q.options).toContain(q.answer);
        if (t?.giveaway) expect(p?.title).not.toMatch(t.giveaway);
      }
    }
  });

  it("always cover the six core patterns", () => {
    const topics = questions(c, 3).map((q) => q.topic);
    for (const t of ["hashing", "two-pointers", "sliding-window", "binary-search", "trees", "graphs"]) expect(topics).toContain(t);
  });
});

describe("grading", () => {
  it("grades answers by correctness and speed", () => {
    const q = { answer: "Heap" };
    expect(gradeAnswer(q, { choice: "Heap", ms: 1000 })).toBe("clean");
    expect(gradeAnswer(q, { choice: "Heap", ms: QUICK_MS + 1 })).toBe("hinted");
    expect(gradeAnswer(q, { choice: "Stack", ms: 1000 })).toBe("failed");
    expect(gradeAnswer(q, { choice: null, ms: 1000 })).toBe("skipped");
  });

  it("grades coding attempts, a give-up as a skip", () => {
    expect(gradeCoding({ problem: "x", started: false, finished: null }, 600)).toBeNull();
    expect(gradeCoding(finished(true), 600)).toBe("clean");
    expect(gradeCoding(finished(true, { hints: 1 }), 600)).toBe("hinted");
    expect(gradeCoding(finished(true, { elapsedMs: 700_000 }), 600)).toBe("hinted");
    expect(gradeCoding(finished(false), 600)).toBe("failed");
    expect(gradeCoding(finished(false, { gaveUp: true }), 600)).toBe("skipped");
  });
});

describe("coding steps", () => {
  it("starts easy on the first missed topic", () => {
    const { qs, s } = answerAll(11, ["hashing", "two-pointers"]);
    const first = nextCoding(c, s, qs, []);
    expect(first?.topic).toBe("sliding-window");
    expect(first?.difficulty).toBe("easy");
    expect(byId.get(first?.problem ?? "")?.difficulty).toBe("easy");
  });

  it("starts medium when every answer was right, and steps up after a clean pass", () => {
    const { qs, s } = answerAll(5, questions(c, 5).map((q) => q.topic));
    const first = nextCoding(c, s, qs, []);
    expect(first?.difficulty).toBe("medium");
    const s2 = { ...s, coding: [first as NonNullable<typeof first>] };
    const second = nextCoding(c, s2, qs, ["clean"]);
    expect(second?.difficulty).toBe("hard");
    expect(second?.topic).not.toBe(first?.topic);
    expect(nextCoding(c, s2, qs, ["failed"])?.difficulty).toBe("medium");
  });

  it("keeps a missed topic easy after a clean pass in another", () => {
    for (let seed = 0; seed < 50; seed++) {
      const all = questions(c, seed).map((q) => q.topic);
      const { qs, s } = answerAll(seed, all.filter((t) => t !== "graphs"));
      const known = qs.find((q) => q.topic !== "graphs")!;
      const done = { topic: known.topic, problem: "x", difficulty: "medium" as const };
      const next = nextCoding(c, { ...s, coding: [done] }, qs, ["clean"]);
      expect(next?.topic).toBe("graphs");
      expect(next?.difficulty).toBe("easy");
    }
  });

  it("waits for the current problem, and stops after two without a clean pass or at the cap", () => {
    const { qs, s } = answerAll(2, []);
    const a = nextCoding(c, s, qs, []);
    const b = nextCoding(c, { ...s, coding: [a!] }, qs, ["failed"]);
    expect(nextCoding(c, { ...s, coding: [a!] }, qs, [null])).toBeNull();
    expect(nextCoding(c, { ...s, coding: [a!, b!] }, qs, ["failed", "skipped"])).toBeNull();
    const third = nextCoding(c, { ...s, coding: [a!, b!] }, qs, ["clean", "failed"]);
    expect(third).not.toBeNull();
    expect(nextCoding(c, { ...s, coding: [a!, b!, third!] }, qs, ["clean", "clean", "clean"])).toBeNull();
    expect(CODING_MAX).toBe(3);
    const used = [a, b, third].map((x) => x?.problem);
    expect(new Set(used).size).toBe(3);
    for (const q of qs) expect(used).not.toContain(q.problem);
  });
});

describe("results", () => {
  it("keeps one item per topic, the coding grade over the answer, in topic order", () => {
    const { qs, s } = answerAll(9, ["hashing"]);
    const code = nextCoding(c, s, qs, [])!;
    const items = placementItems({ ...s, coding: [code] }, qs, ["clean"]);
    expect(items).toHaveLength(QUESTIONS);
    const coded = items.find((i) => i.problem === code.problem);
    expect(coded).toMatchObject({ passed: true, skipped: false, over_time: false, answered: false });
    expect(items.find((i) => i.topic === "hash map or set")).toMatchObject({ passed: true, over_time: false, answered: true });
    expect(items.filter((i) => i.skipped)).toHaveLength(QUESTIONS - 2);
    for (const i of items) expect(i.topic).not.toMatch(/[:,]/);
  });

  it("round-trips through the core placement line", () => {
    const t = createTrainer(catalogText, { module: readFileSync(join(ROOT, "src/wasm/myleet_wasm_bg.wasm")) });
    const { qs, s } = answerAll(4, ["hashing", "two-pointers"]);
    const grades: Grade[] = [];
    const line = t.placementDone(placementItems(s, qs, grades), Date.parse("2026-11-14T15:00:00Z"));
    const pl = t.placement(`${line}\n`);
    expect(pl.done).toBe(true);
    // A quick right answer alone is spotted: only a clean coding pass makes a topic strong.
    expect(pl.result?.items.filter((i) => i.level === "spotted")).toHaveLength(2);
    expect(pl.result?.items.filter((i) => i.level === "strong")).toHaveLength(0);
    expect(pl.recommend).toBe("sliding_window");
    // The diagnostic guides study only: no problem has a review rung.
    expect(Object.values(t.states(`${line}\n`)).every((st) => st.rung < 0)).toBe(true);
  });
});

describe("excerpt", () => {
  it("keeps the statement before the examples", () => {
    const md = "Given an array.\n\nReturn the answer.\n\n**Example 1:**\n\n```\nnums = [1]\n```";
    expect(excerpt(md)).toBe("Given an array.\n\nReturn the answer.");
    expect(excerpt("One.\n\nTwo is long.", 6)).toBe("One.");
  });
});

describe("company pick", () => {
  const pl = (c.playlists.find((p) => p.entries.filter((e) => e.problem !== null).length > 30) ?? c.playlists[0]) as Catalog["playlists"][number];

  it("takes the first coding problem from the company set at medium in an unsure topic", () => {
    let hit = 0;
    for (let seed = 0; seed < 40; seed++) {
      const { qs, s } = answerAll(seed, []);
      const item = nextCoding(c, s, qs, [], pl);
      if (!item?.company) continue;
      hit++;
      const inSet = pl.entries.some((e) => e.problem !== null && c.problems[e.problem]?.id === item.problem);
      expect(inSet).toBe(true);
      expect(item.difficulty).toBe("medium");
      expect(byId.get(item.problem)?.difficulty).toBe("medium");
    }
    expect(hit).toBeGreaterThan(0);
  });

  it("falls back to the usual choice without a company, and only picks it first", () => {
    const { qs, s } = answerAll(3, []);
    expect(nextCoding(c, s, qs, [])?.company).toBeUndefined();
    const first = nextCoding(c, s, qs, [], pl);
    if (first) s.coding.push(first);
    expect(nextCoding(c, s, qs, ["clean"], pl)?.company).toBeUndefined();
  });

  it("skips topics answered right", () => {
    const { qs, s } = answerAll(5, qsTopics(5));
    expect(nextCoding(c, s, qs, [], pl)?.company).toBeUndefined();
  });
});
function qsTopics(seed: number) {
  return questions(c, seed).map((q) => q.topic);
}

describe("finding text", () => {
  it("says where each row came from", () => {
    expect(findingText({ source: "coded", grade: "clean", mins: 9 }, "Sliding window")).toBe("You coded the sliding window problem cleanly in 9 minutes");
    expect(findingText({ source: "coded", grade: "clean", mins: 1 }, "Stack")).toBe("You coded the stack problem cleanly in 1 minute");
    expect(findingText({ source: "answered", grade: "skipped" }, "Intervals: sort and sweep")).toBe("You weren't sure which pattern fits, and this one needs sorting the intervals by start and sweeping through them");
    expect(findingText({ source: "answered", grade: "clean" }, "Tree DFS or BFS")).toBe("You spotted the tree pattern right away");
    expect(findingText({ source: "answered", grade: "failed", chose: "Sort first" }, "Heap")).toBe(`You picked "Sort first", but this one needs a heap that keeps the smallest or largest item on top`);
  });

  it("builds findings from coding and answers, and the summary leads with code", () => {
    const { qs, s } = answerAll(2, []);
    const coding = [{ topic: qs[0]?.topic ?? "", problem: "zz", difficulty: "medium" as const }];
    const fs = findings({ ...s, coding }, qs, ["clean"], [6]);
    expect(fs.zz).toEqual({ source: "coded", grade: "clean", mins: 6 });
    const line = summaryLine(Object.values(fs));
    expect(line.startsWith("You coded")).toBe(true);
    expect(line).toContain("pattern questions covered");
    expect(line.endsWith(".")).toBe(false);
  });
});

describe("questions for a target company", () => {
  const index = new Map(c.problems.map((p, i) => [p.id, i]));
  /** A made-up company set: `n` problems from each named topic. */
  const set = (mix: Record<string, number>) => ({
    id: "000_test",
    title: "Test Co",
    group: "Big Tech" as const,
    focus: "",
    entries: Object.entries(mix).flatMap(([topic, n]) =>
      topicProblems(c, topicById(topic)!, ["easy", "medium", "hard"]).slice(0, n).map((p) => ({ title: p.title, url: p.url, problem: index.get(p.id) ?? null })),
    ),
  });
  const extras = (seed: number, pl?: ReturnType<typeof set>) => questions(c, seed, pl).map((q) => q.topic).filter((t) => ["dp", "intervals", "heaps", "stack"].includes(t));

  it("ask the two topics the company's set uses most", () => {
    const pl = set({ dp: 6, intervals: 3, heaps: 1 });
    for (let seed = 0; seed < 20; seed++) expect(extras(seed, pl).sort()).toEqual(["dp", "intervals"]);
  });

  it("break a tie with the seed, so runs still vary", () => {
    const pl = set({ heaps: 4 });
    const seen = new Set(Array.from({ length: 20 }, (_, seed) => extras(seed, pl).sort().join()));
    for (const s of seen) expect(s).toContain("heaps");
    expect(seen.size).toBeGreaterThan(1);
  });

  it("stay exactly as before with no company, or a set that uses none of these topics", () => {
    const pl = set({ hashing: 5 });
    for (let seed = 0; seed < 10; seed++) {
      expect(questions(c, seed, null)).toEqual(questions(c, seed));
      expect(questions(c, seed, pl)).toEqual(questions(c, seed));
    }
  });

  it("keep the core six topics", () => {
    const core = ["hashing", "two-pointers", "sliding-window", "binary-search", "trees", "graphs"];
    const topics = questions(c, 4, set({ stack: 5 })).map((q) => q.topic);
    for (const t of core) expect(topics).toContain(t);
  });
});

describe("countsLine", () => {
  it("names only the verdicts that came up", () => {
    expect(countsLine({ strong: 2, spotted: 3, shaky: 0, start: 1 })).toBe("You're strong on 2 patterns, you spotted 3, and you'll start on 1");
    expect(countsLine({ strong: 0, spotted: 1, shaky: 0, start: 0 })).toBe("You spotted 1 pattern");
    expect(countsLine({ strong: 0, spotted: 0, shaky: 2, start: 3 })).toBe("You're shaky on 2 patterns, and you'll start on 3");
  });
});

describe("startCopy", () => {
  it("leads with the interview when there is one, and with the module otherwise", () => {
    const a = startCopy({ company: "Google", days: 21, module: "Sliding window" });
    expect(a.heading).toBe("Your Google interview is in 21 days");
    expect(a.body).toContain("Google's problems lean on");
    expect(a.body).toContain("Sliding window is the first pattern you were unsure of");
    expect(startCopy({ company: "Google", days: 1, module: null }).heading).toBe("Your Google interview is in 1 day");
    expect(startCopy({ company: null, days: 21, module: "Sliding window" }).heading).toBe("Sliding window comes first");
    expect(startCopy({ company: null, days: null, module: null }).body).toContain("asked most often");
  });
});

describe("summaryLine", () => {
  it("does not count a skipped coding problem as coded", () => {
    const coded: Finding = { source: "coded", grade: "clean", mins: 3 };
    const skipped: Finding = { source: "coded", grade: "skipped", mins: null };
    expect(summaryLine([coded, coded, skipped])).toBe("You coded all 2 problems cleanly");
    const failed: Finding = { source: "coded", grade: "failed", mins: 9 };
    expect(summaryLine([coded, failed, skipped])).toBe("You coded 2 problems, and 1 went cleanly");
    expect(summaryLine([failed, skipped])).toBe("You coded 1 problem, but it didn't pass cleanly");
    expect(summaryLine([failed, failed, skipped])).toBe("You coded 2 problems, but neither passed cleanly");
  });
  it("names the pattern as a noun, with an before a vowel", () => {
    expect(findingText({ source: "answered", grade: "failed" }, "Intervals: sort and sweep")).toBe("You picked a different pattern, but this one needs sorting the intervals by start and sweeping through them");
    expect(findingText({ source: "answered", grade: "failed" }, "Union find")).toBe("You picked a different pattern than a union find problem needs");
    expect(findingText({ source: "coded", grade: "skipped", mins: null }, "Graph BFS or DFS")).toBe(`You chose "I don't know this yet" on the graph problem`);
  });
  it("says more topics only after a coded problem", () => {
    const asked: Finding = { source: "answered", grade: "clean" };
    const coded: Finding = { source: "coded", grade: "clean", mins: 3 };
    expect(summaryLine([asked, asked])).toBe("Your pattern answers cover 2 topics");
    expect(summaryLine([coded, asked])).toBe("You coded your problem cleanly. The pattern questions covered 1 more topic");
  });
});


describe("topicOf", () => {
  it("reads an id or a stored placement key back as the topic, acronyms and all", () => {
    expect(topicOf("trees")?.label).toBe("Tree DFS or BFS");
    expect(topicOf("tree dfs or bfs")?.label).toBe("Tree DFS or BFS");
    expect(topicOf("intervals sort and sweep")?.label).toBe("Intervals: sort and sweep");
    expect(topicOf("nope")).toBeUndefined();
  });
});

describe("stepBack", () => {
  const s: DiagnosticState = { seed: 1, started: 0, answers: [{ topic: "hashing", problem: "a", choice: "Heap", ms: 4000 }, { topic: "stack", problem: "b", choice: null, ms: 9000 }], coding: [] };
  it("takes the last answer off and hands it back, keeping the earlier ones", () => {
    const step = stepBack(s);
    expect(step?.previous).toEqual(s.answers[1]);
    expect(step?.state.answers).toEqual([s.answers[0]]);
    expect(s.answers).toHaveLength(2);
  });
  it("has nothing to go back to before the first answer or once the coding starts", () => {
    expect(stepBack({ ...s, answers: [] })).toBeNull();
    expect(stepBack({ ...s, coding: [{ topic: "stack", problem: "c", difficulty: "easy" }] })).toBeNull();
  });
});

describe("codingLead", () => {
  const item = { topic: "stack", problem: "c", difficulty: "medium" as const };
  it("names the company set only above the problem that came from it", () => {
    expect(codingLead({ ...item, company: true }, "failed", "Google")).toBe("This one comes from your Google set, in a pattern you weren't sure about");
    expect(codingLead(item, "failed", "Google")).toBe("It comes from a pattern you weren't sure about");
    expect(codingLead(item, "clean", "Google")).toBe("You spotted this pattern right away, so this one checks that you can code it too");
  });
});

describe("targetLine", () => {
  it("confirms the company and the date in a sentence", () => {
    expect(targetLine("Google", 21)).toBe("Your Google interview is 21 days away. Your warm-up questions lean on Google's set, and one of your problems will likely come from it");
    expect(targetLine("Google", 1)).toMatch(/^Your Google interview is tomorrow\. /);
    expect(targetLine("Google", 0)).toMatch(/^Your Google interview is today\. /);
    expect(targetLine("Google", null)).toBe("Your warm-up questions lean on Google's set, and one of your problems will likely come from it");
    expect(targetLine(null, 9)).toBe("Your interview is 9 days away. Your plan will pace itself to that date");
    expect(targetLine(null, null)).toBe("");
    expect(targetLine(null, -2)).toBe("");
  });
});

describe("confirm copy", () => {
  it("asks before a failing submit in the diagnostic the way practice does", () => {
    const d = failingSubmitCopy(true, { passed: 2, total: 5 });
    expect(d.title).toBe("Submit with 3 failing tests?");
    expect(d.body).toContain("in your results as missed");
    expect(failingSubmitCopy(false, { passed: 4, total: 5 }).title).toBe("Submit with 1 failing test?");
    expect(failingSubmitCopy(false, { passed: 0, total: 5, timedOut: true }).title).toBe("Submit with a run that never finished?");
    expect(failingSubmitCopy(false, { passed: 4, total: 5 }).body).toContain("level 1");
  });
  it("asks before I don't know this yet, since it can't be taken back", () => {
    expect(DONT_KNOW_COPY.cancel).toBe("Keep working");
    expect(DONT_KNOW_COPY.body).not.toMatch(/\.$/);
  });
});
