import { isAdminRole, P } from '@pvs/shared';
import { redirect } from 'next/navigation';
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
  if (!isAdminRole(role)) {
    const q = sp.saved === 'password' ? '?saved=password' : '';
    redirect(`/app/inventory${q}`);
  }
  const top = await loadTopDispensed(clinic.id);
  return (
    <>
      {sp.saved === 'password' ? <Banner kind="success" title={P.passwordSavedBanner} /> : null}
      <h1 tabIndex={-1}>{P.homeTitle}</h1>
      <TopDispensedCard initial={top} loadError={top == null} />
    </>
  );
}
