'use client';

import { P } from '@pvs/shared';
import Link from 'next/link';
import { ErrorSummary, SubmitButton, TextField, useFormAction } from '@/components/forms';
import { Banner, Icon, PawAccent } from '@/components/ui';
import { requestReset, type FormState } from '../auth-actions';

export default function ForgotPasswordPage() {
  const [state, onSubmit, pending] = useFormAction<FormState>(requestReset, {});
  const back = (
    <Link href="/app/sign-in" className="btn btn-tertiary" style={{ alignSelf: 'flex-start' }}>
      <Icon name="chevron-left" />
      {P.backToSignIn}
    </Link>
  );
  return (
    <main className="noshell">
      <PawAccent />
      <div className="noshell-card">
        {state.done ? (
          <>
            <h1 className="font-h3">{P.linkSentTitle}</h1>
            <Banner kind="info" title={P.linkSent} />
            {back}
          </>
        ) : (
          <>
            {back}
            <h1 className="font-h3">{P.resetTitle}</h1>
            <p className="muted">{P.resetHelp}</p>
            <ErrorSummary errors={state.errors ?? {}} order={['email']} />
            <form onSubmit={onSubmit} className="form-stack" noValidate>
              <TextField
                name="email"
                label={P.email}
                type="email"
                autoComplete="email"
                error={state.errors?.email}
              />
              <div className="primary-gap">
                <SubmitButton pending={pending} full>
                  {P.sendResetLink}
                </SubmitButton>
              </div>
            </form>
          </>
        )}
      </div>
    </main>
  );
}
