'use server';

import {
  addableRoles,
  checkNewPassword,
  fieldProblemFor,
  isHistoryRange,
  P,
  pvsCode,
  ROLES,
  validateAddAccount,
  type HistoryRange,
  type MySession,
  type Role,
} from '@pvs/shared';
import { revalidatePath } from 'next/cache';
import type { AuditLine } from '@/components/History';
import { requireShell } from '@/lib/session';
import { supabaseServer } from '@/lib/supabase/server';

export interface ActionState {
  errors?: Record<string, string>;
  banner?: string;
  done?: boolean;
  success?: string;
  stamp?: number;
  /** LAYOUT-017 §4.8: the IM changed under the dialog; its role choice is cleared and reloaded. */
  reload?: boolean;
}

const s = (f: FormData, k: string) => String(f.get(k) ?? '');
const asRole = (v: string): Role | null =>
  (ROLES as readonly string[]).includes(v) ? (v as Role) : null;

/** Every action runs as the signed-in person; the database decides (RLS + SECURITY DEFINER checks). */
async function ctx() {
  const c = await requireShell();
  return { clinicId: c.clinic.id, clinicName: c.clinic.name, session: c.session as MySession };
}

/** The clinic's ACTIVE IM (decision 45), read fresh. */
async function activeIm(clinicId: string): Promise<{ id: string; name: string } | null> {
  const supabase = await supabaseServer();
  const { data } = await supabase
    .from('clinic_accounts')
    .select('id, name')
    .eq('for_clinic_id', clinicId)
    .eq('role', 'inventory_manager')
    .eq('status', 'active')
    .maybeSingle();
  return data ?? null;
}

/** LAYOUT-017 §4.8: Add, Manage and Reactivate load the current active IM when they open. */
export async function currentActiveIm(): Promise<{ id: string; name: string } | null> {
  const { clinicId } = await ctx();
  return activeIm(clinicId);
}

/**
 * Database refusals → the dialog's banner or field error. The IM refusals are distinct (§4.9
 * item 2, §4.8) and reload the role group.
 */
async function refusal(
  error: { message: string },
  c: { clinicId: string; clinicName: string; accountName?: string },
  passwordField?: string,
): Promise<ActionState> {
  const f = fieldProblemFor(error.message);
  if (f)
    return {
      errors: { [f.field === 'password' && passwordField ? passwordField : f.field]: f.message },
    };
  const code = pvsCode(error.message);
  if (code === 'im_exists') {
    const im = await activeIm(c.clinicId);
    return { banner: P.imExistsRefusal(c.clinicName, im?.name ?? ''), reload: true };
  }
  if (code === 'im_changed') return { banner: P.imChangedRefusal(c.clinicName), reload: true };
  if (code === 'role_change_deactivated')
    return { banner: P.roleChangeDeactivatedRefusal, reload: true };
  if (code === 'vet_flag_change_deactivated')
    return { banner: P.vetFlagChangeDeactivatedRefusal, reload: true };
  if (code === 'stale_account')
    return { banner: P.roleChangedRefusal(c.accountName ?? ''), reload: true };
  return { banner: P.serverRefusal };
}

export async function addAccount(_p: ActionState, f: FormData): Promise<ActionState> {
  const { clinicId, clinicName, session } = await ctx();
  const input = {
    name: s(f, 'name'),
    email: s(f, 'email'),
    role: s(f, 'role'),
    is_vet: s(f, 'is_vet'),
    temporary_password: s(f, 'temporary_password'),
    allowedRoles: addableRoles(session.role),
  };
  const errors = validateAddAccount(input);
  if (Object.keys(errors).length) return { errors, stamp: Date.now() };
  const supabase = await supabaseServer();
  // §4.9 item 12: no outgoing-IM parameter; a second IM is refused with 'im_exists'.
  const { error } = await supabase.rpc('add_account', {
    p_clinic: clinicId,
    p_name: input.name,
    p_email: input.email,
    p_role: input.role,
    p_temporary_password: input.temporary_password,
    p_is_vet: input.role === 'inventory_manager' ? input.is_vet === 'yes' : null,
  });
  revalidatePath('/app/users');
  if (error) {
    const r = await refusal(error, { clinicId, clinicName }, 'temporary_password');
    return { ...r, stamp: Date.now() };
  }
  return { done: true, success: P.saved.accountAdded(input.name.trim()), stamp: Date.now() };
}

export async function updateAccount(_p: ActionState, f: FormData): Promise<ActionState> {
  const { clinicId, clinicName } = await ctx();
  const role = asRole(s(f, 'role'));
  const expected = asRole(s(f, 'expected_role'));
  const name = s(f, 'account_name');
  const isVet = s(f, 'is_vet');
  const count = s(f, 'count_permission');
  const supabase = await supabaseServer();
  const { error } = await supabase.rpc('update_account', {
    p_clinic: clinicId,
    p_account: s(f, 'account_id'),
    p_role: role,
    p_is_vet: isVet === '' ? null : isVet === 'on',
    p_count_permission: count === '' ? null : count === 'on',
    p_expected_role: expected,
  });
  revalidatePath('/app/users');
  if (error)
    return {
      ...(await refusal(error, { clinicId, clinicName, accountName: name })),
      stamp: Date.now(),
    };
  // §4.4: the swap's banner names both effects.
  const swapped =
    s(f, 'was_active_im') === 'yes' &&
    role &&
    role !== 'inventory_manager' &&
    expected === 'inventory_manager';
  return {
    done: true,
    success: swapped ? P.swapSuccess(name, role, clinicName) : P.saved.accountSaved(name),
    stamp: Date.now(),
  };
}

export async function setTemporaryPassword(_p: ActionState, f: FormData): Promise<ActionState> {
  const { clinicId, clinicName } = await ctx();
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
  if (error)
    return {
      ...(await refusal(error, { clinicId, clinicName }, 'temporary_password')),
      stamp: Date.now(),
    };
  return { done: true, success: P.saved.tempSet(s(f, 'account_name')), stamp: Date.now() };
}

export async function accountStatus(_p: ActionState, f: FormData): Promise<ActionState> {
  const { clinicId, clinicName } = await ctx();
  const op = s(f, 'op');
  const name = s(f, 'account_name');
  const supabase = await supabaseServer();
  let error: { message: string } | null = null;
  let role: Role | null = null;
  if (op === 'deactivate') {
    ({ error } = await supabase.rpc('deactivate_account', {
      p_clinic: clinicId,
      p_account: s(f, 'account_id'),
    }));
  } else if (op === 'reactivate') {
    // §4.7, §4.9 item 4: every reactivation carries the chosen role; none is a refusal.
    // BRIEF-023 R6: and a temporary password; both problems come back from one press.
    role = asRole(s(f, 'role'));
    const pw = s(f, 'temporary_password');
    const problem = checkNewPassword(pw);
    if (!role || problem) {
      const errors: Record<string, string> = {};
      if (!role) errors.role = P.chooseRoleFor(name);
      if (problem) errors.temporary_password = P[problem];
      return { errors, stamp: Date.now() };
    }
    ({ error } = await supabase.rpc('reactivate_account', {
      p_clinic: clinicId,
      p_account: s(f, 'account_id'),
      p_role: role,
      p_temporary_password: pw,
    }));
  } else if (op === 'delete') {
    ({ error } = await supabase.rpc('delete_account', {
      p_clinic: clinicId,
      p_account: s(f, 'account_id'),
    }));
  } else return { banner: P.serverRefusal };
  revalidatePath('/app/users');
  if (error) {
    const r = await refusal(
      error,
      { clinicId, clinicName, accountName: name },
      'temporary_password',
    );
    if (r.errors?.role) r.errors.role = P.chooseRoleFor(name);
    return { ...r, stamp: Date.now() };
  }
  const success =
    op === 'deactivate'
      ? s(f, 'was_active_im') === 'yes'
        ? P.deactivatedImSuccess(name, clinicName)
        : P.saved.deactivated(name)
      : op === 'reactivate'
        ? P.reactivatedAs(name, role!)
        : P.saved.deleted(name);
  return { done: true, success, stamp: Date.now() };
}

// ---------------------------------------------------------------- LAYOUT-016 Account history

export interface HistoryData {
  range: HistoryRange;
  from: string | null;
  to: string | null;
  today: string;
  first_day: string;
  total: number;
  lines: AuditLine[];
}

export type HistoryResult = { ok: true; data: HistoryData } | { ok: false; refused: boolean };

/**
 * One page of Account history for a range (public.account_history). The server works out the
 * clinic-local boundaries, checks the bounds again and counts every line in the range.
 */
export async function loadAccountHistory(
  range: string,
  from: string | null,
  to: string | null,
  limit: number,
  /** LAYOUT-027b: one person's lines only (Manage). Omitted on the Users page. */
  account?: string,
): Promise<HistoryResult> {
  const { clinicId } = await ctx();
  if (!isHistoryRange(range)) return { ok: false, refused: true };
  const supabase = await supabaseServer();
  const { data, error } = await supabase.rpc('account_history', {
    p_clinic: clinicId,
    p_range: range,
    p_from: range === 'custom' ? from : null,
    p_to: range === 'custom' ? to : null,
    p_limit: Math.max(1, Math.min(1000, Math.floor(limit) || 25)),
    ...(account ? { p_account: account } : {}),
  });
  if (error) return { ok: false, refused: !!pvsCode(error.message) };
  return { ok: true, data: data as HistoryData };
}
