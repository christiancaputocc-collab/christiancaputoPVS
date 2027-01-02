import { isAdminRole, P } from '@pvs/shared';
import { DispenseHomeButton } from '@/components/Dispense';
import { TopDispensedCard } from '@/components/TopDispensed';
import { Banner } from '@/components/ui';
import { requireShell } from '@/lib/session';
import { loadTopDispensed } from '@/lib/usageData';

export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const { clinic, role } = await requireShell();
  const sp = await searchParams;
  const admin = isAdminRole(role);
  const top = admin ? await loadTopDispensed(clinic.id) : null;
  return (
    <>
      {sp.saved === 'password' ? <Banner kind="success" title={P.passwordSavedBanner} /> : null}
      <div className="page-head pv-head">
        <h1 tabIndex={-1}>{P.homeTitle}</h1>
        <div className="pv-actions">
          <DispenseHomeButton role={role} />
        </div>
      </div>
      {admin ? (
        <div className="home-top">
          <TopDispensedCard initial={top} loadError={top == null} />
        </div>
      ) : null}
    </>
  );
}
