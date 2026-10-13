'use client';

import { P } from '@pvs/shared';
import { useEffect } from 'react';
import { changeOwnPassword, type FormState } from '@/app/app/auth-actions';
import { CancelButton } from './Dialog';
import { ErrorSummary, PasswordField, SubmitButton, useFormAction } from './forms';
import { Banner } from './ui';

/**
 * PVS-027 (LAYOUT-027 §2 D): Change password, inline on Account settings (it was LAYOUT-023b's
 * dialog). Cancel and Save sit at the bottom right of the card; compact stacks them, Save on top.
 * After a save, or on Cancel, the parent remounts the form (a fresh key) so the fields clear.
 */
export function OwnPasswordForm({
  onSaving,
  onCancel,
  onDone,
}: {
  onSaving: () => void;
  onCancel: () => void;
  onDone: () => void;
}) {
  const [state, onSubmit, pending] = useFormAction<FormState>(changeOwnPassword, {});
  useEffect(() => {
    if (state.done) onDone();
  }, [state, onDone]);
  const errors = state.errors ?? {};
  return (
    <form
      onSubmit={(e) => {
        onSaving();
        onSubmit(e);
      }}
      noValidate
    >
      <div className="form-stack">
        <ErrorSummary errors={errors} order={['current', 'password', 'confirm']} />
        {state.banner ? <Banner kind="error" title={state.banner} focus /> : null}
        <PasswordField
          name="current"
          label={P.currentPassword}
          autoComplete="current-password"
          error={errors.current}
        />
        <PasswordField
          name="password"
          label={P.newPassword}
          help={P.helpOwnPassword}
          autoComplete="new-password"
          error={errors.password}
        />
        <PasswordField
          name="confirm"
          label={P.confirmNewPassword}
          autoComplete="new-password"
          error={errors.confirm}
        />
      </div>
      <div className="settings-card-foot">
        <CancelButton onClick={onCancel} />
        <SubmitButton pending={pending}>{P.savePassword}</SubmitButton>
      </div>
    </form>
  );
}
