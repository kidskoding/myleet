import { describe, expect, it } from "vitest";
import { PASSWORD_MAX, passwordProblem, RECENT_SIGN_IN_MS, recentSignIn } from "./password";

describe("password rules", () => {
  it("needs 10 to 128 characters and nothing else", () => {
    expect(passwordProblem("")).toBe("Enter a password");
    expect(passwordProblem("123456789")).toMatch(/at least 10 characters. This one has 9/);
    expect(passwordProblem("1234567890")).toBeNull();
    expect(passwordProblem("aaaaaaaaaa")).toBeNull();
    expect(passwordProblem("x".repeat(PASSWORD_MAX))).toBeNull();
    expect(passwordProblem("x".repeat(PASSWORD_MAX + 1))).toMatch(/at most 128/);
  });

  it("counts characters, not UTF-16 units, like the Worker", () => {
    expect(passwordProblem("🔑".repeat(10))).toBeNull();
    expect(passwordProblem("🔑".repeat(5))).toMatch(/has 5/);
  });

  it("treats a sign-in under 10 minutes old as recent", () => {
    const t = 1_800_000_000_000;
    expect(recentSignIn(t, t + RECENT_SIGN_IN_MS - 1)).toBe(true);
    expect(recentSignIn(t, t + RECENT_SIGN_IN_MS)).toBe(false);
  });
});
