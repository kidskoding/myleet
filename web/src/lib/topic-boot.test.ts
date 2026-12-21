import { describe, expect, it } from "vitest";
import { topicHidden } from "./practice-context";
import { hideTopicAtBoot, TOPIC_HIDDEN } from "./topic-boot";

const crumb = () => ({ textContent: "Arrays and hashing · Hash maps" as string | null, dataset: {} as Record<string, string | undefined> });

describe("hideTopicAtBoot", () => {
  it("hides the crumb before first paint for a check and an unfiltered company set, keeping the topic for the reveal", () => {
    for (const search of ["?check=1", "?session=2026-12-21&check=1", "?company=google"]) {
      const c = crumb();
      hideTopicAtBoot(c, search);
      expect(c.textContent).toBe(TOPIC_HIDDEN);
      expect(c.dataset["topic"]).toBe("Arrays and hashing · Hash maps");
    }
  });
  it("leaves it alone for ordinary practice, a filtered set and other modes", () => {
    for (const search of ["", "?company=google&topic=1", "?mode=interview&check=1", "?mode=drill&company=google"]) {
      const c = crumb();
      hideTopicAtBoot(c, search);
      expect(c.textContent).toBe("Arrays and hashing · Hash maps");
      expect(c.dataset["topic"]).toBeUndefined();
    }
  });
  it("agrees with topicHidden in practice mode", () => {
    for (const search of ["", "?check=1", "?company=google", "?company=google&topic=1"]) {
      const c = crumb();
      hideTopicAtBoot(c, search);
      const q = new URLSearchParams(search);
      expect(c.dataset["topic"] !== undefined).toBe(topicHidden(q, q.has("company")));
    }
  });
  it("runs standalone, as the inline script does", () => {
    const c = crumb();
    new Function("c", `(${hideTopicAtBoot.toString()})(c, "?check=1")`)(c);
    expect(c.textContent).toBe(TOPIC_HIDDEN);
  });
});
