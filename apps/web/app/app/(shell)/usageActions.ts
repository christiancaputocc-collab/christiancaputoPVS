'use server';

import { isAdminRole, isUsageRange, type UsageRange } from '@pvs/shared';
import { requireShell } from '@/lib/session';
import { supabaseServer } from '@/lib/supabase/server';
import { loadItemUsage, loadTopDispensed, loadUsagePreferences } from '@/lib/usageData';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function loadItemUsageAction(
  itemId: string,
  range: string,
  from?: string | null,
  to?: string | null,
) {
  const { clinic, role } = await requireShell();
  if (!isAdminRole(role) || !UUID.test(itemId) || !isUsageRange(range)) {
    return { ok: false as const, forbidden: !isAdminRole(role) };
  }
  const data = await loadItemUsage(clinic.id, itemId, range as UsageRange, from, to);
  if (!data) return { ok: false as const, forbidden: false };
  return { ok: true as const, data };
}

export async function saveUsagePreferencesAction(showDispensed: boolean, showWasted: boolean) {
  const { clinic, role } = await requireShell();
  if (!isAdminRole(role)) return { ok: false as const };
  const supabase = await supabaseServer();
  const { data, error } = await supabase.rpc('set_usage_graph_preferences', {
    p_clinic: clinic.id,
    p_show_dispensed: showDispensed,
    p_show_wasted: showWasted,
  });
  if (error || !data) return { ok: false as const };
  return { ok: true as const, data };
}

export async function loadUsagePreferencesAction() {
  const { role } = await requireShell();
  if (!isAdminRole(role)) return { ok: false as const };
  const prefs = await loadUsagePreferences();
  if (!prefs) return { ok: false as const };
  return { ok: true as const, prefs };
}

export async function loadTopDispensedAction() {
  const { clinic, role } = await requireShell();
  if (!isAdminRole(role)) return { ok: false as const, forbidden: true };
  const data = await loadTopDispensed(clinic.id);
  if (!data) return { ok: false as const, forbidden: false };
  return { ok: true as const, data };
}
