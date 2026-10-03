'use server';

import { checkConfirm, checkNewPassword, fieldProblemFor, P, type MySession } from '@pvs/shared';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { CLINIC_COOKIE, SITE_URL } from '@/lib/env';
import { supabaseServer } from '@/lib/supabase/server';

export interface FormState {
  errors?: Record<string, string>;
  banner?: string;
  values?: Record<string, string>;
  done?: boolean;
}

const str = (f: FormData, k: string) => String(f.get(k) ?? '');

/** S1 Sign in. One generic refusal for every reason (brief 2b, A30). No length rule (A20). */
export async function signIn(_prev: FormState, form: FormData): Promise<FormState> {
  const email = str(form, 'email').trim();
  const password = str(form, 'password');
  const errors: Record<string, string> = {};
  if (!email) errors.email = P.enterEmail;
  if (!password) errors.password = P.enterSignInPassword;
  if (Object.keys(errors).length) return { errors, values: { email } };

  const supabase = await supabaseServer();
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) return { banner: P.signInRefused, values: { email } };
  const { data } = await supabase.rpc('my_session');
  const session = data as MySession | null;
  if (!session) {
    await supabase.auth.signOut();
    return { banner: P.signInRefused, values: { email } };
  }
  // F16: no remembered clinic; an Owner with 2+ clinics chooses after every sign-in.
  (await cookies()).delete(CLINIC_COOKIE);
  if (session.must_change_password) redirect('/app/change-password');
  if (session.role === 'owner' && session.clinics.length > 1) redirect('/app/choose-clinic');
  redirect('/app/inventory');
}

export async function signOut() {
  const supabase = await supabaseServer();
  await supabase.auth.signOut();
  (await cookies()).delete(CLINIC_COOKIE);
  redirect('/app/sign-in');
}

/** Reset request: the same "link sent" whether or not the email has an account (A7). */
export async function requestReset(_prev: FormState, form: FormData): Promise<FormState> {
  const email = str(form, 'email').trim();
  if (!email) return { errors: { email: P.enterEmail } };
  const supabase = await supabaseServer();
  await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: `${SITE_URL}/app/reset-password`,
  });
  return { done: true };
}

/** Reset web page (F15). The link's token is only used once the new password passes the rule, so
 * a refused attempt doesn't spend the link; a used or expired link is refused (check 56). */
export async function saveResetPassword(_prev: FormState, form: FormData): Promise<FormState> {
  const tokenHash = str(form, 'token_hash');
  const password = str(form, 'password');
  const confirm = str(form, 'confirm');
  const errors: Record<string, string> = {};
  const p = checkNewPassword(password);
  if (p) errors.password = P[p];
  const c = checkConfirm(password, confirm);
  if (c) errors.confirm = P[c];
  if (Object.keys(errors).length) return { errors };
  if (!tokenHash) return { banner: 'expired' };

  const supabase = await supabaseServer();
  const { error: verifyError } = await supabase.auth.verifyOtp({
    token_hash: tokenHash,
    type: 'recovery',
  });
  if (verifyError) return { banner: 'expired' };
  const { error } = await supabase.auth.updateUser({ password });
  await supabase.auth.signOut();
  (await cookies()).delete(CLINIC_COOKIE);
  if (error) {
    const f = fieldProblemFor(error.message);
    return f ? { errors: { password: f.message } } : { banner: P.serverRefusal };
  }
  // The auth.users trigger clears a pending forced change (F21, check 52).
  return { done: true };
}

/** S1b: the server refuses a match with the temporary password (check 50). */
export async function changeTemporaryPassword(
  _prev: FormState,
  form: FormData,
): Promise<FormState> {
  const password = str(form, 'password');
  const confirm = str(form, 'confirm');
  const errors: Record<string, string> = {};
  const p = checkNewPassword(password);
  if (p) errors.password = P[p];
  const c = checkConfirm(password, confirm);
  if (c) errors.confirm = P[c];
  if (Object.keys(errors).length) return { errors };
  const supabase = await supabaseServer();
  const { error } = await supabase.rpc('change_temporary_password', { p_new_password: password });
  if (error) {
    const f = fieldProblemFor(error.message);
    return f ? { errors: { password: f.message } } : { banner: P.serverRefusal };
  }
  redirect('/app/inventory?saved=password');
}

/** S2: choose (after sign-in) or switch (mid-session). The server only accepts the Owner's clinics. */
export async function chooseClinic(form: FormData) {
  const clinicId = str(form, 'clinic_id');
  const back = str(form, 'back');
  const supabase = await supabaseServer();
  const { data } = await supabase.rpc('my_session');
  const session = data as MySession | null;
  if (!session || !session.clinics.some((c) => c.id === clinicId))
    redirect('/app/sign-in?signed_out=1');
  (await cookies()).set(CLINIC_COOKIE, clinicId, { httpOnly: true, sameSite: 'lax', path: '/' });
  // A14: same screen type for the new clinic, except Item detail goes to Inventory.
  const allowed = ['/app/inventory', '/app/users', '/app/settings', '/app/clinics'];
  const target = allowed.includes(back) ? back : '/app/inventory';
  redirect(back ? `${target}?switched=${clinicId}` : '/app/inventory');
}
