import { describe, expect, it } from "vitest";
import { codeDigits, cooldownLabel, parseCode } from "./code";

describe("email code input", () => {
  it("keeps only digits, up to six", () => {
    expect(codeDigits("123 456")).toBe("123456");
    expect(codeDigits(" 12-34 56 ")).toBe("123456");
    expect(codeDigits("1234567")).toBe("123456");
    expect(codeDigits("12a")).toBe("12");
    expect(codeDigits("")).toBe("");
  });

  it("accepts a whole code with pasted spacing and nothing else", () => {
    expect(parseCode("042917")).toBe("042917");
    expect(parseCode("042 917")).toBe("042917");
    expect(parseCode("042-917")).toBe("042917");
    expect(parseCode("04291")).toBeNull();
    expect(parseCode("0429178")).toBeNull();
    expect(parseCode("04a917")).toBeNull();
  });

  it("counts the resend cooldown down", () => {
    expect(cooldownLabel(30)).toBe("Send a new code in 0:30");
    expect(cooldownLabel(5)).toBe("Send a new code in 0:05");
    expect(cooldownLabel(0)).toBe("Send a new code");
  });
});
