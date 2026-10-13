'use client';

/** S7's dialogs, shared by Clinic settings (Manage IM) and the clinic switcher (Add clinic). PVS-027. */
import { P, ROLE_LABELS, roleGroupChoices, type Role } from '@pvs/shared';
import { useEffect, useRef, useState } from 'react';
import type { ActionState } from '@/app/app/(shell)/users/actions';
import { addClinic, manageIm } from '@/app/app/(shell)/settings/clinicActions';
import { ADD_CLINIC_FIELD_ORDER, ClinicFields } from './ClinicFields';
import { CancelButton } from './Dialog';
import { ErrorSummary, SelectField, SubmitButton, useFormAction } from './forms';
import { RoleChangeConfirmation } from './RoleChangeConfirmation';
import { RoleRadioGroup } from './RoleRadioGroup';
import { Banner } from './ui';

export interface ClinicAccount {
  for_clinic_id: string;
  id: string;
  name: string;
  role: Role;
  status: 'active' | 'deactivated';
}

export function AddClinicForm({
  onDone,
  onCancel,
}: {
  onDone: (m: string) => void;
  onCancel: () => void;
}) {
  const [state, onSubmit, pending] = useFormAction<ActionState>(addClinic, {});
  useEffect(() => {
    if (state.done && state.success) onDone(state.success);
  }, [state, onDone]);
  const errors = state.errors ?? {};
  return (
    <form onSubmit={onSubmit} className="form-stack" noValidate>
      <ErrorSummary errors={errors} order={ADD_CLINIC_FIELD_ORDER} />
      {state.banner ? <Banner kind="error" title={state.banner} /> : null}
      <ClinicFields errors={errors} addMode />
      <p className="font-small">{P.addClinicLine}</p>
      <div className="dialog-actions">
        <SubmitButton pending={pending}>{P.addClinic}</SubmitButton>
        <CancelButton onClick={onCancel} />
      </div>
    </form>
  );
}

export function ManageImForm({
  clinic,
  im,
  candidates,
  onDone,
  onCancel,
}: {
  clinic: { id: string; name: string };
  im: ClinicAccount | undefined;
  candidates: ClinicAccount[];
  onDone: (m: string) => void;
  onCancel: () => void;
}) {
  const [state, onSubmit, pending] = useFormAction<ActionState>(manageIm, {});
  const [role, setRole] = useState<Role | null>(null);
  const [missing, setMissing] = useState(0);
  const [confirm, setConfirm] = useState(false);
  const saveRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (state.done && state.success) onDone(state.success);
  }, [state, onDone]);
  // §4.8: when the IM changed under the dialog, it reloads as Assign or Remove, whichever now
  // applies, keeping the refusal banner.
  const imId = im?.id;
  const [seenIm, setSeenIm] = useState(imId);
  if (seenIm !== imId) {
    setSeenIm(imId);
    setConfirm(false);
    setRole(null);
  }
  const errors = state.errors ?? {};
  const accountOptions = candidates.map((a) => ({
    value: a.id,
    label: `${a.name} · ${ROLE_LABELS[a.role]} · ${a.status === 'active' ? P.active : P.deactivated}`,
  }));

  if (!im) {
    // No active IM: LAYOUT-009's Assign, unchanged (§4.15).
    return (
      <form onSubmit={onSubmit} className="form-stack" noValidate>
        <ErrorSummary errors={errors} order={['new_im']} />
        {state.banner ? <Banner kind="error" title={state.banner} /> : null}
        <input type="hidden" name="clinic_id" value={clinic.id} />
        <input type="hidden" name="clinic_name" value={clinic.name} />
        <input type="hidden" name="mode" value="assign" />
        <Banner kind="info" title={P.noImLine} />
        {candidates.length ? (
          <>
            <SelectField
              name="new_im"
              label={P.assignIm}
              placeholder={P.chooseAccount}
              options={accountOptions}
              error={errors.new_im}
            />
            <p className="font-small muted">{P.imVetNote}</p>
          </>
        ) : (
          <p>{P.noOtherAccounts}</p>
        )}
        <p className="font-small muted">{P.auditNoteAccount}</p>
        <div className="dialog-actions">
          {candidates.length ? <SubmitButton pending={pending}>{P.save}</SubmitButton> : null}
          <CancelButton onClick={onCancel} />
        </div>
      </form>
    );
  }

  // An active IM: Assign is hidden with its reason; Remove is a role change of the current IM,
  // confirmed by §4.4's dialog. Nothing is preselected; Save isn't aria-disabled (house rule).
  const groupError =
    (missing > 0 && !role) || errors.outgoing_role ? P.chooseNewRoleFor(im.name) : undefined;
  return (
    <form
      onSubmit={(e) => {
        if (!role) {
          e.preventDefault();
          setMissing((n) => n + 1);
          return;
        }
        if (!confirm) {
          e.preventDefault();
          setConfirm(true);
          return;
        }
        onSubmit(e);
      }}
      className="form-stack"
      noValidate
    >
      <ErrorSummary
        errors={groupError ? { outgoing_role: groupError } : {}}
        order={['outgoing_role']}
        focusKey={missing + (state.stamp ?? 0)}
      />
      {state.banner && !confirm ? <Banner kind="error" title={state.banner} /> : null}
      <input type="hidden" name="clinic_id" value={clinic.id} />
      <input type="hidden" name="clinic_name" value={clinic.name} />
      <input type="hidden" name="mode" value="remove" />
      <input type="hidden" name="expected_im" value={im.id} />
      <input type="hidden" name="im_name" value={im.name} />
      <div>
        <p className="label">{P.currentImLabel}</p>
        <p>{im.name}</p>
      </div>
      <p className="font-small muted">{P.reassignBeforeAssigning(im.name)}</p>
      <hr className="divider" />
      <h3 className="subhead">{P.removeAsIm}</h3>
      <RoleRadioGroup
        name="outgoing_role"
        label={P.newRoleFor(im.name)}
        choices={roleGroupChoices({ viewer: 'owner', purpose: 's7_remove', activeImId: im.id })}
        value={role}
        onChange={setRole}
        error={groupError}
        disabled={pending}
        fieldId="field-outgoing_role"
      />
      {role === 'veterinarian' ? <p className="font-small muted">{P.vetFixedAtYes}</p> : null}
      <p className="font-small">{P.noImUntilAssigned(clinic.name)}</p>
      <p className="font-small muted">{P.auditNoteAccount}</p>
      <RoleChangeConfirmation
        open={confirm}
        name={im.name}
        newRole={role}
        clinicName={clinic.name}
        banner={confirm ? state.banner : undefined}
        pending={pending}
        onCancel={() => {
          setConfirm(false);
          window.setTimeout(
            () => saveRef.current?.querySelector<HTMLElement>('button[type=submit]')?.focus(),
            0,
          );
        }}
      />
      <div className="dialog-actions" ref={saveRef}>
        <SubmitButton pending={pending}>{P.save}</SubmitButton>
        <CancelButton onClick={onCancel} />
      </div>
    </form>
  );
}
