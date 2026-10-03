import { P } from '@pvs/shared';
import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { Plain } from '../src/components/Shell';
import { Banner, Body, Button, ErrorSummary, H1, TextField } from '../src/components/ui';
import { supabase } from '../src/lib/supabase';
import { space } from '../src/theme';

/** S1 reset request inside the app. The email's link opens the reset web page (F15); no deep link. */
export default function ForgotPassword() {
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const back = (
    <Button
      kind="tertiary"
      icon="chevron-left"
      label={P.backToSignIn}
      onPress={() => router.replace('/sign-in')}
    />
  );
  if (sent)
    return (
      <Plain>
        <H1>{P.linkSentTitle}</H1>
        <Banner kind="info" title={P.linkSent} />
        <View style={{ alignItems: 'flex-start' }}>{back}</View>
      </Plain>
    );
  return (
    <Plain>
      <View style={{ alignItems: 'flex-start' }}>{back}</View>
      <H1>{P.resetTitle}</H1>
      <Body muted>{P.resetHelp}</Body>
      <ErrorSummary errors={errors} order={['email']} />
      <TextField
        label={P.email}
        value={email}
        onChangeText={setEmail}
        autoCapitalize="none"
        autoComplete="email"
        keyboardType="email-address"
        error={errors.email}
      />
      <View style={{ marginTop: space[2] }}>
        <Button
          label={P.sendResetLink}
          busyLabel={P.sending}
          busy={busy}
          full
          onPress={async () => {
            if (!email.trim()) return setErrors({ email: P.enterEmail });
            setErrors({});
            setBusy(true);
            // The same "link sent" whether or not the email has an account (A7).
            await supabase.auth.resetPasswordForEmail(email.trim());
            setBusy(false);
            setSent(true);
          }}
        />
      </View>
    </Plain>
  );
}
