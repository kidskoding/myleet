import { describe, expect, it } from "vitest";
import { companyMarks, emphasize, linkCompanies, markCompanies } from "./emphasis";

describe("emphasize", () => {
  it("bolds the focus topic, the days and the company", () => {
    expect(emphasize("Today we're focusing on sliding window, your weakest spot. Your Meta interview is 12 days away", ["Meta"]).value).toBe(
      "Today we&#39;re focusing on <strong>sliding window</strong>, your weakest spot. Your <strong>Meta</strong> interview is <strong>12 days</strong> away",
    );
  });
  it("bolds the topic and leaves its gloss plain", () => {
    expect(emphasize("Today we're spending most of our time on sequence DP (dynamic programming over one or two sequences, like LCS)").value).toBe(
      "Today we&#39;re spending most of our time on <strong>sequence DP</strong> (dynamic programming over one or two sequences, like LCS)",
    );
  });
  it("bolds review counts", () => {
    expect(emphasize("You have 44 reviews waiting and 1 review today").value).toBe("You have <strong>44 reviews</strong> waiting and <strong>1 review</strong> today");
  });
  it("escapes markup in the text", () => {
    expect(emphasize("<b>x</b>").value).toBe("&lt;b&gt;x&lt;/b&gt;");
  });
});

describe("company marks", () => {
  it("puts the logo and the bold name in one unbroken span", () => {
    const out = emphasize("Your Meta interview is 12 days away", ["Meta"], { Meta: "meta" }).value;
    expect(out).toMatch(/Your <span class="co-inline"><img class="co-logo" src="\/company-marks\/meta\.svg\?v=\w+"[^>]*\/><strong>Meta<\/strong><\/span> interview is <strong>12 days<\/strong> away/);
  });
  it("leaves a company without a mark as a bold name", () => {
    expect(markCompanies("Working toward Ramp", { Ramp: "" }).value).toBe("Working toward <strong>Ramp</strong>");
    expect(emphasize("Working toward Ramp", ["Ramp"]).value).toBe("Working toward <strong>Ramp</strong>");
  });
  it("gives a logo only to companies with a real one", () => {
    expect(companyMarks([{ id: "001_meta", title: "Meta" }, { id: "002_nope", title: "Nope" }, { id: "003_x", title: "X" }], ["meta", "nope"])).toEqual({ Meta: "meta", Nope: "" });
  });
});

describe("linkCompanies", () => {
  const links = [
    { title: "xAI", slug: "xai", href: "/companies/xai" },
    { title: "SpaceX", slug: "spacex", href: "/companies/spacex" },
  ];
  it("links the first mention of each company with its logo", () => {
    const out = linkCompanies("X is part of xAI, which SpaceX bought in 2026, so xAI & SpaceX help", links).value;
    expect(out.match(/<a /g)).toHaveLength(2);
    expect(out).toContain('<a class="co-inline" href="/companies/xai"><img');
    expect(out).toContain("<strong>SpaceX</strong></a> bought");
    expect(out).toContain("so xAI &amp; SpaceX help");
    expect(out.startsWith("X is part of ")).toBe(true);
  });
  it("leaves a name inside a longer word alone", () => {
    expect(linkCompanies("SpaceXR is not SpaceX", [links[1]!]).value).toMatch(/^SpaceXR is not <a /);
  });
});

