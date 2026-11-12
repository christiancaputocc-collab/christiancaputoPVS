import { checkConfirm, checkNewPassword, P, pvsCode } from '@pvs/shared';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { BackHandler, Image, View } from 'react-native';
import { Plain } from '../src/components/Shell';
import { Banner, Body, Button, ErrorSummary, H1, PasswordField } from '../src/components/ui';
import { useAuth } from '../src/lib/auth';
import { supabase } from '../src/lib/supabase';
import { layout, space } from '../src/theme';

/** S1b: the forced first-sign-in change. No back, cancel, close, nav or clinic context. */
export default function ChangePassword() {
  const { me, reload, signOut, setToast } = useAuth();
  const [pw, setPw] = useState('');
  const [confirm, setConfirm] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [banner, setBanner] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // Android back leaves only to the OS, never to another app screen.
  useFocusEffect(
    useCallback(() => {
      const sub = BackHandler.addEventListener('hardwareBackPress', () => false);
      return () => sub.remove();
    }, []),
  );
  const submit = async () => {
    const e: Record<string, string> = {};
    const p1 = checkNewPassword(pw);
    if (p1) e.password = P[p1];
    const p2 = checkConfirm(pw, confirm);
    if (p2) e.confirm = P[p2];
    setErrors(e);
    setBanner(null);
    if (Object.keys(e).length) return;
    setBusy(true);
    const { error } = await supabase.rpc('change_temporary_password', { p_new_password: pw });
    setBusy(false);
    if (error) {
      const code = pvsCode(error.message);
      if (code === 'password_same_as_temporary' || code?.startsWith('password_'))
        setErrors({ password: P[code as keyof typeof P] as string });
      // BRIEF-023 R9: a session from before the reset must sign in again.
      else setBanner(code === 'stale_session' ? P.s1bStaleSession : P.serverRefusal);
      return;
    }
    await supabase.auth.refreshSession();
    await reload();
    setToast(P.passwordSavedBanner);
    router.replace('/scan-or-type');
  };
  return (
    <Plain>
      <Image
        source={require('../assets/brand/pvs-mark.png')}
        style={{ width: layout.logoMarkS1bPhone, height: layout.logoMarkS1bPhone }}
        resizeMode="contain"
        accessibilityLabel={P.logoAlt}
      />
      <H1>{P.s1bTitle}</H1>
      <Body muted>{P.s1bIntro}</Body>
      {me ? (
        <Body muted small>
          {P.signedInAs(me.email)}
        </Body>
      ) : null}
      <ErrorSummary errors={errors} order={['password', 'confirm']} />
      {banner ? <Banner kind="error" title={banner} /> : null}
      <PasswordField
        label={P.newPassword}
        help={P.helpS1bPassword}
        value={pw}
        onChangeText={setPw}
        error={errors.password}
        autoComplete="new-password"
      />
      <PasswordField
        label={P.confirmNewPassword}
        value={confirm}
        onChangeText={setConfirm}
        error={errors.confirm}
        autoComplete="new-password"
      />
      <View style={{ gap: space[4], marginTop: space[2] }}>
        <Button label={P.saveAndContinue} onPress={submit} busy={busy} full />
        <Button
          kind="tertiary"
          icon="log-out"
          label={P.signOut}
          onPress={async () => {
            await signOut();
            router.replace('/sign-in');
          }}
        />
      </View>
    </Plain>
  );
}
