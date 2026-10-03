/**
 * Password rule for every password-SETTING field (owner Q3, addendum F22, LAYOUT-009 G4.2b, F30).
 *
 * - 12 to 64 characters, counted as Unicode code points as typed, spaces included. No character
 *   classes, no strength rules.
 * - Longer is refused, never cut.
 * - F30: Supabase Auth hashes with bcrypt, which only uses the first 72 bytes. Supabase Auth refuses
 *   passwords over 72 bytes when setting them (internal/api/password.go), and our SQL functions use
 *   pgcrypto crypt(), which would silently cut. So a password of 64 characters or fewer that is over
 *   72 UTF-8 bytes is refused with its own error. The same rule runs in SQL (private.check_password).
 *
 * The sign-in field is the exception: it doesn't set a password and has no length check (A20).
 */
export const PASSWORD_MIN_CHARS = 12;
export const PASSWORD_MAX_CHARS = 64;
export const PASSWORD_MAX_BYTES = 72;

export type PasswordProblem =
  'password_empty' | 'password_too_short' | 'password_too_long' | 'password_too_long_to_store';

export function passwordCharCount(password: string): number {
  return Array.from(password).length;
}

export function passwordByteLength(password: string): number {
  return new TextEncoder().encode(password).length;
}

export function checkNewPassword(password: string | null | undefined): PasswordProblem | null {
  if (password == null || password.length === 0) return 'password_empty';
  const chars = passwordCharCount(password);
  if (chars < PASSWORD_MIN_CHARS) return 'password_too_short';
  if (chars > PASSWORD_MAX_CHARS) return 'password_too_long';
  if (passwordByteLength(password) > PASSWORD_MAX_BYTES) return 'password_too_long_to_store';
  return null;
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
