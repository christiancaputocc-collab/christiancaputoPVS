import { isAdminRole, P } from '@pvs/shared';
import { AuditHistory, type AuditLine } from '@/components/History';
import { NotAvailable } from '@/components/NotAvailable';
import { Banner } from '@/components/ui';
import { requireShell } from '@/lib/session';
import { supabaseServer } from '@/lib/supabase/server';
import { UsersClient, type AccountRow } from './UsersClient';

const PAGE = 25;

export default async function UsersPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const sp = await searchParams;
  const { clinic, role, session } = await requireShell();
  if (!isAdminRole(role)) return <NotAvailable />;
  const supabase = await supabaseServer();
  const limit = Math.max(PAGE, Number(sp.history ?? PAGE) || PAGE);
  const [acc, hist, cl] = await Promise.all([
    supabase.from('clinic_accounts').select('*').eq('for_clinic_id', clinic.id),
    supabase
      .from('audit_log')
      .select('*')
      .eq('clinic_id', clinic.id)
      .eq('category', 'account')
      .order('recorded_at', { ascending: false })
      .order('id', { ascending: false })
      .limit(limit + 1),
    supabase.from('clinics').select('time_zone').eq('id', clinic.id).single(),
  ]);
  if (acc.error || hist.error || cl.error) {
    return (
      <>
        <h1 tabIndex={-1}>{P.usersTitle}</h1>
        <Banner kind="error" title={P.loadFailed} />
      </>
    );
  }
  const order = (r: AccountRow) =>
    r.role === 'owner' ? 0 : r.role === 'inventory_manager' ? 1 : 2;
  const accounts = ((acc.data ?? []) as AccountRow[]).sort(
    (a, b) => order(a) - order(b) || a.name.localeCompare(b.name),
  );
  const lines = (hist.data ?? []) as AuditLine[];
  const more = lines.length > limit ? `/app/users?history=${limit + PAGE}` : null;
  return (
    <UsersClient
      accounts={accounts}
      viewerRole={role}
      viewerName={session.name}
      viewerId={session.id}
      clinicName={clinic.name}
      timeZone={cl.data.time_zone}
    >
      <AuditHistory
        lines={lines.slice(0, limit)}
        timeZone={cl.data.time_zone}
        title={P.accountHistory}
        more={more}
      />
    </UsersClient>
  );
}
