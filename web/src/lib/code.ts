/** Email codes are 6 digits; the Worker counts 5 tries and 10 minutes per code. */
export const CODE_DIGITS = 6;
export const CODE_TTL_MS = 10 * 60_000;
export const RESEND_COOLDOWN_S = 30;

/** What the field keeps as you type or paste: digits only, at most 6, so "123 456" fits. */
export const codeDigits = (raw: string): string => raw.replace(/\D/g, "").slice(0, CODE_DIGITS);

/** A complete code, or null while it is still short. */
export function parseCode(raw: string): string | null {
  const digits = raw.replace(/[\s-]/g, "");
  return /^\d{6}$/.test(digits) ? digits : null;
}

/** "Send a new code in 0:25" while the cooldown runs. */
export const cooldownLabel = (left: number): string =>
  left > 0 ? `Send a new code in 0:${String(left).padStart(2, "0")}` : "Send a new code";
