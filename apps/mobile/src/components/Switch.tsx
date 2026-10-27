import {
  formatDisplayDate,
  itemLabel,
  P,
  pickReminder,
  todayInZone,
  type ProductGroup,
  type SwitchReminderRow,
} from '@pvs/shared';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { supabase } from '../lib/supabase';
import { color, layout, space, type } from '../theme';
import { Banner, Button, Icon } from './ui';

export interface PendingSwitchRow {
  to_group: ProductGroup;
  effective_on: string;
  scheduled_by_name: string;
  scheduled_at: string;
  reason: string;
  exemption: boolean;
  matched_entry: string | null;
}

/** The item's pending switch (LAYOUT-028a §3.12), or null. */
export async function loadPendingSwitch(itemId: string): Promise<PendingSwitchRow | null> {
  const { data } = await supabase
    .from('item_switches')
    .select(
      'to_group, effective_on, scheduled_by_name, scheduled_at, reason, exemption, matched_entry',
    )
    .eq('item_id', itemId)
    .eq('status', 'pending')
    .maybeSingle();
  return (data as PendingSwitchRow | null) ?? null;
}

/**
 * PVS-028a addendum A9 on the phone (decision 25): the same card as the web, read-only, no
 * cancel. IM and Owner see no S26c (it says who can cancel, not where); other roles do.
 */
export function PendingSwitchCard({
  p,
  timeZone,
  admin,
}: {
  p: PendingSwitchRow;
  timeZone: string;
  admin: boolean;
}) {
  const date = formatDisplayDate(p.effective_on);
  const when = formatDisplayDate(todayInZone(timeZone, new Date(p.scheduled_at)));
  return (
    <Banner kind="info" title={P.pendingSwitchTitle}>
      <Text style={[type('small'), { color: color['info-700'] }]}>
        {P.pendingSwitchLine(P.productGroups[p.to_group], date, p.scheduled_by_name, when)}
      </Text>
      <Text style={[type('small'), { color: color['info-700'] }]}>
        {P.pendingSwitchReason(p.reason)}
      </Text>
      {p.exemption && p.matched_entry ? (
        <Text style={[type('small'), { color: color['info-700'] }]}>
          {P.exemptionLine(p.reason, p.scheduled_by_name, when, p.matched_entry)}
        </Text>
      ) : null}
      {!admin ? (
        <Text style={[type('small'), { color: color['info-700'] }]}>{P.pendingSwitchNoCancel}</Text>
      ) : null}
    </Banner>
  );
}

/**
 * The reminder banner on the phone's main list and detail screens only (§3.13): IM and Owner,
 * the soonest undismissed reminder plus S29. Never a pop-up; dismiss is per person.
 */
export function SwitchReminderBanner({ clinicId, admin }: { clinicId: string; admin: boolean }) {
  const [rows, setRows] = useState<SwitchReminderRow[]>([]);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!admin) return;
    let alive = true;
    (async () => {
      await supabase.rpc('apply_due_switches', { p_clinic: clinicId });
      const { data } = await supabase.rpc('my_switch_reminders', { p_clinic: clinicId });
      if (alive) setRows((data ?? []) as SwitchReminderRow[]);
    })();
    return () => {
      alive = false;
    };
  }, [clinicId, admin, attempt]);
  if (!admin) return null;
  const pick = pickReminder(rows);
  if (!pick) return null;
  const r = pick.first;
  const label = itemLabel({
    name: r.name,
    product_group: r.product_group,
    strength: r.strength,
    dosage_form: r.dosage_form,
  });
  const text = P.switchReminder(
    label,
    P.productGroups[r.to_group],
    r.days,
    formatDisplayDate(r.effective_on),
  );
  const more = pick.more > 0 ? P.switchRemindersMore(pick.more) : '';
  return (
    <View
      accessible={false}
      accessibilityLabel={[text, more].filter(Boolean).join(' ')}
      style={{
        flexDirection: 'row',
        gap: space[2],
        padding: space[3],
        backgroundColor: color['info-50'],
        borderLeftWidth: 4,
        borderLeftColor: color['info-700'],
        borderRadius: 8,
      }}
    >
      <Icon name="info" tint={color['info-700']} />
      <View style={{ flex: 1, gap: space[1] }}>
        <Text numberOfLines={2} style={[type('small', 600), { color: color['info-700'] }]}>
          {text}
        </Text>
        {more ? <Text style={[type('small'), { color: color['info-700'] }]}>{more}</Text> : null}
        <View style={{ alignSelf: 'flex-start' }}>
          <Button
            kind="tertiary"
            label={P.reviewSwitch}
            onPress={() => router.push(`/inventory/${r.item_id}`)}
          />
        </View>
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={P.dismissReminder}
        onPress={async () => {
          await supabase.rpc('dismiss_switch_reminder', {
            p_clinic: clinicId,
            p_switch: r.switch_id,
          });
          setAttempt((n) => n + 1);
        }}
        style={{
          width: layout.iconButton + 20,
          height: layout.iconButton + 20,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Icon name="x" />
      </Pressable>
    </View>
  );
}
