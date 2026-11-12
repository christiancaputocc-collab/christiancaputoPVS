import { P } from '@pvs/shared';
import { router } from 'expo-router';
import { ClinicRows, NotAvailable, Screen } from '../src/components/Shell';
import { H1 } from '../src/components/ui';
import { useAuth } from '../src/lib/auth';

/** S2 after every sign-in for an Owner with 2+ clinics (F16): no pre-selection, no skip. */
export default function ChooseClinic() {
  const { me, choose } = useAuth();
  if (me?.role !== 'owner' || me.clinics.length < 2) return <NotAvailable />;
  return (
    <Screen noClinic>
      <H1>{P.chooseClinicTitle}</H1>
      <ClinicRows
        onPick={(id) => {
          choose(id);
          router.replace('/scan-or-type');
        }}
      />
    </Screen>
  );
}
