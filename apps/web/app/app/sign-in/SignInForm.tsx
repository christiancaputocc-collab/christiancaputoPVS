'use client';

import { P } from '@pvs/shared';
import Link from 'next/link';
import { useEffect, useRef } from 'react';
import {
  ErrorSummary,
  PasswordField,
  SubmitButton,
  TextField,
  useFormAction,
} from '@/components/forms';
import { Banner, Logo, PawAccent } from '@/components/ui';
import { signIn, type FormState } from '../auth-actions';

export function SignInForm({ signedOut }: { signedOut: boolean }) {
  const [state, onSubmit, pending] = useFormAction<FormState>(signIn, {});
  const bannerRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (state.banner) bannerRef.current?.querySelector<HTMLElement>('[role=alert]')?.focus();
  }, [state]);
  return (
    <main className="noshell">
      <PawAccent />
      <div className="noshell-card">
        <Logo file="pvs-logo-stacked.svg" className="logo-stacked" />
        <h1>{P.signInTitle}</h1>
        {signedOut && !state.banner && !state.errors ? (
          <Banner kind="info" title={P.signedOut} />
        ) : null}
        <div ref={bannerRef}>
          {state.banner ? <Banner kind="error" title={state.banner} focus /> : null}
        </div>
        <ErrorSummary errors={state.errors ?? {}} order={['email', 'password']} />
        <form onSubmit={onSubmit} className="form-stack" noValidate>
          <TextField
            name="email"
            label={P.email}
            type="email"
            autoComplete="username"
            defaultValue={state.values?.email}
            error={state.errors?.email}
            key={`email-${state.values?.email ?? ''}`}
          />
          {/* The password is cleared after a refusal; the email is kept (S1.4). */}
          <PasswordField
            name="password"
            label={P.password}
            autoComplete="current-password"
            error={state.errors?.password}
            key={JSON.stringify(state)}
          />
          <div className="primary-gap">
            <SubmitButton pending={pending} full>
              {P.signInButton}
            </SubmitButton>
          </div>
          <Link href="/app/forgot-password" className="btn btn-tertiary">
            {P.forgotPassword}
          </Link>
        </form>
      </div>
    </main>
  );
}
