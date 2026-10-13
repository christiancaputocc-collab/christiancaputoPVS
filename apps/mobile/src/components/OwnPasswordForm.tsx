import {
  checkConfirm,
  checkExistingPassword,
  checkNewPassword,
  interpretOwnPasswordResult,
  P,
} from '@pvs/shared';
import { useState } from 'react';
import { View } from 'react-native';
import { supabase } from '../lib/supabase';
import { space } from '../theme';
import { Banner, Body, Button, ErrorSummary, PasswordField } from './ui';

/**
 * Change your password: Current, New, Confirm (COPY-023b A1–A19). PVS-027 (LAYOUT-027 §2 D): inline
 * on Account settings (it was a sheet). Client checks first; only the server checks the current
 * password, compares old with new, counts wrong tries and signs the other devices out. Cancel
 * clears the fields.
 */
export function OwnPasswordForm() {
  const [saved, setSaved] = useState(false);
  const [current, setCurrent] = useState('');
  const [pw, setPw] = useState('');
  const [confirm, setConfirm] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [banner, setBanner] = useState(false);
  const [busy, setBusy] = useState(false);
  const close = () => {
    setCurrent('');
    setPw('');
    setConfirm('');
    setErrors({});
    setBanner(false);
    setSaved(false);
  };
  const submit = async () => {
    if (busy) return;
    const e: Record<string, string> = {};
    // Current: empty (A7) → characters (B2). New: COPY-023b §2 order. Confirm: empty → mismatch.
    if (!current) e.current = P.current_empty;
    else {
      const c = checkExistingPassword(current);
      if (c) e.current = P[c];
    }
    const p1 = checkNewPassword(pw);
    if (p1) e.password = P[p1];
    const p2 = checkConfirm(pw, confirm);
    if (p2) e.confirm = P[p2];
    setErrors(e);
    setBanner(false);
    setSaved(false);
    if (Object.keys(e).length) return;
    setBusy(true);
    const { data, error } = await supabase.rpc('change_own_password', {
      p_current_password: current,
      p_new_password: pw,
    });
    setBusy(false);
    // Only the explicit success result is a save; empty, null or unknown shows the general error.
    const outcome = interpretOwnPasswordResult(data, error);
    if (outcome.kind === 'field') {
      setErrors({ [outcome.field]: outcome.message });
      return;
    }
    if (outcome.kind === 'general') {
      setBanner(true);
      return;
    }
    // A18 + A19: this device stays signed in; the others were signed out by the server.
    close();
    setSaved(true);
  };
  return (
    <View style={{ gap: space[4] }}>
      {/* COPY-027 AS8: in the card. */}
      {saved ? (
        <Banner kind="success" title={P.passwordSavedBanner}>
          <Body small>{P.passwordChangedOtherDevices}</Body>
        </Banner>
      ) : null}
      <ErrorSummary errors={errors} order={['current', 'password', 'confirm']} />
      {banner ? <Banner kind="error" title={P.serverRefusal} /> : null}
      <PasswordField
        label={P.currentPassword}
        value={current}
        onChangeText={setCurrent}
        error={errors.current}
        autoComplete="password"
      />
      <PasswordField
        label={P.newPassword}
        help={P.helpOwnPassword}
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
        <Button label={P.savePassword} busyLabel={P.saving} onPress={submit} busy={busy} full />
        <Button kind="secondary" label={P.cancel} onPress={close} full />
      </View>
    </View>
  );
}
