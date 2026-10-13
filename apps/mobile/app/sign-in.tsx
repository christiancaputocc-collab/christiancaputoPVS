import { checkExistingPassword, P } from '@pvs/shared';
import { router } from 'expo-router';
import { useState } from 'react';
import { Image, View } from 'react-native';
import { Plain } from '../src/components/Shell';
import { Banner, Button, H1, PasswordField, TextField } from '../src/components/ui';
import { useAuth } from '../src/lib/auth';
import { supabase } from '../src/lib/supabase';
import { color, layout, space } from '../src/theme';

export default function SignIn() {
  const { reload } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [refused, setRefused] = useState(false);
  const [busy, setBusy] = useState(false);
  const [pwError, setPwError] = useState<string | undefined>();
  const submit = async () => {
    setRefused(false);
    // COPY-023b B2 (no grandfathering): said at once, without asking Supabase.
    const c = checkExistingPassword(password);
    setPwError(c ? P[c] : undefined);
    if (c) return;
    setBusy(true);
    // One generic refusal for every failure (S1, A30). No length rule at sign-in (A20).
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    if (error || !(await reload())) {
      if (!error) await supabase.auth.signOut();
      setPassword('');
      setRefused(true);
      setBusy(false);
      return;
    }
    setBusy(false);
  };
  return (
    <Plain>
      {/* G8: paw corner accent, teal-200 on the phone, decorative. */}
      <Image
        source={require('../assets/brand/paw-accent.png')}
        style={{
          position: 'absolute',
          top: space[4],
          right: space[4],
          width: layout.pawAccentPhone,
          height: layout.pawAccentPhone,
          tintColor: color['brand-teal-200'],
        }}
        accessibilityElementsHidden
        importantForAccessibility="no"
      />
      <Image
        source={require('../assets/brand/pvs-logo-stacked.png')}
        style={{
          width: layout.logoStackedSignInPhone,
          height: layout.logoStackedSignInPhone,
          alignSelf: 'center',
        }}
        resizeMode="contain"
        accessibilityLabel={P.logoAlt}
      />
      <H1>{P.signInTitle}</H1>
      {refused ? <Banner kind="error" title={P.signInRefused} /> : null}
      <TextField
        label={P.email}
        value={email}
        onChangeText={setEmail}
        autoCapitalize="none"
        autoComplete="email"
        keyboardType="email-address"
        editable={!busy}
      />
      <PasswordField
        label={P.password}
        value={password}
        onChangeText={setPassword}
        autoComplete="password"
        error={pwError}
      />
      <View style={{ gap: space[4], marginTop: space[2] }}>
        <Button label={P.signInButton} busyLabel={P.signingIn} onPress={submit} busy={busy} full />
        <Button
          kind="tertiary"
          label={P.forgotPassword}
          onPress={() => router.push('/forgot-password')}
        />
      </View>
    </Plain>
  );
}
