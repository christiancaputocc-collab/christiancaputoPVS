import { isAdminRole, itemLabel, P, type ItemDetail } from '@pvs/shared';
import { ItemForm } from '@/components/ItemForm';
import { NotAvailable } from '@/components/NotAvailable';
import { Banner } from '@/components/ui';
import { itemToForm, loadItemFormData } from '@/lib/itemData';
import { clinicClock, loadPendingSwitch } from '@/lib/switchData';
import { requireShell } from '@/lib/session';
import { supabaseServer } from '@/lib/supabase/server';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** PVS-028a Edit item: IM and Owner only. A thin route; the screen is `ItemForm`. */
export default async function EditItemPage({ params }: { params: Promise<{ itemId: string }> }) {
  const { itemId } = await params;
  const { clinic, role } = await requireShell();
  if (!isAdminRole(role) || !UUID.test(itemId)) return <NotAvailable />;
  const supabase = await supabaseServer();
  // RLS: another clinic's item returns nothing, exactly like a missing one.
  const { data: item } = await supabase
    .from('item_details')
    .select('*')
    .eq('id', itemId)
    .eq('clinic_id', clinic.id)
    .maybeSingle();
  if (!item) return <NotAvailable />;
  const clock = await clinicClock(clinic.id);
  const [data, codes, lots, pending] = await Promise.all([
    loadItemFormData(clinic.id, itemId),
    supabase.from('item_barcodes').select('barcode').eq('item_id', itemId).order('barcode'),
    supabase.from('stock_lots').select('id').eq('item_id', itemId).limit(1),
    loadPendingSwitch(itemId, clock.timeZone),
  ]);
  if (!data || codes.error) {
    return (
      <>
        <h1 tabIndex={-1}>{P.editItem}</h1>
        <Banner kind="error" title={P.loadFailed} />
      </>
    );
  }
  const it = item as ItemDetail;
  const barcodes = (codes.data ?? []).map((c: { barcode: string }) => c.barcode);
  const label = itemLabel({
    name: it.name,
    product_group: it.product_group,
    strength: it.strength,
    dosage_form: it.dosage_form,
  });
  const hasLots = (lots.data ?? []).length > 0;
  return (
    <ItemForm
      {...data}
      itemId={itemId}
      initial={itemToForm(it, barcodes)}
      savedLabel={label}
      hasRecords={it.has_records}
      hasLots={hasLots}
      pending={pending}
      today={clock.today}
      switchItem={{
        id: itemId,
        label,
        group: it.product_group,
        ndc: it.ndc,
        strength: it.strength,
        dosage_form: it.dosage_form,
        schedule: it.schedule,
        units_per_container: it.units_per_container,
        hasLots,
      }}
      backHref={`/app/inventory/${itemId}`}
    />
  );
}
