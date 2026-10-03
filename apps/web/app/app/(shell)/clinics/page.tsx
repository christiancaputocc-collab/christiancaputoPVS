import { P } from '@pvs/shared';
import { NotAvailable } from '@/components/NotAvailable';
import { Banner } from '@/components/ui';
import { requireShell } from '@/lib/session';
import { supabaseServer } from '@/lib/supabase/server';
import { ClinicsClient, type ClinicRow, type ClinicAccount } from './ClinicsClient';

export default async function ClinicsPage() {
  const { role, session } = await requireShell();
  if (role !== 'owner') return <NotAvailable />;
  const supabase = await supabaseServer();
  const [c, a] = await Promise.all([
    supabase
      .from('clinics')
      .select('id, name, address, notify_low_stock, notify_expiring')
      .eq('owner_id', session.id)
      .order('name'),
    supabase
      .from('clinic_accounts')
      .select('for_clinic_id, id, name, role, status')
      .neq('id', session.id)
      .order('name'),
  ]);
  if (c.error || a.error) {
    return (
      <>
        <h1 tabIndex={-1}>{P.clinicsTitle}</h1>
        <Banner kind="error" title={P.loadFailed} />
      </>
    );
  }
  return (
    <ClinicsClient
      clinics={(c.data ?? []) as ClinicRow[]}
      accounts={(a.data ?? []) as ClinicAccount[]}
    />
  );
}
