/**
 * Password rule for every password-SETTING field (owner Q3, addendum F22, LAYOUT-009 G4.2b, F30).
 *
 * - 12 to 64 characters, counted as Unicode code points as typed, spaces included. No character
 *   classes, no strength rules.
 * - Longer is refused, never cut.
 * - Owner decision 2026-10-12 12:30 CT, no grandfathering (14:18 CT answer 1): printable ASCII
 *   only, U+0020 to U+007E. No emoji, no accented letters; every other symbol and the space are
 *   allowed. COPY-023b §2 order: empty → characters (`password_characters`, B1) → too short / too
 *   long. With ASCII only a 64-character password is at most 64 bytes, under bcrypt's 72, so the
 *   old F30 storage error is retired. The same rule runs in SQL (private.check_password).
 *
 * Fields that CHECK an existing password (sign-in Password, Current password) have no length check
 * (A20) but do refuse characters outside the rule, with `password_characters_check` (B2).
 */
export const PASSWORD_MIN_CHARS = 12;
export const PASSWORD_MAX_CHARS = 64;

export type PasswordProblem =
  'password_empty' | 'password_characters' | 'password_too_short' | 'password_too_long';

/** True when every character is printable ASCII (U+0020 to U+007E). */
export function isPrintableAscii(password: string): boolean {
  return /^[\x20-\x7E]*$/.test(password);
}

export function passwordCharCount(password: string): number {
  return Array.from(password).length;
}

export function passwordByteLength(password: string): number {
  return new TextEncoder().encode(password).length;
}

export function checkNewPassword(password: string | null | undefined): PasswordProblem | null {
  if (password == null || password.length === 0) return 'password_empty';
  if (!isPrintableAscii(password)) return 'password_characters';
  const chars = passwordCharCount(password);
  if (chars < PASSWORD_MIN_CHARS) return 'password_too_short';
  if (chars > PASSWORD_MAX_CHARS) return 'password_too_long';
  return null;
}

/** B2 on the sign-in Password and Current password fields (after their own empty check). */
export function checkExistingPassword(password: string): 'password_characters_check' | null {
  return isPrintableAscii(password) ? null : 'password_characters_check';
}

export type ConfirmProblem = 'confirm_empty' | 'confirm_mismatch';

export function checkConfirm(
  password: string,
  confirm: string | null | undefined,
): ConfirmProblem | null {
  if (confirm == null || confirm.length === 0) return 'confirm_empty';
  if (confirm !== password) return 'confirm_mismatch';
  return null;
}
