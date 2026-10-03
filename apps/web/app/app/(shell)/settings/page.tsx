import { isAdminRole, P } from '@pvs/shared';
import { AuditHistory, type AuditLine } from '@/components/History';
import { NotAvailable } from '@/components/NotAvailable';
import { Banner } from '@/components/ui';
import { requireShell } from '@/lib/session';
import { supabaseServer } from '@/lib/supabase/server';
import { SettingsClient, type ClinicRecord, type DrugEntry } from './SettingsClient';

const PAGE = 25;

export default async function SettingsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const sp = await searchParams;
  const { clinic, role } = await requireShell();
  if (!isAdminRole(role)) return <NotAvailable />;
  const supabase = await supabaseServer();
  const limit = Math.max(PAGE, Number(sp.history ?? PAGE) || PAGE);
  const [c, d, h] = await Promise.all([
    supabase
      .from('clinics')
      .select('id, name, address, dea_number, warning_window_days, time_zone')
      .eq('id', clinic.id)
      .single(),
    supabase
      .from('clinic_controlled_drugs')
      .select('*')
      .eq('clinic_id', clinic.id)
      .order('added_at', { ascending: true }),
    supabase
      .from('audit_log')
      .select('*')
      .eq('clinic_id', clinic.id)
      .eq('category', 'settings')
      .order('recorded_at', { ascending: false })
      .order('id', { ascending: false })
      .limit(limit + 1),
  ]);
  if (c.error || d.error || h.error) {
    return (
      <>
        <h1 tabIndex={-1}>{P.settingsTitle}</h1>
        <Banner kind="error" title={P.loadFailed} />
      </>
    );
  }
  const lines = (h.data ?? []) as AuditLine[];
  return (
    <SettingsClient
      clinic={c.data as ClinicRecord}
      drugs={(d.data ?? []) as DrugEntry[]}
      timeZone={c.data.time_zone}
    >
      <AuditHistory
        lines={lines.slice(0, limit)}
        timeZone={c.data.time_zone}
        title={P.settingsHistory}
        more={lines.length > limit ? `/app/settings?history=${limit + PAGE}` : null}
      />
    </SettingsClient>
  );
}
