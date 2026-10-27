import {
  filterInventory,
  itemLabel,
  P,
  PRODUCT_GROUPS,
  sortInventory,
  type InventoryRow,
  formatQuantity,
  isAdminRole,
} from '@pvs/shared';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Image, Pressable, Text, View } from 'react-native';
import { Screen, Sheet } from '../../src/components/Shell';
import {
  BadgeRow,
  Banner,
  BelowReorderTag,
  Body,
  Button,
  ExpiryTag,
  H1,
  Icon,
  ProductGroupBadge,
  ScheduleBadge,
  ZeroState,
} from '../../src/components/ui';
import { SwitchReminderBanner } from '../../src/components/Switch';
import { useAuth } from '../../src/lib/auth';
import { supabase } from '../../src/lib/supabase';
import {
  color,
  gradient,
  gradientFallback,
  layout,
  radius,
  shadow,
  space,
  type,
} from '../../src/theme';

const EMPTY_ART = require('../../assets/brand/empty-state-inventory.png');
// LAYOUT-009 G5.6: the illustration is about 160 × 128 px on phones (the canon art's own 5:4 shape).
const EMPTY_RATIO = 160 / 128;

const PAGE = 25;
type Location = { id: string; name: string };

function Choice({
  label,
  selected,
  onPress,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ checked: selected }}
      onPress={onPress}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: space[2],
        minHeight: layout.target,
      }}
    >
      <View
        style={{
          width: layout.radioCircle,
          height: layout.radioCircle,
          borderRadius: radius.full,
          borderWidth: 2,
          borderColor: selected ? color['action-primary'] : color['border-control'],
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        {selected ? (
          <View
            style={{
              width: layout.radioDot,
              height: layout.radioDot,
              borderRadius: radius.full,
              backgroundColor: color['action-primary'],
            }}
          />
        ) : null}
      </View>
      <Text style={type('body')}>{label}</Text>
    </Pressable>
  );
}

/** S3 phone: Filters button + bottom sheet, removable pills, count, cards. View only (F4). */
export default function Inventory() {
  const { clinic } = useAuth();
  // Keyed by clinic: switching clinic starts fresh, so filters reset (A9).
  return clinic ? <InventoryForClinic key={clinic.id} /> : null;
}

function InventoryForClinic() {
  const { clinic, me } = useAuth();
  const [rows, setRows] = useState<InventoryRow[] | null>(null);
  const [locations, setLocations] = useState<Location[]>([]);
  const [failed, setFailed] = useState(false);
  const [filters, setFilters] = useState<{ location: string | null; group: string | null }>({
    location: null,
    group: null,
  });
  const [draft, setDraft] = useState(filters);
  const [sheet, setSheet] = useState(false);
  const [limit, setLimit] = useState(PAGE);

  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!clinic) return;
    let alive = true;
    Promise.all([
      supabase.from('inventory_rows').select('*').eq('clinic_id', clinic.id),
      supabase.from('locations').select('id, name').eq('clinic_id', clinic.id).order('name'),
    ]).then(([r, l]) => {
      if (!alive) return;
      if (r.error || l.error) return setFailed(true);
      setRows(sortInventory((r.data ?? []) as InventoryRow[]));
      setLocations((l.data ?? []) as Location[]);
    });
    return () => {
      alive = false;
    };
  }, [clinic, attempt]);

  if (!clinic) return null;
  const shown = rows ? filterInventory(rows, filters) : [];
  const active = [filters.location, filters.group].filter(Boolean).length;
  const locName = (id: string) => locations.find((l) => l.id === id)?.name ?? id;

  return (
    <Screen>
      <SwitchReminderBanner clinicId={clinic.id} admin={me ? isAdminRole(me.role) : false} />
      <H1>{P.inventoryTitle}</H1>
      {failed ? (
        <Banner kind="error" title={P.loadFailed}>
          <Button
            kind="tertiary"
            label={P.tryAgain}
            onPress={() => {
              setFailed(false);
              setRows(null);
              setAttempt(attempt + 1);
            }}
          />
        </Banner>
      ) : rows === null ? (
        <ActivityIndicator color={color.primary} accessibilityLabel={P.loading} />
      ) : rows.length === 0 ? (
        // First-use empty (check 37): the illustration panel replaces the filters and the list.
        <View
          style={
            {
              backgroundColor: gradientFallback.tint,
              experimental_backgroundImage: gradient.tint,
              borderRadius: radius.lg,
              padding: space[6],
              alignItems: 'center',
              gap: space[2],
            } as object
          }
        >
          <Image
            source={EMPTY_ART}
            style={{
              width: layout.illustrationPhoneWidth,
              height: layout.illustrationPhoneWidth / EMPTY_RATIO,
            }}
            resizeMode="contain"
            accessibilityElementsHidden
            importantForAccessibility="no"
          />
          <Body strong>{P.noItemsTitle}</Body>
          <Body small muted>
            {P.noItemsLine}
          </Body>
        </View>
      ) : (
        <>
          <View style={{ alignItems: 'flex-start' }}>
            <Button
              kind="secondary"
              icon="funnel"
              label={active ? `${P.filters} (${active})` : P.filters}
              onPress={() => {
                setDraft(filters);
                setSheet(true);
              }}
            />
          </View>
          {active ? (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space[2] }}>
              {filters.location ? (
                <Pill
                  label={P.removeFilter(locName(filters.location))}
                  onPress={() => setFilters({ ...filters, location: null })}
                />
              ) : null}
              {filters.group ? (
                <Pill
                  label={P.removeFilter(
                    P.productGroups[filters.group as keyof typeof P.productGroups],
                  )}
                  onPress={() => setFilters({ ...filters, group: null })}
                />
              ) : null}
            </View>
          ) : null}
          <Text accessibilityLiveRegion="polite" style={type('small')}>
            {P.rowCount(shown.length)}
          </Text>
          {shown.length === 0 ? (
            <ZeroState icon="search" text={P.noRowsMatch}>
              <Button
                kind="tertiary"
                label={P.clearFilters}
                onPress={() => setFilters({ location: null, group: null })}
              />
            </ZeroState>
          ) : (
            <View style={{ gap: space[3] }}>
              {shown.slice(0, limit).map((r) => (
                <Pressable
                  key={r.stock_lot_id}
                  accessibilityRole="link"
                  accessibilityLabel={itemLabel({
                    name: r.item_name,
                    product_group: r.product_group,
                    strength: r.strength,
                    dosage_form: r.dosage_form,
                  })}
                  onPress={() =>
                    router.push({ pathname: '/inventory/[itemId]', params: { itemId: r.item_id } })
                  }
                  style={({ pressed }) => [
                    {
                      backgroundColor: pressed ? color['brand-teal-50'] : color['surface-base'],
                      borderRadius: radius.lg,
                      borderWidth: 1,
                      borderColor: color['border-decorative'],
                      padding: space[4],
                      gap: space[2],
                      boxShadow: shadow[1],
                    } as object,
                  ]}
                >
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[2] }}>
                    <Text style={[type('body', 600), { flex: 1 }]}>
                      {itemLabel({
                        name: r.item_name,
                        product_group: r.product_group,
                        strength: r.strength,
                        dosage_form: r.dosage_form,
                      })}
                    </Text>
                    <Icon name="chevron-right" />
                  </View>
                  <BadgeRow>
                    <ProductGroupBadge group={r.product_group} />
                    {r.schedule ? <ScheduleBadge schedule={r.schedule} /> : null}
                  </BadgeRow>
                  <Body small muted>{`${r.lot_number} · ${r.location_name}`}</Body>
                  <Text
                    style={[type('small', 600), { fontVariant: ['tabular-nums'] }]}
                  >{`${P.col.onHand} ${formatQuantity(r.on_hand)} · ${P.col.reorderPoint} ${r.reorder_point}`}</Text>
                  {r.expiry_tag || r.below_reorder_point ? (
                    <BadgeRow>
                      <ExpiryTag tag={r.expiry_tag} />
                      {r.below_reorder_point ? <BelowReorderTag /> : null}
                    </BadgeRow>
                  ) : null}
                </Pressable>
              ))}
              {shown.length > limit ? (
                <Button
                  kind="secondary"
                  label={P.showMore}
                  onPress={() => setLimit(limit + PAGE)}
                />
              ) : null}
            </View>
          )}
        </>
      )}
      {/* B1: Location and Product group are radio groups (input fields), so a tap above the
          sheet or a drag doesn't throw the draft choice away; close, back and Clear still work. */}
      {/* LAYOUT-023-024: four groups make the sheet taller than a 320/375 screen; it scrolls. */}
      <Sheet visible={sheet} onClose={() => setSheet(false)} title={P.filters} hasInputs scrollBody>
        <Text style={type('small', 600)}>{P.location}</Text>
        <Choice
          label={P.all}
          selected={!draft.location}
          onPress={() => setDraft({ ...draft, location: null })}
        />
        {locations.map((l) => (
          <Choice
            key={l.id}
            label={l.name}
            selected={draft.location === l.id}
            onPress={() => setDraft({ ...draft, location: l.id })}
          />
        ))}
        <Text style={type('small', 600)}>{P.productGroup}</Text>
        <Choice
          label={P.all}
          selected={!draft.group}
          onPress={() => setDraft({ ...draft, group: null })}
        />
        {PRODUCT_GROUPS.map((g) => (
          <Choice
            key={g}
            label={P.productGroups[g]}
            selected={draft.group === g}
            onPress={() => setDraft({ ...draft, group: g })}
          />
        ))}
        {/* LAYOUT-020 item 4: stacked, full width, Apply first, space-3 apart. */}
        <View style={{ gap: space[3] }}>
          <Button
            full
            label={P.apply}
            onPress={() => {
              setFilters(draft);
              setSheet(false);
            }}
          />
          <Button
            full
            kind="secondary"
            label={P.clear}
            onPress={() => {
              setFilters({ location: null, group: null });
              setSheet(false);
            }}
          />
        </View>
      </Sheet>
    </Screen>
  );
}

function Pill({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: space[1],
        minHeight: layout.target,
        paddingHorizontal: space[4],
        borderRadius: radius.full,
        borderWidth: 1,
        borderColor: color.primary,
        backgroundColor: color['surface-base'],
      }}
    >
      <Icon name="x" size={layout.iconBadge} tint={color.link} />
      <Text style={[type('small', 600), { color: color.link }]}>{label}</Text>
    </Pressable>
  );
}
