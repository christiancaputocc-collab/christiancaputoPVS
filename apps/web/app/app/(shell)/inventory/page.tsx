import {
  P,
  filterInventory,
  isAdminRole,
  isEmptyItemRow,
  itemLabel,
  normalizeProductGroup,
  sortInventory,
  withEmptyItems,
  type InventoryRow,
  type ItemRow,
  type ScanItem,
  formatQuantity,
} from '@pvs/shared';
import Link from 'next/link';
import {
  Banner,
  BelowReorderTag,
  EmptyPanel,
  ExpiryTag,
  Icon,
  ProductGroupBadge,
  ScheduleBadge,
  ZeroState,
} from '@/components/ui';
import { MakerLine } from '@/components/ItemName';
import { requireShell } from '@/lib/session';
import { supabaseServer } from '@/lib/supabase/server';
import { ScanOrType } from '@/components/ScanOrType';
import { InventoryFilters } from './InventoryFilters';

const PAGE = 50; // A8: page size is the Engineer's call.

export default async function InventoryPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const sp = await searchParams;
  const { clinic, role } = await requireShell();
  const supabase = await supabaseServer();
  const [rowsRes, itemsRes, locRes, barcodeRes, itemNdcRes] = await Promise.all([
    supabase.from('inventory_rows').select('*').eq('clinic_id', clinic.id),
    supabase.from('item_rows').select('*').eq('clinic_id', clinic.id),
    supabase.from('locations').select('id, name').eq('clinic_id', clinic.id).order('name'),
    supabase.from('item_barcodes').select('item_id, barcode').eq('clinic_id', clinic.id),
    supabase
      .from('items')
      .select('id, ndc, schedule, default_location_id')
      .eq('clinic_id', clinic.id),
  ]);
  if (rowsRes.error || itemsRes.error || locRes.error || barcodeRes.error || itemNdcRes.error) {
    return (
      <>
        <h1 tabIndex={-1}>{P.inventoryTitle}</h1>
        <Banner kind="error" title={P.loadFailed}>
          <Link href="/app/inventory" className="btn btn-secondary">
            {P.tryAgain}
          </Link>
        </Banner>
      </>
    );
  }
  const all = sortInventory(
    withEmptyItems((rowsRes.data ?? []) as InventoryRow[], (itemsRes.data ?? []) as ItemRow[]),
  );
  const admin = isAdminRole(role);
  const labelOf = (r: InventoryRow) =>
    itemLabel({
      name: r.item_name,
      product_group: r.product_group,
      strength: r.strength,
      dosage_form: r.dosage_form,
    });
  const locations = (locRes.data ?? []) as { id: string; name: string }[];
  const barcodesByItem = new Map<string, string[]>();
  for (const row of (barcodeRes.data ?? []) as { item_id: string; barcode: string }[]) {
    const list = barcodesByItem.get(row.item_id) ?? [];
    list.push(row.barcode);
    barcodesByItem.set(row.item_id, list);
  }
  const ndcByItem = new Map(
    (
      (itemNdcRes.data ?? []) as {
        id: string;
        ndc: string | null;
        schedule: string | null;
        default_location_id: string | null;
      }[]
    ).map((r) => [r.id, r] as const),
  );
  const scanItems: ScanItem[] = ((itemsRes.data ?? []) as ItemRow[]).map((r) => {
    const extra = ndcByItem.get(r.item_id);
    return {
      item_id: r.item_id,
      item_name: r.item_name,
      manufacturer: r.manufacturer,
      product_group: r.product_group,
      strength: r.strength,
      dosage_form: r.dosage_form,
      ndc: extra?.ndc ?? null,
      barcodes: barcodesByItem.get(r.item_id) ?? [],
      default_location_id: extra?.default_location_id ?? r.default_location_id,
      schedule: extra?.schedule ?? r.schedule,
    };
  });
  // BRIEF-024: an unknown group in the address is ignored (All), not an empty list.
  const filters = { location: sp.location ?? null, group: normalizeProductGroup(sp.group ?? null) };
  const rows = filterInventory(all, filters);
  const limit = Math.max(PAGE, Number(sp.limit ?? PAGE) || PAGE);
  const shown = rows.slice(0, limit);
  const query = new URLSearchParams();
  if (filters.location) query.set('location', filters.location);
  if (filters.group) query.set('group', filters.group);
  const qs = query.toString();
  const itemHref = (id: string) => `/app/inventory/${id}${qs ? `?${qs}` : ''}`;
  const more = new URLSearchParams(query);
  more.set('limit', String(limit + PAGE));

  return (
    <>
      {sp.saved === 'password' ? <Banner kind="success" title={P.passwordSavedBanner} /> : null}
      {sp.saved === 'item_deleted' ? (
        <Banner kind="success" title={P.saved.itemDeleted(sp.item ?? '')} />
      ) : null}
      <div className="page-head pv-head">
        <h1 tabIndex={-1}>{P.inventoryTitle}</h1>
        {admin ? (
          <Link href="/app/inventory/new" className="btn btn-primary">
            <Icon name="plus" />
            {P.addItem}
          </Link>
        ) : null}
      </div>
      <ScanOrType items={scanItems} locations={locations} />
      {all.length === 0 ? (
        <EmptyPanel
          image="/brand/empty-state-inventory.svg"
          title={P.noItemsTitle}
          line={P.noItemsLine}
        />
      ) : (
        <>
          <InventoryFilters
            locations={locations}
            location={filters.location}
            group={filters.group}
          />
          <p role="status" className="font-small">
            {P.rowCount(rows.length)}
          </p>
          {rows.length === 0 ? (
            <ZeroState icon="search" text={P.noRowsMatch}>
              <Link href="/app/inventory" className="btn btn-tertiary">
                {P.clearFilters}
              </Link>
            </ZeroState>
          ) : (
            <>
              <div className="table-container responsive">
                <table className="data">
                  <caption className="visually-hidden">{P.inventoryCaption(clinic.name)}</caption>
                  <thead>
                    <tr>
                      <th scope="col">{P.col.item}</th>
                      <th scope="col">{P.col.productGroup}</th>
                      <th scope="col">{P.col.schedule}</th>
                      <th scope="col">{P.col.lot}</th>
                      <th scope="col">{P.col.location}</th>
                      <th scope="col" className="right">
                        {P.col.onHand}
                      </th>
                      <th scope="col" className="right">
                        {P.col.reorderPoint}
                      </th>
                      <th scope="col">{P.col.status}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {shown.map((r) => (
                      <tr key={r.stock_lot_id} className="opens">
                        <th scope="row">
                          <Link href={itemHref(r.item_id)}>{labelOf(r)}</Link>
                          <MakerLine maker={r.manufacturer} />
                        </th>
                        <td>
                          <ProductGroupBadge group={r.product_group} />
                        </td>
                        <td>{r.schedule ? P.schedule(r.schedule) : P.dash}</td>
                        <td>{isEmptyItemRow(r) ? P.dash : r.lot_number}</td>
                        <td>{isEmptyItemRow(r) ? P.dash : r.location_name}</td>
                        <td className="right">{formatQuantity(r.on_hand)}</td>
                        <td className="right">{r.reorder_point}</td>
                        <td>
                          <span className="tag-stack">
                            <ExpiryTag tag={r.expiry_tag} />
                            {r.below_reorder_point ? <BelowReorderTag /> : null}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <ul className="card-list" style={{ listStyle: 'none', margin: 0, padding: 0 }}>
                {shown.map((r) => (
                  <li key={r.stock_lot_id} className="card">
                    <Link
                      href={itemHref(r.item_id)}
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        fontWeight: 600,
                        color: 'var(--color-text-default)',
                      }}
                    >
                      <span>
                        {labelOf(r)}
                        <MakerLine maker={r.manufacturer} />
                      </span>
                      <Icon name="chevron-right" />
                    </Link>
                    <div className="badge-row" style={{ marginTop: 'var(--space-2)' }}>
                      <ProductGroupBadge group={r.product_group} />
                      {r.schedule ? <ScheduleBadge schedule={r.schedule} /> : null}
                    </div>
                    {isEmptyItemRow(r) ? null : (
                      <p className="font-small muted">
                        {r.lot_number} · {r.location_name}
                      </p>
                    )}
                    <p className="font-small-600 num">
                      {P.col.onHand} {formatQuantity(r.on_hand)} · {P.col.reorderPoint}{' '}
                      {r.reorder_point}
                    </p>
                    <span className="tag-stack">
                      <ExpiryTag tag={r.expiry_tag} />
                      {r.below_reorder_point ? <BelowReorderTag /> : null}
                    </span>
                  </li>
                ))}
              </ul>
              {rows.length > shown.length ? (
                <div>
                  <Link
                    href={`/app/inventory?${more.toString()}`}
                    className="btn btn-secondary"
                    scroll={false}
                  >
                    {P.showMore}
                  </Link>
                </div>
              ) : null}
            </>
          )}
        </>
      )}
    </>
  );
}
