'use client';

import { P } from '@pvs/shared';
import { ErrorSummary, PasswordField, SubmitButton, useFormAction } from '@/components/forms';
import { Banner, Icon, Logo } from '@/components/ui';
import { changeTemporaryPassword, signOut, type FormState } from '../auth-actions';

export function ChangeForm({ email }: { email: string }) {
  const [state, onSubmit, pending] = useFormAction<FormState>(changeTemporaryPassword, {});
  return (
    <main className="noshell">
      <div className="noshell-card">
        <Logo file="pvs-logo-horizontal.svg" className="logo-horizontal" />
        <h1 className="font-h3">{P.s1bTitle}</h1>
        <p className="muted">{P.s1bIntro}</p>
        <p className="muted font-small">{P.signedInAs(email)}</p>
        <ErrorSummary errors={state.errors ?? {}} order={['password', 'confirm']} />
        {state.banner ? <Banner kind="error" title={state.banner} /> : null}
        <form onSubmit={onSubmit} className="form-stack" noValidate>
          <PasswordField
            name="password"
            label={P.newPassword}
            help={P.helpS1bPassword}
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
              {P.saveAndContinue}
            </SubmitButton>
          </div>
        </form>
        <form action={signOut}>
          <button type="submit" className="btn btn-tertiary">
            <Icon name="log-out" />
            {P.signOut}
          </button>
        </form>
      </div>
    </main>
  );
}
