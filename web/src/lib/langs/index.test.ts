import { describe, expect, it } from "vitest";
import { isLang } from ".";

describe("isLang", () => {
  it("accepts the languages myleet grades", () => {
    expect(["python", "javascript", "typescript"].every(isLang)).toBe(true);
  });

  it("rejects names that only live on Object.prototype", () => {
    expect(isLang("constructor")).toBe(false);
    expect(isLang("toString")).toBe(false);
    expect(isLang("cobol")).toBe(false);
    expect(isLang(undefined)).toBe(false);
  });
});
