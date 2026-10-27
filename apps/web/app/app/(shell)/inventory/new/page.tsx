import { EMPTY_ITEM_FORM, isAdminRole, P } from '@pvs/shared';
import { ItemForm } from '@/components/ItemForm';
import { NotAvailable } from '@/components/NotAvailable';
import { Banner } from '@/components/ui';
import { loadItemFormData } from '@/lib/itemData';
import { requireShell } from '@/lib/session';

/** PVS-028a Add item: IM and Owner only. A thin route; the screen is `ItemForm`. */
export default async function AddItemPage() {
  const { clinic, role } = await requireShell();
  if (!isAdminRole(role)) return <NotAvailable />;
  const data = await loadItemFormData(clinic.id);
  if (!data) {
    return (
      <>
        <h1 tabIndex={-1}>{P.addItem}</h1>
        <Banner kind="error" title={P.loadFailed} />
      </>
    );
  }
  return <ItemForm {...data} initial={EMPTY_ITEM_FORM} backHref="/app/inventory" />;
}
