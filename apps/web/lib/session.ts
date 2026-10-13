import type { MySession, Role, SessionClinic } from '@pvs/shared';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { CLINIC_COOKIE } from './env';
import { supabaseServer } from './supabase/server';

export interface ShellContext {
  session: MySession;
  clinic: SessionClinic;
  role: Role;
  canSwitch: boolean;
}

/** The signed-in person, or a redirect. Order (LAYOUT-009 G1): no session -> S1; temporary
 * password -> S1b; Owner with 2+ clinics and none chosen -> S2. */
export async function loadSession(): Promise<MySession> {
  const supabase = await supabaseServer();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) redirect('/app/sign-in?signed_out=1');
  const { data, error } = await supabase.rpc('my_session');
  if (error || !data) {
    // Deactivated, or the account is gone: end the session (G5.5).
    await supabase.auth.signOut();
    redirect('/app/sign-in?signed_out=1');
  }
  return data as MySession;
}

export async function requireShell(): Promise<ShellContext> {
  const session = await loadSession();
  if (session.must_change_password) redirect('/app/change-password');
  const store = await cookies();
  const chosen = store.get(CLINIC_COOKIE)?.value;
  let clinic = session.clinics.find((c) => c.id === chosen);
  if (!clinic) {
    if (session.clinics.length === 1) clinic = session.clinics[0];
    else if (session.clinics.length > 1) redirect('/app/choose-clinic');
    else redirect('/app/sign-in?signed_out=1');
  }
  return {
    session,
    clinic: clinic!,
    role: session.role,
    // PVS-027 (owner 16:20 CT): the Owner always gets the switcher, even with one clinic, because
    // Add clinic lives there.
    canSwitch: session.role === 'owner',
  };
}
