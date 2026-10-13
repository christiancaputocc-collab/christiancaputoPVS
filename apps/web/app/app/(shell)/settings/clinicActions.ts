'use server';

import {
  fieldProblemFor,
  NON_IM_ROLES,
  P,
  pvsCode,
  validateClinicFields,
  type Role,
} from '@pvs/shared';
import { revalidatePath } from 'next/cache';
import { cookies } from 'next/headers';
import { CLINIC_COOKIE } from '@/lib/env';
import { requireShell } from '@/lib/session';
import { supabaseServer } from '@/lib/supabase/server';
import type { ActionState } from '../users/actions';

const s = (f: FormData, k: string) => String(f.get(k) ?? '');

function refusal(error: { message: string }): ActionState {
  const f = fieldProblemFor(error.message);
  return f
    ? { errors: { [f.field]: f.message }, stamp: Date.now() }
    : { banner: P.serverRefusal, stamp: Date.now() };
}

export async function addClinic(_p: ActionState, f: FormData): Promise<ActionState> {
  const { clinic } = await requireShell();
  const r = validateClinicFields({
    name: s(f, 'name'),
    address: s(f, 'address'),
    dea_number: s(f, 'dea_number'),
    warning_window_days: s(f, 'warning_window_days'),
    time_zone: s(f, 'time_zone'),
  });
  if (!r.ok) return { errors: r.errors, stamp: Date.now() };
  const supabase = await supabaseServer();
  const { error } = await supabase.rpc('add_clinic', {
    p_name: r.value.name,
    p_address: r.value.address,
    p_dea_number: r.value.dea_number,
    p_warning_window_days: r.value.warning_window_days,
    p_time_zone: r.value.time_zone,
  });
  if (!error) {
    // PVS-027: a one-clinic Owner has no chosen clinic yet (it's picked for them). Pin the current
    // one, so the second clinic doesn't send them to Choose a clinic and lose the success message.
    (await cookies()).set(CLINIC_COOKIE, clinic.id, { httpOnly: true, sameSite: 'lax', path: '/' });
  }
  revalidatePath('/app', 'layout');
  if (error) return refusal(error);
  return { done: true, success: P.saved.clinicAdded(r.value.name), stamp: Date.now() };
}

/**
 * PVS-027 Notifications (LAYOUT-027 §2 A): the Owner edits both and saves them with one Save. One
 * call, so both save or neither does; each change writes its own Settings history line.
 */
export async function saveNotifications(_p: ActionState, f: FormData): Promise<ActionState> {
  await requireShell();
  const supabase = await supabaseServer();
  const { error } = await supabase.rpc('set_clinic_notifications', {
    p_clinic: s(f, 'clinic_id'),
    p_low_stock: s(f, 'notify_low_stock') === 'on',
    p_expiring: s(f, 'notify_expiring') === 'on',
  });
  revalidatePath('/app/settings');
  if (error) return refusal(error);
  return { done: true, success: P.saved.notifications, stamp: Date.now() };
}

/**
 * S7 Manage IM (LAYOUT-017 §4.15): Assign (only when the clinic has no active IM) or Remove (a role
 * change of the current IM, after §4.4's confirmation). No one-step Replace (§4.9 item 12).
 */
export async function manageIm(_p: ActionState, f: FormData): Promise<ActionState> {
  await requireShell();
  const clinicId = s(f, 'clinic_id');
  const clinicName = s(f, 'clinic_name');
  const mode = s(f, 'mode'); // assign | remove
  const newIm = s(f, 'new_im');
  const outgoing = s(f, 'outgoing_role') as Role;
  const imName = s(f, 'im_name');
  if (mode === 'assign' && !newIm)
    return { errors: { new_im: P.chooseAccount }, stamp: Date.now() };
  if (mode === 'remove' && !NON_IM_ROLES.includes(outgoing))
    return { errors: { outgoing_role: P.chooseNewRoleFor(imName) }, stamp: Date.now() };
  if (mode !== 'assign' && mode !== 'remove') return { banner: P.serverRefusal, stamp: Date.now() };
  const supabase = await supabaseServer();
  const { error } = await supabase.rpc('manage_inventory_manager', {
    p_clinic: clinicId,
    p_new_im: mode === 'assign' ? newIm : null,
    p_outgoing_im_role: mode === 'remove' ? outgoing : null,
    p_expected_im: mode === 'remove' ? orNull(s(f, 'expected_im')) : null,
  });
  revalidatePath('/app', 'layout');
  if (error) {
    const code = pvsCode(error.message);
    if (code === 'im_exists') {
      const { data } = await supabase
        .from('clinic_accounts')
        .select('name')
        .eq('for_clinic_id', clinicId)
        .eq('role', 'inventory_manager')
        .eq('status', 'active')
        .maybeSingle();
      return {
        banner: P.imExistsRefusal(clinicName, data?.name ?? ''),
        reload: true,
        stamp: Date.now(),
      };
    }
    if (code === 'im_changed')
      return { banner: P.imChangedRefusal(clinicName), reload: true, stamp: Date.now() };
    return refusal(error);
  }
  return {
    done: true,
    success:
      mode === 'remove' ? P.swapSuccess(imName, outgoing, clinicName) : P.saved.imSaved(clinicName),
    stamp: Date.now(),
  };
}

const orNull = (v: string) => (v === '' ? null : v);
