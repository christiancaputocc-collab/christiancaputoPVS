import {
  isAdminRole,
  type ItemUsage,
  type Role,
  type TopDispensed,
  type UsageEntry,
  type UsagePreferences,
  type UsageRange,
} from '@pvs/shared';
import { supabaseServer } from './supabase/server';

export async function loadUsagePreferences(): Promise<UsagePreferences | null> {
  const supabase = await supabaseServer();
  const { data, error } = await supabase
    .from('usage_graph_preferences')
    .select('show_dispensed, show_wasted')
    .maybeSingle();
  if (error) return null;
  if (!data) return { show_dispensed: true, show_wasted: true };
  return {
    show_dispensed: Boolean(data.show_dispensed),
    show_wasted: Boolean(data.show_wasted),
  };
}

export async function loadItemUsage(
  clinicId: string,
  itemId: string,
  range: UsageRange = '30d',
  from?: string | null,
  to?: string | null,
): Promise<ItemUsage | null> {
  const supabase = await supabaseServer();
  const { data, error } = await supabase.rpc('item_usage', {
    p_clinic: clinicId,
    p_item: itemId,
    p_range: range,
    p_from: range === 'custom' ? from : null,
    p_to: range === 'custom' ? to : null,
  });
  if (error || !data) return null;
  return data as ItemUsage;
}

export async function loadItemUsageEntries(
  clinicId: string,
  itemId: string,
  range: UsageRange = '30d',
  from?: string | null,
  to?: string | null,
): Promise<{
  from: string;
  to: string;
  time_zone: string;
  unit: string;
  entries: UsageEntry[];
} | null> {
  const supabase = await supabaseServer();
  const { data, error } = await supabase.rpc('item_usage_entries', {
    p_clinic: clinicId,
    p_item: itemId,
    p_range: range,
    p_from: range === 'custom' ? from : null,
    p_to: range === 'custom' ? to : null,
  });
  if (error || !data) return null;
  return data as {
    from: string;
    to: string;
    time_zone: string;
    unit: string;
    entries: UsageEntry[];
  };
}

export async function loadTopDispensed(clinicId: string): Promise<TopDispensed | null> {
  const supabase = await supabaseServer();
  const { data, error } = await supabase.rpc('top_dispensed_items', { p_clinic: clinicId });
  if (error || !data) return null;
  return data as TopDispensed;
}

export async function loadTopDispensedEntries(
  clinicId: string,
  unit: string,
): Promise<{
  from: string;
  to: string;
  time_zone: string;
  unit: string;
  entries: UsageEntry[];
} | null> {
  const supabase = await supabaseServer();
  const { data, error } = await supabase.rpc('top_dispensed_entries', {
    p_clinic: clinicId,
    p_unit: unit,
  });
  if (error || !data) return null;
  return data as {
    from: string;
    to: string;
    time_zone: string;
    unit: string;
    entries: UsageEntry[];
  };
}

export async function clinicFirstDay(clinicId: string, timeZone: string): Promise<string | null> {
  const supabase = await supabaseServer();
  const { data } = await supabase
    .from('clinics')
    .select('created_at')
    .eq('id', clinicId)
    .maybeSingle();
  if (!data?.created_at) return null;
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(data.created_at as string));
}

export function canSeeUsage(role: Role): boolean {
  return isAdminRole(role);
}
