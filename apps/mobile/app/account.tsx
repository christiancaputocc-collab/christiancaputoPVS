import { P, ROLE_LABELS, signedOutOthers } from '@pvs/shared';
import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { OwnPasswordForm } from '../src/components/OwnPasswordForm';
import { Screen, Sheet } from '../src/components/Shell';
import { Banner, Body, Button, Card, H1, H2 } from '../src/components/ui';
import { useAuth } from '../src/lib/auth';
import { supabase } from '../src/lib/supabase';
import { space } from '../src/theme';

/** PVS-027 Account settings (LAYOUT-027 §2 D): details, Change password, Sign out other devices. */
export default function AccountScreen() {
  const { me, clinic } = useAuth();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [done, setDone] = useState(false);
  if (!me) return null;
  const detail = (label: string, value: string) => (
    <View style={{ gap: space[1] }}>
      <Body small strong>
        {label}
      </Body>
      <Body>{value}</Body>
    </View>
  );
  const signOutOthers = async () => {
    if (busy) return;
    setBusy(true);
    setFailed(false);
    const { data, error } = await supabase.rpc('sign_out_other_devices');
    setBusy(false);
    if (!signedOutOthers(data, error)) {
      setFailed(true);
      return;
    }
    setConfirming(false);
    setDone(true);
  };
  return (
    <Screen
      back={{
        label: P.backToInventory,
        onPress: () => (router.canGoBack() ? router.back() : router.replace('/inventory')),
      }}
    >
      <H1>{P.accountSettings}</H1>
      <Card style={{ gap: space[4] }}>
        <H2>{P.yourDetails}</H2>
        {/* AS4 / AS5; the Owner sees no help line (owner answer 7). */}
        {me.role === 'owner' ? null : (
          <Body small muted>
            {me.role === 'inventory_manager' ? P.accountDetailsHelpIm : P.accountDetailsHelpStaff}
          </Body>
        )}
        {detail(P.name, me.name)}
        {detail(P.loginEmail, me.email)}
        {detail(P.role, ROLE_LABELS[me.role])}
        {clinic ? detail(P.clinic, clinic.name) : null}
      </Card>
      <Card style={{ gap: space[4] }}>
        <H2>{P.changePassword}</H2>
        <OwnPasswordForm />
      </Card>
      <Card style={{ gap: space[4] }}>
        <H2>{P.otherDevicesTitle}</H2>
        <Body small muted>
          {P.signOutOthersHelp}
        </Body>
        {done ? <Banner kind="success" title={P.passwordChangedOtherDevices} /> : null}
        {/* COPY-027 fit concern 1: no icon on the phone (173 px with one is over the 166 px rule). */}
        <Button
          kind="secondary"
          label={P.signOutOthers}
          full
          onPress={() => {
            setDone(false);
            setFailed(false);
            setConfirming(true);
          }}
        />
      </Card>
      <Sheet
        visible={confirming}
        onClose={() => setConfirming(false)}
        title={P.signOutOthersConfirmTitle}
        hasInputs={false}
      >
        {failed ? <Banner kind="error" title={P.serverRefusal} /> : null}
        <Body>{P.signOutOthersConfirmLine}</Body>
        <Button
          label={P.signOutOthersConfirm}
          busyLabel={P.signingOut}
          busy={busy}
          onPress={signOutOthers}
          full
        />
        <Button kind="secondary" label={P.cancel} onPress={() => setConfirming(false)} full />
      </Sheet>
    </Screen>
  );
}
