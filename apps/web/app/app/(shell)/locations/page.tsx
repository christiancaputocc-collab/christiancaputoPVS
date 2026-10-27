import { isAdminRole, P, type LocationRow } from '@pvs/shared';
import { LocationsScreen } from '@/components/LocationsScreen';
import { NotAvailable } from '@/components/NotAvailable';
import { Banner } from '@/components/ui';
import { requireShell } from '@/lib/session';
import { supabaseServer } from '@/lib/supabase/server';

/** PVS-028a Locations: IM and Owner only (BRIEF-028a L1). A thin route; the screen is a component. */
export default async function LocationsPage() {
  const { clinic, role } = await requireShell();
  if (!isAdminRole(role)) return <NotAvailable />;
  const supabase = await supabaseServer();
  const { data, error } = await supabase
    .from('location_rows')
    .select('*')
    .eq('clinic_id', clinic.id)
    .order('name');
  if (error) {
    return (
      <>
        <h1 tabIndex={-1}>{P.locationsTitle}</h1>
        <Banner kind="error" title={P.loadFailed} />
      </>
    );
  }
  return <LocationsScreen locations={(data ?? []) as LocationRow[]} />;
}
