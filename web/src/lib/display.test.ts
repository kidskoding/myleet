import { describe, expect, it } from "vitest";
import { lowerLead, moduleSubtitle, sentenceCase } from "./display";

describe("sentenceCase", () => {
  it("lowers inner words and keeps acronyms and lone capitals", () => {
    expect(sentenceCase("Arrays And Hashing")).toBe("Arrays and hashing");
    expect(sentenceCase("2D Grid DP")).toBe("2D grid DP");
    expect(sentenceCase("Top-K")).toBe("Top-K");
    expect(sentenceCase("K-Way Merge")).toBe("K-way merge");
    expect(sentenceCase("Prefix & Suffix Sums")).toBe("Prefix & suffix sums");
    expect(sentenceCase("Window Max/Min")).toBe("Window max/min");
  });
  it("joins technique titles into a subtitle", () => {
    expect(moduleSubtitle({ techniques: [{ title: "Fixed Window" }, { title: "BFS Levels" }, { title: "Kadane" }] as never })).toBe("Fixed window, BFS levels, Kadane");
  });
});

describe("lowerLead", () => {
  it("lowers a plain leading word and keeps acronyms and names", () => {
    expect(lowerLead("Tree DFS")).toBe("tree DFS");
    expect(lowerLead("BST fundamentals")).toBe("BST fundamentals");
    expect(lowerLead("XOR patterns")).toBe("XOR patterns");
    expect(lowerLead("Kadane's algorithm")).toBe("Kadane's algorithm");
    expect(lowerLead("Fenwick tree")).toBe("Fenwick tree");
    expect(lowerLead("K-way merge")).toBe("K-way merge");
  });
});
