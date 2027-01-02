import { landingPath, P } from '@pvs/shared';
import { redirect } from 'next/navigation';
import { AccountMenu, AppBar, ClinicRows } from '@/components/AppShell';
import { loadSession } from '@/lib/session';

/** S2 after every sign-in (F16): Owner with 2+ clinics only; nothing pre-selected (A25). */
export default async function ChooseClinicPage() {
  const session = await loadSession();
  if (session.must_change_password) redirect('/app/change-password');
  if (session.role !== 'owner' || session.clinics.length < 2) redirect(landingPath(session.role));
  return (
    <>
      <AppBar>
        <span className="appbar-spacer" />
        {/* PVS-027: Account settings needs a chosen clinic (its Clinic line), so S2 shows Sign out only. */}
        <AccountMenu name={session.name} role={session.role} accountSettings={false} />
      </AppBar>
      <main id="main" className="content">
        <div className="content-inner" style={{ maxWidth: 'var(--layout-dialog-max)' }}>
          <h1>{P.chooseClinicTitle}</h1>
          <ClinicRows clinics={session.clinics} />
        </div>
      </main>
    </>
  );
}
