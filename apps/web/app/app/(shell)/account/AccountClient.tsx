'use client';

import { P, ROLE_LABELS, type Role } from '@pvs/shared';
import { useEffect, useRef, useState } from 'react';
import { signOutOtherDevices, type FormState } from '@/app/app/auth-actions';
import { CancelButton, Dialog } from '@/components/Dialog';
import { SubmitButton, useFormAction } from '@/components/forms';
import { OwnPasswordForm } from '@/components/OwnPasswordForm';
import { Banner, Icon } from '@/components/ui';

export function AccountClient({
  name,
  email,
  role,
  clinicName,
}: {
  name: string;
  email: string;
  role: Role;
  clinicName: string;
}) {
  // The password form is remounted after a save or Cancel, so its fields and errors clear.
  const [round, setRound] = useState(0);
  const [saved, setSaved] = useState(false);
  const passwordHeading = useRef<HTMLHeadingElement>(null);
  return (
    <>
      <h1 tabIndex={-1}>{P.accountSettings}</h1>
      <div className="settings-stack">
        <section className="card card-padded settings-card" aria-labelledby="h-details">
          <div className="settings-card-head">
            <div>
              <h2 id="h-details">{P.yourDetails}</h2>
              {/* AS4 / AS5; the Owner sees no help line (owner answer 7). */}
              {role === 'owner' ? null : (
                <p className="settings-desc">
                  {role === 'inventory_manager'
                    ? P.accountDetailsHelpIm
                    : P.accountDetailsHelpStaff}
                </p>
              )}
            </div>
          </div>
          <dl className="settings-details">
            <dt>{P.name}</dt>
            <dd>{name}</dd>
            <dt>{P.loginEmail}</dt>
            <dd>{email}</dd>
            <dt>{P.role}</dt>
            <dd>{ROLE_LABELS[role]}</dd>
            <dt>{P.clinic}</dt>
            <dd>{clinicName}</dd>
          </dl>
        </section>
        <section className="card card-padded settings-card" aria-labelledby="h-password">
          <div className="settings-card-head">
            <div>
              <h2 id="h-password" ref={passwordHeading} tabIndex={-1}>
                {P.changePassword}
              </h2>
            </div>
          </div>
          {/* AS8: inside the card; focus moves to it. */}
          {saved ? (
            <Banner kind="success" title={P.passwordSavedBanner} focus>
              {P.passwordChangedOtherDevices}
            </Banner>
          ) : null}
          <OwnPasswordForm
            key={round}
            onSaving={() => setSaved(false)}
            onDone={() => {
              setRound((r) => r + 1);
              setSaved(true);
            }}
            onCancel={() => {
              setSaved(false);
              setRound((r) => r + 1);
              passwordHeading.current?.focus();
            }}
          />
        </section>
        <OtherDevicesCard />
      </div>
    </>
  );
}

/** Sign out other devices: a confirmation, then this device stays signed in (server-enforced). */
function OtherDevicesCard() {
  const [open, setOpen] = useState(false);
  const [done, setDone] = useState(false);
  const [round, setRound] = useState(0);
  const buttonRef = useRef<HTMLButtonElement>(null);
  return (
    <section className="card card-padded settings-card" aria-labelledby="h-devices">
      <div className="settings-card-head">
        <div>
          <h2 id="h-devices">{P.otherDevicesTitle}</h2>
          <p className="settings-desc">{P.signOutOthersHelp}</p>
        </div>
      </div>
      {done ? <Banner kind="success" title={P.passwordChangedOtherDevices} focus /> : null}
      <div className="settings-card-foot">
        <button
          ref={buttonRef}
          type="button"
          className="btn btn-secondary"
          onClick={() => {
            setDone(false);
            setRound((r) => r + 1);
            setOpen(true);
          }}
        >
          <Icon name="log-out" />
          {P.signOutOthers}
        </button>
      </div>
      <Dialog
        open={open}
        onClose={() => {
          setOpen(false);
          window.setTimeout(() => buttonRef.current?.focus(), 0);
        }}
        title={P.signOutOthersConfirmTitle}
      >
        {open ? (
          <SignOutOthersForm
            key={round}
            onDone={() => {
              setOpen(false);
              setDone(true);
            }}
            onCancel={() => {
              setOpen(false);
              window.setTimeout(() => buttonRef.current?.focus(), 0);
            }}
          />
        ) : null}
      </Dialog>
    </section>
  );
}

function SignOutOthersForm({ onDone, onCancel }: { onDone: () => void; onCancel: () => void }) {
  const [state, onSubmit, pending] = useFormAction<FormState>(signOutOtherDevices, {});
  useEffect(() => {
    if (state.done) onDone();
  }, [state, onDone]);
  return (
    <form onSubmit={onSubmit} className="form-stack" noValidate>
      {state.banner ? <Banner kind="error" title={state.banner} focus /> : null}
      <p>{P.signOutOthersConfirmLine}</p>
      <div className="dialog-actions">
        <CancelButton onClick={onCancel} />
        <SubmitButton pending={pending} busyLabel={P.signingOut}>
          {P.signOutOthersConfirm}
        </SubmitButton>
      </div>
    </form>
  );
}
