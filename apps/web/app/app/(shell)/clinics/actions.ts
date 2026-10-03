'use server';

import { fieldProblemFor, P, validateClinicFields, type Role } from '@pvs/shared';
import { revalidatePath } from 'next/cache';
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
  await requireShell();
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
  revalidatePath('/app', 'layout');
  if (error) return refusal(error);
  return { done: true, success: P.saved.clinicAdded(r.value.name), stamp: Date.now() };
}

/** Save on change (A12). Returns ok so the client can put the toggle back on a refusal. */
export async function setNotification(
  clinicId: string,
  setting: 'notify_low_stock' | 'notify_expiring',
  on: boolean,
): Promise<{ ok: boolean }> {
  await requireShell();
  const supabase = await supabaseServer();
  const { error } = await supabase.rpc('set_clinic_notification', {
    p_clinic: clinicId,
    p_setting: setting,
    p_on: on,
  });
  revalidatePath('/app/clinics');
  return { ok: !error };
}

export async function manageIm(_p: ActionState, f: FormData): Promise<ActionState> {
  await requireShell();
  const clinicId = s(f, 'clinic_id');
  const mode = s(f, 'mode'); // assign | replace | remove
  const newIm = s(f, 'new_im');
  const outgoing = s(f, 'outgoing_role');
  const errors: Record<string, string> = {};
  if (mode !== 'remove' && !newIm) errors.new_im = P.chooseAccount;
  if (mode !== 'assign' && !outgoing) errors.outgoing_role = P.chooseNewRole;
  if (Object.keys(errors).length) return { errors, stamp: Date.now() };
  const supabase = await supabaseServer();
  const { error } = await supabase.rpc('manage_inventory_manager', {
    p_clinic: clinicId,
    p_new_im: mode === 'remove' ? null : newIm,
    p_outgoing_im_role: mode === 'assign' ? null : (outgoing as Role),
  });
  revalidatePath('/app', 'layout');
  if (error) return refusal(error);
  return { done: true, success: P.saved.imSaved(s(f, 'clinic_name')), stamp: Date.now() };
}
