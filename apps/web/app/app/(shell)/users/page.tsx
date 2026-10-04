import { DEFAULT_HISTORY_RANGE, isAdminRole, P } from '@pvs/shared';
import { NotAvailable } from '@/components/NotAvailable';
import { Banner } from '@/components/ui';
import { requireShell } from '@/lib/session';
import { supabaseServer } from '@/lib/supabase/server';
import type { HistoryData } from './actions';
import { AccountHistory } from './AccountHistory';
import { UsersClient, type AccountRow } from './UsersClient';

const PAGE = 25;

export default async function UsersPage() {
  const { clinic, role, session } = await requireShell();
  if (!isAdminRole(role)) return <NotAvailable />;
  const supabase = await supabaseServer();
  // LAYOUT-016: the heading's n is the server's count for the default range, loaded with the page.
  const [acc, hist, cl] = await Promise.all([
    supabase.from('clinic_accounts').select('*').eq('for_clinic_id', clinic.id),
    supabase.rpc('account_history', {
      p_clinic: clinic.id,
      p_range: DEFAULT_HISTORY_RANGE,
      p_limit: PAGE,
    }),
    supabase.from('clinics').select('time_zone').eq('id', clinic.id).single(),
  ]);
  if (acc.error || cl.error) {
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
  return (
    <UsersClient
      accounts={accounts}
      viewerRole={role}
      viewerName={session.name}
      viewerId={session.id}
      clinicName={clinic.name}
      timeZone={cl.data.time_zone}
    >
      {/* Keyed by clinic: a clinic switch starts collapsed with the default range (§1). */}
      <AccountHistory
        key={clinic.id}
        initial={hist.error ? null : (hist.data as HistoryData)}
        timeZone={cl.data.time_zone}
      />
    </UsersClient>
  );
}
