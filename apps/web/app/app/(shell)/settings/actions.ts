'use server';

import {
  fieldProblemFor,
  P,
  validateClinicFields,
  validateDrug,
  validateReason,
} from '@pvs/shared';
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

export async function saveClinicDetails(_p: ActionState, f: FormData): Promise<ActionState> {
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
  const { error } = await supabase.rpc('save_clinic_settings', {
    p_clinic: clinic.id,
    p_name: r.value.name,
    p_address: r.value.address,
    p_dea_number: r.value.dea_number,
    p_warning_window_days: r.value.warning_window_days,
    p_time_zone: r.value.time_zone,
  });
  revalidatePath('/app', 'layout');
  if (error) return refusal(error);
  return { done: true, success: P.saved.clinicDetails, stamp: Date.now() };
}

export async function addDrug(_p: ActionState, f: FormData): Promise<ActionState> {
  const { clinic } = await requireShell();
  const input = {
    drug_name: s(f, 'drug_name'),
    schedule: s(f, 'schedule'),
    reason: s(f, 'reason'),
  };
  const errors = validateDrug(input);
  if (Object.keys(errors).length) return { errors, stamp: Date.now() };
  const supabase = await supabaseServer();
  const { error } = await supabase.rpc('add_controlled_drug', {
    p_clinic: clinic.id,
    p_drug_name: input.drug_name,
    p_schedule: input.schedule,
    p_reason: input.reason,
  });
  revalidatePath('/app/settings');
  if (error) return refusal(error);
  return { done: true, success: P.saved.drugAdded(input.drug_name.trim()), stamp: Date.now() };
}

export async function removeDrug(_p: ActionState, f: FormData): Promise<ActionState> {
  const { clinic } = await requireShell();
  const reason = s(f, 'reason');
  const errors = validateReason(reason);
  if (Object.keys(errors).length) return { errors, stamp: Date.now() };
  const supabase = await supabaseServer();
  const { error } = await supabase.rpc('remove_controlled_drug', {
    p_clinic: clinic.id,
    p_entry: s(f, 'entry_id'),
    p_reason: reason,
  });
  revalidatePath('/app/settings');
  if (error) return refusal(error);
  return { done: true, success: P.saved.drugRemoved(s(f, 'drug_name')), stamp: Date.now() };
}
