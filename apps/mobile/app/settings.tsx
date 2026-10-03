import { P } from '@pvs/shared';
import { DesktopOnly, NotAvailable } from '../src/components/Shell';
import { useAuth } from '../src/lib/auth';

/** Desktop-only screen opened on the phone (G5.4); roles not allowed on desktop get G5.3 (F2). */
export default function SettingsOnPhone() {
  const { me } = useAuth();
  const allowed = me?.role === 'owner' || me?.role === 'inventory_manager';
  return allowed ? <DesktopOnly title={P.settingsTitle} /> : <NotAvailable />;
}
