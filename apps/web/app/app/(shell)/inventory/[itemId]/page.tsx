import {
  formatDate,
  formatDateTimeInZone,
  formatDisplayDate,
  formatQuantity,
  isAdminRole,
  isDrugGroup,
  isProductGroup,
  itemLabel,
  P,
  sortInventory,
  switchHistoryLine,
  type InventoryRow,
  type ItemDetail,
} from '@pvs/shared';
import Link from 'next/link';
import { AdjustCountButton } from '@/components/AdjustCount';
import { DispenseItemButton } from '@/components/Dispense';
import { UsageGraph } from '@/components/UsageGraph';
import { displayValue } from '@/components/History';
import { MakerLine } from '@/components/ItemName';
import { NotAvailable } from '@/components/NotAvailable';
import { PendingSwitch } from '@/components/PendingSwitch';
import { ScheduleSwitchButton } from '@/components/ScheduleSwitchButton';
import {
  Banner,
  BelowReorderTag,
  ExpiryTag,
  Icon,
  ProductGroupBadge,
  ScheduleBadge,
  ZeroState,
} from '@/components/ui';
import { requireShell } from '@/lib/session';
import { supabaseServer } from '@/lib/supabase/server';
import { clinicClock, loadPendingSwitch } from '@/lib/switchData';
import { clinicFirstDay, loadItemUsage, loadUsagePreferences } from '@/lib/usageData';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PAGE = 20;
const ISO = /^\d{4}-\d{2}-\d{2}$/;
const SWITCH_FIELDS = new Set([
  'switch_scheduled',
  'switch_scheduled_exempt',
  'switch_canceled',
  'switch_done',
]);

export default async function ItemDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ itemId: string }>;
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const { itemId } = await params;
  const sp = await searchParams;
  const { clinic, role } = await requireShell();
  if (!UUID.test(itemId)) return <NotAvailable />;
  const supabase = await supabaseServer();
  // RLS: another clinic's item returns nothing, exactly like a missing one (check 3).
  const { data: item } = await supabase
    .from('item_details')
    .select('*')
    .eq('id', itemId)
    .eq('clinic_id', clinic.id)
    .maybeSingle();
  if (!item) return <NotAvailable />;
  const it = item as ItemDetail;
  const { data: lotData } = await supabase
    .from('inventory_rows')
    .select('*')
    .eq('item_id', itemId)
    .eq('clinic_id', clinic.id);
  const lots = sortInventory((lotData ?? []) as InventoryRow[]);
  const admin = isAdminRole(role);
  const controlled = it.product_group === 'controlled_drug';
  const drug = isDrugGroup(it.product_group);
  const label = itemLabel({
    name: it.name,
    product_group: it.product_group,
    strength: it.strength,
    dosage_form: it.dosage_form,
  });

  // PVS-028a addendum: the pending switch (every role, §3.12) and clinic time for the dialog.
  const clock = await clinicClock(clinic.id);
  const pending = await loadPendingSwitch(itemId, clock.timeZone);
  const usage = admin ? await loadItemUsage(clinic.id, itemId, '30d') : null;
  const usagePrefs = admin ? await loadUsagePreferences() : null;
  const firstDay = admin
    ? ((await clinicFirstDay(clinic.id, clock.timeZone)) ?? clock.today)
    : clock.today;
  // History only for IM and Owner (decision 28, check 36): not queried, not sent for others.
  const timeZone = clock.timeZone;
  let moves: {
    id: number;
    change: number;
    reason: string;
    recorded_by_name: string;
    recorded_at: string;
    stock_lot_id: string;
    note?: string | null;
    count_before?: number | null;
    count_after?: number | null;
  }[] = [];
  let changes: {
    id: number;
    changed_by_name: string;
    changed_at: string;
    field: string;
    old_value: string | null;
    new_value: string | null;
    reason: string | null;
  }[] = [];
  const movesLimit = Math.max(PAGE, Number(sp.moves ?? PAGE) || PAGE);
  const changesLimit = Math.max(PAGE, Number(sp.changes ?? PAGE) || PAGE);
  let moreMoves = false;
  let moreChanges = false;
  if (admin) {
    const ids = lots.map((l) => l.stock_lot_id);
    if (ids.length) {
      // Count history: stock changes plus the controlled log's opening lines (A4a, S34), which
      // live in their own table so they never count twice toward on hand.
      const [{ data }, { data: opening }] = await Promise.all([
        supabase
          .from('stock_movements')
          .select(
            'id, change, reason, recorded_by_name, recorded_at, stock_lot_id, note, count_before, count_after',
          )
          .in('stock_lot_id', ids)
          .order('recorded_at', { ascending: false })
          .order('id', { ascending: false })
          .limit(movesLimit + 1),
        supabase
          .from('controlled_log')
          .select('id, change, reason, recorded_by_name, recorded_at, stock_lot_id')
          .eq('item_id', itemId)
          .order('recorded_at', { ascending: false })
          .limit(movesLimit + 1),
      ]);
      moves = [...(data ?? []), ...(opening ?? []).map((o) => ({ ...o, id: -Number(o.id) }))].sort(
        (a, b) =>
          a.recorded_at === b.recorded_at ? b.id - a.id : a.recorded_at < b.recorded_at ? 1 : -1,
      );
      moreMoves = moves.length > movesLimit;
      moves = moves.slice(0, movesLimit);
    }
    {
      // PVS-028a: the change history now covers every item (an Add writes "Item added").
      const { data } = await supabase
        .from('item_changes')
        .select('id, changed_by_name, changed_at, field, old_value, new_value, reason')
        .eq('item_id', itemId)
        .order('changed_at', { ascending: false })
        .order('id', { ascending: false })
        .limit(changesLimit + 1);
      changes = data ?? [];
      moreChanges = changes.length > changesLimit;
      changes = changes.slice(0, changesLimit);
    }
  }
  const lotById = new Map(lots.map((l) => [l.stock_lot_id, l]));
  const back = new URLSearchParams();
  if (sp.location) back.set('location', sp.location);
  if (sp.group) back.set('group', sp.group);
  const backHref = `/app/inventory${back.toString() ? `?${back}` : ''}`;
  const moreHref = (key: 'moves' | 'changes', n: number) => {
    const q = new URLSearchParams(back);
    q.set('moves', String(key === 'moves' ? n : movesLimit));
    q.set('changes', String(key === 'changes' ? n : changesLimit));
    return `/app/inventory/${itemId}?${q}`;
  };

  return (
    <>
      <div>
        <Link href={backHref} className="btn btn-tertiary" style={{ paddingLeft: 0 }}>
          <Icon name="chevron-left" />
          {P.backToInventory}
        </Link>
      </div>
      {sp.saved === 'item_added' ? (
        <Banner kind="success" title={P.saved.itemAdded(label)} focus />
      ) : null}
      {sp.saved === 'item_saved' ? <Banner kind="success" title={P.saved.itemSaved} focus /> : null}
      {sp.saved === 'count' ? <Banner kind="success" title={P.adjustSaved} focus /> : null}
      {sp.saved === 'switch_scheduled' && isProductGroup(sp.to ?? '') && ISO.test(sp.date ?? '') ? (
        <Banner
          kind="success"
          title={P.saved.switchScheduled(
            label,
            P.productGroups[sp.to as keyof typeof P.productGroups],
            formatDisplayDate(sp.date!),
          )}
          focus
        />
      ) : null}
      {sp.saved === 'switch_done' && isProductGroup(sp.to ?? '') ? (
        <Banner
          kind="success"
          title={P.saved.switchDone(label, P.productGroups[sp.to as keyof typeof P.productGroups])}
          focus
        />
      ) : null}
      {sp.saved === 'switch_canceled' ? (
        <Banner kind="success" title={P.saved.switchCanceled} focus />
      ) : null}
      <div className="section">
        <div className="page-head pv-head">
          <h1 tabIndex={-1}>{label}</h1>
          <div className="pv-actions">
            <DispenseItemButton
              itemId={itemId}
              productGroup={it.product_group}
              role={role}
              lots={lots.map((l) => ({ stock_lot_id: l.stock_lot_id }))}
              unit={it.unit}
              itemName={it.name}
              manufacturer={it.manufacturer}
              strength={it.strength}
              dosageForm={it.dosage_form}
            />
            <AdjustCountButton
              itemId={itemId}
              productGroup={it.product_group}
              role={role}
              lots={lots.map((l) => ({
                stock_lot_id: l.stock_lot_id,
                lot_number: l.lot_number,
                location_id: l.location_id,
                location_name: l.location_name,
                on_hand: Number(l.on_hand),
              }))}
            />
            {admin ? (
              <>
                {!pending ? (
                  <ScheduleSwitchButton
                    today={clock.today}
                    item={{
                      id: itemId,
                      label,
                      group: it.product_group,
                      ndc: it.ndc,
                      strength: it.strength,
                      dosage_form: it.dosage_form,
                      schedule: it.schedule,
                      units_per_container: it.units_per_container,
                      hasLots: lots.length > 0,
                    }}
                  />
                ) : null}
                <Link href={`/app/inventory/${itemId}/edit`} className="btn btn-secondary">
                  {P.editItem}
                </Link>
              </>
            ) : null}
          </div>
        </div>
        <MakerLine maker={it.manufacturer} />
        <div className="badge-row">
          <ProductGroupBadge group={it.product_group} />
          {it.schedule ? <ScheduleBadge schedule={it.schedule} /> : null}
          {it.below_reorder_point ? <BelowReorderTag /> : null}
        </div>
        {pending ? (
          <PendingSwitch
            pending={pending}
            itemId={itemId}
            label={label}
            fromGroup={it.product_group}
            canCancel={admin}
          />
        ) : null}
      </div>
      <div className="two-col">
        <section className="section" aria-labelledby="h-details">
          <h2 className="font-h3" id="h-details">
            {P.itemDetails}
          </h2>
          <div className="card">
            <dl className="summary-list">
              {it.manufacturer ? (
                <>
                  <dt>{P.manufacturer}</dt>
                  <dd>{it.manufacturer}</dd>
                </>
              ) : null}
              <dt>{P.unit}</dt>
              <dd>{it.unit}</dd>
              <dt>{P.productGroup}</dt>
              <dd>{P.productGroups[it.product_group]}</dd>
              {controlled ? (
                <>
                  <dt>{P.scheduleField}</dt>
                  <dd>
                    {it.schedule ? (
                      P.schedule(it.schedule)
                    ) : (
                      <span className="muted">{P.dash}</span>
                    )}
                  </dd>
                  <dt>{P.unitsPerContainer}</dt>
                  <dd className="num">
                    {it.units_per_container ?? <span className="muted">{P.dash}</span>}
                  </dd>
                </>
              ) : null}
              {drug && it.ndc ? (
                <>
                  <dt>{P.ndc}</dt>
                  <dd>{it.ndc}</dd>
                </>
              ) : null}
              {drug && it.strength ? (
                <>
                  <dt>{P.strength}</dt>
                  <dd>{it.strength}</dd>
                </>
              ) : null}
              {drug && it.dosage_form ? (
                <>
                  <dt>{P.dosageForm}</dt>
                  <dd>{it.dosage_form}</dd>
                </>
              ) : null}
              <dt>{P.defaultLocation}</dt>
              <dd>{it.default_location_name ?? <span className="muted">{P.dash}</span>}</dd>
              <dt>{P.col.reorderPoint}</dt>
              <dd className="num">{it.reorder_point}</dd>
              <dt>{P.warningWindow}</dt>
              <dd>
                {P.days(it.warning_window_days)} {P.windowSource[it.warning_window_source]}
              </dd>
            </dl>
          </div>
        </section>
        <section className="section" aria-labelledby="h-lots">
          <h2 className="font-h3" id="h-lots">
            {P.lots}
          </h2>
          {lots.length === 0 ? (
            <ZeroState icon="info" text={P.noLots} />
          ) : (
            <>
              <div className="table-container responsive">
                <table className="data">
                  <thead>
                    <tr>
                      <th scope="col">{P.col.lot}</th>
                      <th scope="col">{P.col.location}</th>
                      <th scope="col" className="right">
                        {P.col.onHand}
                      </th>
                      <th scope="col">{P.col.expires}</th>
                      <th scope="col">{P.col.status}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {lots.map((l) => (
                      <tr key={l.stock_lot_id}>
                        <th scope="row">{l.lot_number}</th>
                        <td>{l.location_name}</td>
                        <td className="right">{formatQuantity(l.on_hand)}</td>
                        <td className="date">{formatDate(l.expires_on)}</td>
                        <td>
                          <ExpiryTag tag={l.expiry_tag} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <ul className="card-list" style={{ listStyle: 'none', margin: 0, padding: 0 }}>
                {lots.map((l) => (
                  <li key={l.stock_lot_id} className="card font-small">
                    <p className="font-small-600">
                      {l.lot_number} · {l.location_name}
                    </p>
                    <p className="num">
                      {P.col.onHand} {formatQuantity(l.on_hand)} · {P.col.expires}{' '}
                      {formatDate(l.expires_on)}
                    </p>
                    <ExpiryTag tag={l.expiry_tag} />
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>
      </div>
      {admin ? (
        <UsageGraph
          itemId={itemId}
          itemName={label}
          productGroup={it.product_group}
          initial={usage}
          prefs={usagePrefs}
          firstDay={firstDay}
          today={clock.today}
          timeZone={timeZone}
          loadError={usage == null || usagePrefs == null}
        />
      ) : null}
      {admin ? (
        <section className="section" aria-labelledby="h-moves">
          <h2 className="font-h3" id="h-moves">
            {P.countHistory}
          </h2>
          {moves.length === 0 ? (
            <ZeroState icon="info" text={P.noCountChanges} />
          ) : (
            <>
              <div className="table-container">
                <table className="data">
                  <thead>
                    <tr>
                      <th scope="col">{P.col.when}</th>
                      <th scope="col" className="right">
                        {P.col.change}
                      </th>
                      <th scope="col">{P.col.reason}</th>
                      <th scope="col" className="right">
                        {P.col.oldValue}
                      </th>
                      <th scope="col" className="right">
                        {P.col.newValue}
                      </th>
                      <th scope="col">{P.col.who}</th>
                      <th scope="col">{P.col.lotLocation}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {moves.map((m) => {
                      const lot = lotById.get(m.stock_lot_id);
                      return (
                        <tr key={m.id}>
                          <th scope="row" className="date">
                            {formatDateTimeInZone(m.recorded_at, timeZone)}
                          </th>
                          <td className="right">
                            {Number(m.change) > 0
                              ? `+${formatQuantity(m.change)}`
                              : formatQuantity(m.change)}
                          </td>
                          <td>
                            {P.movementReasons[m.reason as keyof typeof P.movementReasons] ??
                              m.reason}
                            {m.note ? ` · ${m.note}` : ''}
                          </td>
                          <td className="right">
                            {m.count_before == null ? P.dash : formatQuantity(m.count_before)}
                          </td>
                          <td className="right">
                            {m.count_after == null ? P.dash : formatQuantity(m.count_after)}
                          </td>
                          <td>{m.recorded_by_name}</td>
                          <td>{lot ? `${lot.lot_number} / ${lot.location_name}` : P.dash}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              {moreMoves ? (
                <div>
                  <Link
                    className="btn btn-secondary"
                    href={moreHref('moves', movesLimit + PAGE)}
                    scroll={false}
                  >
                    {P.showMore}
                  </Link>
                </div>
              ) : null}
            </>
          )}
        </section>
      ) : null}
      {admin ? (
        <section className="section" aria-labelledby="h-changes">
          <h2 className="font-h3" id="h-changes">
            {P.itemHistory}
          </h2>
          {changes.length === 0 ? (
            <ZeroState icon="info" text={P.noChanges} />
          ) : (
            <>
              <div className="table-container">
                <table className="data">
                  <thead>
                    <tr>
                      <th scope="col">{P.col.when}</th>
                      <th scope="col">{P.col.who}</th>
                      <th scope="col">{P.col.field}</th>
                      <th scope="col">{P.col.oldValue}</th>
                      <th scope="col">{P.col.newValue}</th>
                      <th scope="col">{P.col.reason}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {changes.map((c) => {
                      // S33, O8: a switch line reads as one sentence across the value columns.
                      const line = SWITCH_FIELDS.has(c.field)
                        ? switchHistoryLine(
                            c.field,
                            c.old_value,
                            c.new_value,
                            (g) => P.productGroups[g as keyof typeof P.productGroups] ?? g,
                            (iso) => (ISO.test(iso) ? formatDisplayDate(iso) : iso),
                          )
                        : null;
                      return (
                        <tr key={c.id}>
                          <th scope="row" className="date">
                            {formatDateTimeInZone(c.changed_at, timeZone)}
                          </th>
                          <td>{c.changed_by_name}</td>
                          {line ? (
                            <td colSpan={3}>{line}</td>
                          ) : (
                            <>
                              <td>
                                {c.field === 'item_added'
                                  ? (P.history.item_added as string)
                                  : (P.fields[c.field] ?? c.field)}
                              </td>
                              <td>{displayValue(c.field, c.old_value)}</td>
                              <td>{displayValue(c.field, c.new_value)}</td>
                            </>
                          )}
                          <td>{c.reason ?? P.dash}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              {moreChanges ? (
                <div>
                  <Link
                    className="btn btn-secondary"
                    href={moreHref('changes', changesLimit + PAGE)}
                    scroll={false}
                  >
                    {P.showMore}
                  </Link>
                </div>
              ) : null}
            </>
          )}
        </section>
      ) : null}
    </>
  );
}
