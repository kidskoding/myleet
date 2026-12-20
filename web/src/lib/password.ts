// Password rules shared by sign-up and Settings; the Worker checks the same (worker/src/password.rs).
export const PASSWORD_MIN = 10;
export const PASSWORD_MAX = 128;
/** Within this long of signing in, Settings can set a password without the current one. */
export const RECENT_SIGN_IN_MS = 10 * 60 * 1000;

/** What's wrong with a new password, or null when it's fine. Counts characters, as the Worker does. */
export function passwordProblem(pw: string): string | null {
  const n = [...pw].length;
  if (n === 0) return "Enter a password";
  if (n < PASSWORD_MIN) return `Use at least ${PASSWORD_MIN} characters. This one has ${n}`;
  if (n > PASSWORD_MAX) return `Use at most ${PASSWORD_MAX} characters. This one has ${n}`;
  return null;
}

export const recentSignIn = (signedInAt: number, now: number): boolean => now - signedInAt < RECENT_SIGN_IN_MS;
