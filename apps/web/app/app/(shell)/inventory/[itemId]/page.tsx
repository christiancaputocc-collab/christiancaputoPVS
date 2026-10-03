import {
  formatDate,
  formatDateTimeInZone,
  isAdminRole,
  P,
  sortInventory,
  type InventoryRow,
  type ItemDetail,
} from '@pvs/shared';
import Link from 'next/link';
import { displayValue } from '@/components/History';
import { NotAvailable } from '@/components/NotAvailable';
import {
  BelowReorderTag,
  ExpiryTag,
  Icon,
  ProductGroupBadge,
  ScheduleBadge,
  ZeroState,
} from '@/components/ui';
import { requireShell } from '@/lib/session';
import { supabaseServer } from '@/lib/supabase/server';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PAGE = 20;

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

  // History only for IM and Owner (decision 28, check 36): not queried, not sent for others.
  let timeZone = 'America/Chicago';
  let moves: {
    id: number;
    change: number;
    reason: string;
    recorded_by_name: string;
    recorded_at: string;
    stock_lot_id: string;
  }[] = [];
  let changes: {
    id: number;
    changed_by_name: string;
    changed_at: string;
    field: string;
    old_value: string | null;
    new_value: string | null;
    reason: string;
  }[] = [];
  const movesLimit = Math.max(PAGE, Number(sp.moves ?? PAGE) || PAGE);
  const changesLimit = Math.max(PAGE, Number(sp.changes ?? PAGE) || PAGE);
  let moreMoves = false;
  let moreChanges = false;
  if (admin) {
    const { data: c } = await supabase
      .from('clinics')
      .select('time_zone')
      .eq('id', clinic.id)
      .single();
    timeZone = c?.time_zone ?? timeZone;
    const ids = lots.map((l) => l.stock_lot_id);
    if (ids.length) {
      const { data } = await supabase
        .from('stock_movements')
        .select('id, change, reason, recorded_by_name, recorded_at, stock_lot_id')
        .in('stock_lot_id', ids)
        .order('recorded_at', { ascending: false })
        .order('id', { ascending: false })
        .limit(movesLimit + 1);
      moves = data ?? [];
      moreMoves = moves.length > movesLimit;
      moves = moves.slice(0, movesLimit);
    }
    if (controlled) {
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
      <div className="section">
        <h1 tabIndex={-1}>{it.name}</h1>
        <div className="badge-row">
          <ProductGroupBadge group={it.product_group} />
          {it.schedule ? <ScheduleBadge schedule={it.schedule} /> : null}
          {it.below_reorder_point ? <BelowReorderTag /> : null}
        </div>
      </div>
      <div className="two-col">
        <section className="section" aria-labelledby="h-details">
          <h2 className="font-h3" id="h-details">
            {P.itemDetails}
          </h2>
          <div className="card">
            <dl className="summary-list">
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
                  <dt>{P.finishedForm}</dt>
                  <dd>{it.finished_form ?? <span className="muted">{P.dash}</span>}</dd>
                  <dt>{P.unitsPerContainer}</dt>
                  <dd className="num">
                    {it.units_per_container ?? <span className="muted">{P.dash}</span>}
                  </dd>
                </>
              ) : null}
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
                        <td className="right">{l.on_hand}</td>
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
                      {P.col.onHand} {l.on_hand} · {P.col.expires} {formatDate(l.expires_on)}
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
                          <td className="right">{m.change > 0 ? `+${m.change}` : m.change}</td>
                          <td>
                            {P.movementReasons[m.reason as keyof typeof P.movementReasons] ??
                              m.reason}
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
      {admin && controlled ? (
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
                    {changes.map((c) => (
                      <tr key={c.id}>
                        <th scope="row" className="date">
                          {formatDateTimeInZone(c.changed_at, timeZone)}
                        </th>
                        <td>{c.changed_by_name}</td>
                        <td>{P.fields[c.field] ?? c.field}</td>
                        <td>{displayValue(c.field, c.old_value)}</td>
                        <td>{displayValue(c.field, c.new_value)}</td>
                        <td>{c.reason}</td>
                      </tr>
                    ))}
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
