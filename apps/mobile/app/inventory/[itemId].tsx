import {
  formatDate,
  formatDateTimeInZone,
  isAdminRole,
  isDrugGroup,
  itemLabel,
  P,
  sortInventory,
  type InventoryRow,
  type ItemDetail,
  formatQuantity,
  formatDisplayDate,
  switchHistoryLine,
} from '@pvs/shared';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';
import { NotAvailable, Screen } from '../../src/components/Shell';
import {
  BadgeRow,
  BelowReorderTag,
  Body,
  Card,
  ExpiryTag,
  H1,
  H2,
  ProductGroupBadge,
  ScheduleBadge,
  ZeroState,
} from '../../src/components/ui';
import {
  loadPendingSwitch,
  PendingSwitchCard,
  SwitchReminderBanner,
  type PendingSwitchRow,
} from '../../src/components/Switch';
import { useAuth } from '../../src/lib/auth';
import { supabase } from '../../src/lib/supabase';
import { color, space, type } from '../../src/theme';

type Move = {
  id: number;
  change: number;
  reason: string;
  recorded_by_name: string;
  recorded_at: string;
  stock_lot_id: string;
};
type Change = {
  id: number;
  changed_by_name: string;
  changed_at: string;
  field: string;
  old_value: string | null;
  new_value: string | null;
  reason: string | null;
};
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function Row({ k, v }: { k: string; v: string | number | null | undefined }) {
  return (
    <View style={{ paddingVertical: space[2], gap: space[1] }}>
      <Text style={[type('small', 600), { color: color['neutral-700'] }]}>{k}</Text>
      {v === null || v === undefined || v === '' ? (
        <Body small muted>
          {P.dash}
        </Body>
      ) : (
        <Body small>{String(v)}</Body>
      )}
    </View>
  );
}

/** S4 phone: back control in the app bar, clinic name under the h1, cards. History for IM/Owner only. */
export default function ItemDetailScreen() {
  const { itemId } = useLocalSearchParams<{ itemId: string }>();
  const { clinic, me } = useAuth();
  const [state, setState] = useState<'loading' | 'missing' | 'ready'>('loading');
  const [item, setItem] = useState<ItemDetail | null>(null);
  const [lots, setLots] = useState<InventoryRow[]>([]);
  const [moves, setMoves] = useState<Move[]>([]);
  const [changes, setChanges] = useState<Change[]>([]);
  const [tz, setTz] = useState('America/Chicago');
  const [pending, setPending] = useState<PendingSwitchRow | null>(null);
  const admin = me ? isAdminRole(me.role) : false;

  useEffect(() => {
    (async () => {
      if (!clinic || !itemId || !UUID.test(itemId)) return setState('missing');
      const { data } = await supabase
        .from('item_details')
        .select('*')
        .eq('id', itemId)
        .eq('clinic_id', clinic.id)
        .maybeSingle();
      if (!data) return setState('missing');
      const it = data as ItemDetail;
      const { data: l } = await supabase
        .from('inventory_rows')
        .select('*')
        .eq('item_id', itemId)
        .eq('clinic_id', clinic.id);
      const sorted = sortInventory((l ?? []) as InventoryRow[]);
      // PVS-028a addendum §3.12: the pending switch card for every role, read-only on the phone.
      setPending(await loadPendingSwitch(itemId));
      {
        const { data: tzRow } = await supabase
          .from('clinics')
          .select('time_zone')
          .eq('id', clinic.id)
          .single();
        if (tzRow?.time_zone) setTz(tzRow.time_zone);
      }
      if (admin) {
        // Only IM and Owner ask for history (decision 28); RLS returns nothing to anyone else (check 36).
        const { data: c } = await supabase
          .from('clinics')
          .select('time_zone')
          .eq('id', clinic.id)
          .single();
        if (c?.time_zone) setTz(c.time_zone);
        const ids = sorted.map((x) => x.stock_lot_id);
        if (ids.length) {
          const { data: m } = await supabase
            .from('stock_movements')
            .select('id, change, reason, recorded_by_name, recorded_at, stock_lot_id')
            .in('stock_lot_id', ids)
            .order('recorded_at', { ascending: false })
            .limit(20);
          setMoves((m ?? []) as Move[]);
        }
        if (it.product_group === 'controlled_drug') {
          const { data: ch } = await supabase
            .from('item_changes')
            .select('id, changed_by_name, changed_at, field, old_value, new_value, reason')
            .eq('item_id', itemId)
            .order('changed_at', { ascending: false })
            .limit(20);
          setChanges((ch ?? []) as Change[]);
        }
      }
      setItem(it);
      setLots(sorted);
      setState('ready');
    })();
  }, [clinic, itemId, admin]);

  if (state === 'missing') return <NotAvailable />;
  const back = {
    label: P.backToInventory,
    onPress: () => (router.canGoBack() ? router.back() : router.replace('/inventory')),
  };
  if (state === 'loading' || !item)
    return (
      <Screen back={back}>
        <ActivityIndicator color={color.primary} accessibilityLabel={P.loading} />
      </Screen>
    );
  const controlled = item.product_group === 'controlled_drug';
  const drug = isDrugGroup(item.product_group);
  const label = itemLabel({
    name: item.name,
    product_group: item.product_group,
    strength: item.strength,
    dosage_form: item.dosage_form,
  });
  const lotById = new Map(lots.map((l) => [l.stock_lot_id, l]));
  return (
    <Screen back={back}>
      {clinic ? <SwitchReminderBanner clinicId={clinic.id} admin={admin} /> : null}
      <View style={{ gap: space[2] }}>
        <H1>{label}</H1>
        {item.manufacturer ? (
          <Body small muted>
            {item.manufacturer}
          </Body>
        ) : null}
        <Body small muted>
          {clinic?.name}
        </Body>
        <BadgeRow>
          <ProductGroupBadge group={item.product_group} />
          {item.schedule ? <ScheduleBadge schedule={item.schedule} /> : null}
          {item.below_reorder_point ? <BelowReorderTag /> : null}
        </BadgeRow>
      </View>
      {pending ? <PendingSwitchCard p={pending} timeZone={tz} admin={admin} /> : null}
      <H2>{P.itemDetails}</H2>
      <Card style={{ gap: 0 }}>
        {item.manufacturer ? <Row k={P.manufacturer} v={item.manufacturer} /> : null}
        <Row k={P.unit} v={item.unit} />
        <Row k={P.productGroup} v={P.productGroups[item.product_group]} />
        {controlled ? (
          <>
            <Row k={P.scheduleField} v={item.schedule ? P.schedule(item.schedule) : null} />
            <Row k={P.unitsPerContainer} v={item.units_per_container} />
          </>
        ) : null}
        {drug && item.ndc ? <Row k={P.ndc} v={item.ndc} /> : null}
        {drug && item.strength ? <Row k={P.strength} v={item.strength} /> : null}
        {drug && item.dosage_form ? <Row k={P.dosageForm} v={item.dosage_form} /> : null}
        <Row k={P.defaultLocation} v={item.default_location_name} />
        <Row k={P.col.reorderPoint} v={item.reorder_point} />
        <Row
          k={P.warningWindow}
          v={`${P.days(item.warning_window_days)} ${P.windowSource[item.warning_window_source]}`}
        />
      </Card>
      <H2>{P.lots}</H2>
      {lots.length === 0 ? (
        <ZeroState icon="info" text={P.noLots} />
      ) : (
        lots.map((l) => (
          <Card key={l.stock_lot_id}>
            <Body strong>{l.lot_number}</Body>
            <Body small muted>
              {l.location_name}
            </Body>
            <Body
              small
            >{`${P.col.onHand} ${formatQuantity(l.on_hand)} · ${P.col.expires} ${formatDate(l.expires_on)}`}</Body>
            {l.expiry_tag ? <ExpiryTag tag={l.expiry_tag} /> : null}
          </Card>
        ))
      )}
      {admin ? (
        <>
          <H2>{P.countHistory}</H2>
          {moves.length === 0 ? (
            <ZeroState icon="info" text={P.noCountChanges} />
          ) : (
            moves.map((m) => {
              const lot = lotById.get(m.stock_lot_id);
              return (
                <Card key={m.id}>
                  <Body small strong>
                    {formatDateTimeInZone(m.recorded_at, tz)}
                  </Body>
                  <Body
                    small
                  >{`${P.col.change} ${Number(m.change) > 0 ? '+' : ''}${formatQuantity(m.change)} · ${P.movementReasons[m.reason as keyof typeof P.movementReasons] ?? m.reason}`}</Body>
                  <Body
                    small
                    muted
                  >{`${m.recorded_by_name} · ${lot ? `${lot.lot_number} / ${lot.location_name}` : P.dash}`}</Body>
                </Card>
              );
            })
          )}
          {controlled ? (
            <>
              <H2>{P.itemHistory}</H2>
              {changes.length === 0 ? (
                <ZeroState icon="info" text={P.noChanges} />
              ) : (
                changes.map((c) => (
                  <Card key={c.id}>
                    <Body small strong>
                      {formatDateTimeInZone(c.changed_at, tz)}
                    </Body>
                    <Body small>
                      {switchHistoryLine(
                        c.field,
                        c.old_value,
                        c.new_value,
                        (g) => P.productGroups[g as keyof typeof P.productGroups] ?? g,
                        (d) => (/^\d{4}-\d{2}-\d{2}$/.test(d) ? formatDisplayDate(d) : d),
                      ) ??
                        `${c.field === 'item_added' ? (P.history.item_added as string) : (P.fields[c.field] ?? c.field)}: ${c.old_value ?? P.dash} → ${c.new_value ?? P.dash}`}
                    </Body>
                    <Body small muted>{`${c.changed_by_name} · ${c.reason ?? P.dash}`}</Body>
                  </Card>
                ))
              )}
            </>
          ) : null}
        </>
      ) : null}
    </Screen>
  );
}
