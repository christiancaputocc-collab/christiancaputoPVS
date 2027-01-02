import { landingPath } from '@pvs/shared';
import { redirect } from 'next/navigation';
import { loadSession } from '@/lib/session';
import { ChangeForm } from './ChangeForm';

/** S1b. No shell, no skip. Anyone not on a temporary password is sent on (G1). */
export default async function ChangePasswordPage() {
  const session = await loadSession();
  if (!session.must_change_password) redirect(landingPath(session.role));
  return <ChangeForm email={session.email} />;
}
