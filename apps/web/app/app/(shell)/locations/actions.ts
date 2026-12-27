'use server';

import {
  fieldProblemFor,
  isAdminRole,
  notFoundMessage,
  P,
  pvsCode,
  type LocationDeleteCheck,
} from '@pvs/shared';
import { revalidatePath } from 'next/cache';
import { requireShell } from '@/lib/session';
import { supabaseServer } from '@/lib/supabase/server';
import type { ActionState } from '../users/actions';

/** What the Locations dialogs get back; `refused` swaps a Delete dialog to its "can't yet" shape. */
export interface LocationActionState extends ActionState {
  refused?: 'stock' | 'last';
}

const s = (f: FormData, k: string) => String(f.get(k) ?? '');

const failed = (banner: string = P.serverRefusal): LocationActionState => ({
  banner,
  stamp: Date.now(),
});

/** Admin only, checked again here (the database checks it too). */
async function admin() {
  const c = await requireShell();
  return isAdminRole(c.role) ? c.clinic : null;
}

async function refusal(error: {
  message: string;
  details?: string | null;
}): Promise<LocationActionState> {
  const code = pvsCode(error.message);
  if (code === 'location_taken')
    return {
      errors: { name: P.locationTaken(error.details?.trim() || '') },
      stamp: Date.now(),
    };
  const f = fieldProblemFor(error.message);
  if (f) return { errors: { [f.field]: f.message }, stamp: Date.now() };
  return failed(notFoundMessage(error.message, 'location') ?? P.serverRefusal);
}

/** COPY-028a L7 to L9: a blank name is refused here, a repeated name by the database. */
export async function addLocation(
  _p: LocationActionState,
  f: FormData,
): Promise<LocationActionState> {
  const clinic = await admin();
  if (!clinic) return failed();
  const name = s(f, 'name').trim();
  if (!name) return { errors: { name: P.enterLocationName }, stamp: Date.now() };
  const supabase = await supabaseServer();
  const { error } = await supabase.rpc('add_location', { p_clinic: clinic.id, p_name: name });
  revalidatePath('/app/locations');
  if (error) return refusal(error);
  return { done: true, success: P.saved.locationAdded(name), stamp: Date.now() };
}

export async function renameLocation(
  _p: LocationActionState,
  f: FormData,
): Promise<LocationActionState> {
  const clinic = await admin();
  if (!clinic) return failed();
  const name = s(f, 'name').trim();
  const oldName = s(f, 'old_name');
  if (!name) return { errors: { name: P.enterLocationName }, stamp: Date.now() };
  const supabase = await supabaseServer();
  const { data, error } = await supabase.rpc('rename_location', {
    p_clinic: clinic.id,
    p_location: s(f, 'location_id'),
    p_name: name,
  });
  // QA-028a D2: the same name closes like Cancel, with no banner (the database wrote nothing).
  if (!error && data === 'unchanged') return { done: true, stamp: Date.now() };
  revalidatePath('/app/locations');
  revalidatePath('/app/inventory', 'layout');
  if (error) return refusal(error);
  return { done: true, success: P.saved.locationRenamed(oldName, name), stamp: Date.now() };
}

/**
 * Opening Delete: the server says what the dialog is for (stock on hand, last location, items to
 * move, or a plain confirm). Never guessed in the browser.
 */
export async function checkLocationDelete(
  locationId: string,
): Promise<{ check: LocationDeleteCheck } | { error: true }> {
  const clinic = await admin();
  if (!clinic) return { error: true };
  const supabase = await supabaseServer();
  const { data, error } = await supabase.rpc('location_delete_check', {
    p_clinic: clinic.id,
    p_location: locationId,
  });
  if (error || !data) return { error: true };
  return { check: data as LocationDeleteCheck };
}

export async function deleteLocation(
  _p: LocationActionState,
  f: FormData,
): Promise<LocationActionState> {
  const clinic = await admin();
  if (!clinic) return failed();
  const name = s(f, 'name');
  const newDefault = s(f, 'new_default');
  const needsNew = s(f, 'needs_new_default') === '1';
  if (needsNew && !newDefault)
    return { errors: { new_default: P.chooseNewDefault }, stamp: Date.now() };
  const supabase = await supabaseServer();
  const { data, error } = await supabase.rpc('delete_location', {
    p_clinic: clinic.id,
    p_location: s(f, 'location_id'),
    p_new_default: needsNew ? newDefault : null,
  });
  revalidatePath('/app/locations');
  revalidatePath('/app/inventory', 'layout');
  revalidatePath('/app/settings');
  if (error) {
    const code = pvsCode(error.message);
    // Something changed under the dialog: show the "can't yet" shape instead.
    if (code === 'location_has_stock') return { refused: 'stock', stamp: Date.now() };
    if (code === 'no_other_location') return { refused: 'last', stamp: Date.now() };
    return refusal(error);
  }
  const r = (data ?? {}) as { moved?: number; new_default?: string | null };
  const moved = Number(r.moved ?? 0);
  return {
    done: true,
    success:
      moved > 0 && r.new_default
        ? P.saved.locationDeletedMoved(name, moved, r.new_default)
        : P.saved.locationDeleted(name),
    stamp: Date.now(),
  };
}
