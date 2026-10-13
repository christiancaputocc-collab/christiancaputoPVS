import { requireShell } from '@/lib/session';
import { AccountClient } from './AccountClient';

/** PVS-027 Account settings (LAYOUT-027 §2 D): every role, their own account only. */
export default async function AccountPage() {
  const { session, clinic, role } = await requireShell();
  return (
    <AccountClient name={session.name} email={session.email} role={role} clinicName={clinic.name} />
  );
}
