import { isAdminRole, P } from '@pvs/shared';
import { AuditHistory, type AuditLine } from '@/components/History';
import { NotAvailable } from '@/components/NotAvailable';
import { Banner } from '@/components/ui';
import { requireShell } from '@/lib/session';
import { supabaseServer } from '@/lib/supabase/server';
import type { ClinicAccount } from '@/components/ClinicDialogs';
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
  const [c, d, h, a] = await Promise.all([
    supabase
      .from('clinics')
      .select(
        'id, name, address, dea_number, warning_window_days, time_zone, notify_low_stock, notify_expiring',
      )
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
    // PVS-027: the clinic's Inventory manager card, and the Owner's Manage IM choices.
    supabase
      .from('clinic_accounts')
      .select('for_clinic_id, id, name, role, status')
      .eq('for_clinic_id', clinic.id)
      .order('name'),
  ]);
  if (c.error || d.error || h.error || a.error) {
    return (
      <>
        <h1 tabIndex={-1}>{P.settingsTitle}</h1>
        <Banner kind="error" title={P.loadFailed} />
      </>
    );
  }
  const lines = (h.data ?? []) as AuditLine[];
  const accounts = (a.data ?? []) as ClinicAccount[];
  // §4.10 item 1, check 14: the clinic's IM is its ACTIVE IM; a deactivated IM shows "No IM".
  const im = accounts.find((x) => x.role === 'inventory_manager' && x.status === 'active');
  return (
    <SettingsClient
      clinic={c.data as ClinicRecord}
      drugs={(d.data ?? []) as DrugEntry[]}
      timeZone={c.data.time_zone}
      role={role}
      im={im}
      candidates={
        role === 'owner'
          ? accounts.filter((x) => x.status === 'active' && x.role !== 'inventory_manager')
          : []
      }
      historyOpen={sp.history !== undefined}
    >
      <AuditHistory
        lines={lines.slice(0, limit)}
        timeZone={c.data.time_zone}
        title={P.settingsHistory}
        more={lines.length > limit ? `/app/settings?history=${limit + PAGE}` : null}
        headless
      />
    </SettingsClient>
  );
}
