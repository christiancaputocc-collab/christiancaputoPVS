import { formatDisplayDate, todayInZone, type ProductGroup } from '@pvs/shared';
import type { PendingSwitchData } from '@/components/PendingSwitch';
import { supabaseServer } from './supabase/server';

/** The clinic's time zone and today's date there (switch dates are clinic time, check 175). */
export async function clinicClock(clinicId: string) {
  const supabase = await supabaseServer();
  const { data } = await supabase.from('clinics').select('time_zone').eq('id', clinicId).single();
  const timeZone = (data?.time_zone as string | undefined) ?? 'America/Chicago';
  return { timeZone, today: todayInZone(timeZone) };
}

/** The item's pending switch, if any (LAYOUT-028a §3.12), shaped for the card. */
export async function loadPendingSwitch(
  itemId: string,
  timeZone: string,
): Promise<PendingSwitchData | null> {
  const supabase = await supabaseServer();
  const { data } = await supabase
    .from('item_switches')
    .select(
      'id, to_group, effective_on, scheduled_by_name, scheduled_at, reason, exemption, matched_entry',
    )
    .eq('item_id', itemId)
    .eq('status', 'pending')
    .maybeSingle();
  if (!data) return null;
  const d = data as {
    id: string;
    to_group: ProductGroup;
    effective_on: string;
    scheduled_by_name: string;
    scheduled_at: string;
    reason: string;
    exemption: boolean;
    matched_entry: string | null;
  };
  return {
    id: d.id,
    to_group: d.to_group,
    date: formatDisplayDate(d.effective_on),
    scheduled_by_name: d.scheduled_by_name,
    when: formatDisplayDate(todayInZone(timeZone, new Date(d.scheduled_at))),
    reason: d.reason,
    exemption: d.exemption,
    matched_entry: d.matched_entry,
  };
}
