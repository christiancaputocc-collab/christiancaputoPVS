'use client';

import { P } from '@pvs/shared';
import Link from 'next/link';
import { ErrorSummary, PasswordField, SubmitButton, useFormAction } from '@/components/forms';
import { Banner, Logo, PawAccent } from '@/components/ui';
import { saveResetPassword, type FormState } from '../auth-actions';

export function ResetForm({ tokenHash, email }: { tokenHash: string; email: string }) {
  const [state, onSubmit, pending] = useFormAction<FormState>(saveResetPassword, {});
  const expired = !tokenHash || state.banner === 'expired';
  return (
    <main className="noshell reset-page">
      {!state.done && !expired ? <PawAccent /> : null}
      <Logo file="pvs-logo-horizontal.svg" className="logo-horizontal" />
      <div className="noshell-card">
        <Logo file="pvs-logo-stacked.svg" className="logo-stacked" />
        {state.done ? (
          <>
            <h1 className="font-h3">{P.passwordSavedTitle}</h1>
            <Banner kind="success" title={P.passwordSavedSignIn}>
              {/* PVS-027 (COPY-027 R1): the reset also signed out the person's other devices. */}
              {P.passwordChangedOtherDevices}
            </Banner>
            <Link href="/app/sign-in" className="btn btn-secondary">
              {P.goToSignIn}
            </Link>
          </>
        ) : expired ? (
          <>
            <h1 className="font-h3">{P.setNewPasswordTitle}</h1>
            <Banner kind="error" title={P.linkNoLongerWorks} focus />
            <Link href="/app/forgot-password" className="btn btn-tertiary">
              {P.sendNewLink}
            </Link>
          </>
        ) : (
          <>
            <h1 className="font-h3">{P.setNewPasswordTitle}</h1>
            {email ? <p className="muted">{P.forAccount(email)}</p> : null}
            <ErrorSummary errors={state.errors ?? {}} order={['password', 'confirm']} />
            {state.banner ? <Banner kind="error" title={state.banner} /> : null}
            <form onSubmit={onSubmit} className="form-stack" noValidate>
              <input type="hidden" name="token_hash" value={tokenHash} />
              <PasswordField
                name="password"
                label={P.newPassword}
                help={P.helpResetPassword}
                autoComplete="new-password"
                error={state.errors?.password}
              />
              <PasswordField
                name="confirm"
                label={P.confirmNewPassword}
                autoComplete="new-password"
                error={state.errors?.confirm}
              />
              <div className="primary-gap">
                <SubmitButton pending={pending} full>
                  {P.savePassword}
                </SubmitButton>
              </div>
            </form>
          </>
        )}
      </div>
    </main>
  );
}
