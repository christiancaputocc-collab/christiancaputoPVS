'use server';

import {
  addableRoles,
  checkNewPassword,
  fieldProblemFor,
  P,
  pvsCode,
  validateAddAccount,
  type MySession,
  type Role,
} from '@pvs/shared';
import { revalidatePath } from 'next/cache';
import { requireShell } from '@/lib/session';
import { supabaseServer } from '@/lib/supabase/server';

export interface ActionState {
  errors?: Record<string, string>;
  banner?: string;
  done?: boolean;
  success?: string;
  stamp?: number;
}

const s = (f: FormData, k: string) => String(f.get(k) ?? '');
const orNull = (v: string) => (v === '' ? null : v);

function refusal(error: { message: string }, passwordField?: string): ActionState {
  const f = fieldProblemFor(error.message);
  if (f)
    return {
      errors: { [f.field === 'password' && passwordField ? passwordField : f.field]: f.message },
    };
  return { banner: P.serverRefusal };
}

/** Every action runs as the signed-in person; the database decides (RLS + SECURITY DEFINER checks). */
async function ctx() {
  const c = await requireShell();
  return { clinicId: c.clinic.id, clinicName: c.clinic.name, session: c.session as MySession };
}

export async function addAccount(_p: ActionState, f: FormData): Promise<ActionState> {
  const { clinicId, session } = await ctx();
  const input = {
    name: s(f, 'name'),
    email: s(f, 'email'),
    role: s(f, 'role'),
    is_vet: s(f, 'is_vet'),
    outgoing_role: s(f, 'outgoing_role'),
    temporary_password: s(f, 'temporary_password'),
    clinicHasIm: s(f, 'clinic_has_im') === 'yes',
    allowedRoles: addableRoles(session.role),
  };
  const errors = validateAddAccount(input);
  if (Object.keys(errors).length) return { errors, stamp: Date.now() };
  const supabase = await supabaseServer();
  const { error } = await supabase.rpc('add_account', {
    p_clinic: clinicId,
    p_name: input.name,
    p_email: input.email,
    p_role: input.role,
    p_temporary_password: input.temporary_password,
    p_is_vet: input.role === 'inventory_manager' ? input.is_vet === 'yes' : null,
    p_outgoing_im_role: input.role === 'inventory_manager' ? orNull(input.outgoing_role) : null,
  });
  if (error) {
    revalidatePath('/app/users');
    const r = refusal(error, 'temporary_password');
    return { ...r, stamp: Date.now() };
  }
  revalidatePath('/app/users');
  return { done: true, success: P.saved.accountAdded(input.name.trim()), stamp: Date.now() };
}

export async function updateAccount(_p: ActionState, f: FormData): Promise<ActionState> {
  const { clinicId } = await ctx();
  const role = orNull(s(f, 'role')) as Role | null;
  const outgoing = orNull(s(f, 'outgoing_role'));
  if (s(f, 'needs_outgoing') === 'yes' && !outgoing)
    return { errors: { outgoing_role: P.chooseNewRole }, stamp: Date.now() };
  const isVet = s(f, 'is_vet');
  const count = s(f, 'count_permission');
  const supabase = await supabaseServer();
  const { error } = await supabase.rpc('update_account', {
    p_clinic: clinicId,
    p_account: s(f, 'account_id'),
    p_role: role,
    p_is_vet: isVet === '' ? null : isVet === 'on',
    p_count_permission: count === '' ? null : count === 'on',
    p_outgoing_im_role: outgoing,
  });
  revalidatePath('/app/users');
  if (error) return { ...refusal(error), stamp: Date.now() };
  return { done: true, success: P.saved.accountSaved(s(f, 'account_name')), stamp: Date.now() };
}

export async function setTemporaryPassword(_p: ActionState, f: FormData): Promise<ActionState> {
  const { clinicId } = await ctx();
  const pw = s(f, 'temporary_password');
  const problem = checkNewPassword(pw);
  if (problem) return { errors: { temporary_password: P[problem] }, stamp: Date.now() };
  const supabase = await supabaseServer();
  const { error } = await supabase.rpc('set_temporary_password', {
    p_clinic: clinicId,
    p_account: s(f, 'account_id'),
    p_temporary_password: pw,
  });
  revalidatePath('/app/users');
  if (error) return { ...refusal(error, 'temporary_password'), stamp: Date.now() };
  return { done: true, success: P.saved.tempSet(s(f, 'account_name')), stamp: Date.now() };
}

export async function accountStatus(_p: ActionState, f: FormData): Promise<ActionState> {
  const { clinicId } = await ctx();
  const op = s(f, 'op');
  const fn =
    op === 'deactivate'
      ? 'deactivate_account'
      : op === 'reactivate'
        ? 'reactivate_account'
        : op === 'delete'
          ? 'delete_account'
          : null;
  if (!fn) return { banner: P.serverRefusal };
  const supabase = await supabaseServer();
  const { error } = await supabase.rpc(fn, { p_clinic: clinicId, p_account: s(f, 'account_id') });
  revalidatePath('/app/users');
  if (error)
    return {
      banner: pvsCode(error.message) ? P.serverRefusal : P.serverRefusal,
      stamp: Date.now(),
    };
  const name = s(f, 'account_name');
  const success =
    op === 'deactivate'
      ? P.saved.deactivated(name)
      : op === 'reactivate'
        ? P.saved.reactivated(name)
        : P.saved.deleted(name);
  return { done: true, success, stamp: Date.now() };
}
