'use client';

import { P, ROLE_LABELS, type Role } from '@pvs/shared';
import { useId } from 'react';
import { CancelButton, Dialog } from './Dialog';
import { SubmitButton } from './forms';
import { Banner } from './ui';

/** Lines for the role a person moves into (F11a, F11b, check 66). */
export function newRoleLines(role: Role): string[] {
  if (role === 'veterinarian') return [P.vetFixedAtYes, P.countStartsOff];
  if (role === 'technician_controlled') return [P.countStartsOff];
  return [];
}

/**
 * §4.4: the role-change confirmation, over Manage (or S7 Manage IM). An alertdialog with no
 * input: focus to the title, and Esc, close, Cancel or a backdrop click mean "no change".
 */
export function RoleChangeConfirmation({
  open,
  name,
  newRole,
  clinicName,
  banner,
  pending,
  onCancel,
}: {
  open: boolean;
  name: string;
  newRole: Role | null;
  clinicName: string;
  banner?: string;
  pending: boolean;
  onCancel: () => void;
}) {
  const listId = useId();
  return (
    <Dialog
      open={open}
      onClose={onCancel}
      title={P.roleChangeTitle(name)}
      alert
      closeOnBackdrop
      describedBy={listId}
    >
      {open && newRole ? (
        <div className="form-stack confirm-body">
          {banner ? <Banner kind="error" title={banner} focus /> : null}
          <dl className="confirm-summary">
            <div>
              <dt>{P.currentRole}</dt>
              <dd>{ROLE_LABELS.inventory_manager}</dd>
            </div>
            <div>
              <dt>{P.newRole}</dt>
              <dd>{ROLE_LABELS[newRole]}</dd>
            </div>
          </dl>
          <div>
            <p className="label">{P.whatHappens}</p>
            <ul className="what-happens" id={listId}>
              <li>{P.noImUntilAssigned(clinicName)}</li>
              <li>{P.youHaveImDuties}</li>
              <li>{P.stopsImTasks(name)}</li>
              {newRoleLines(newRole).map((l) => (
                <li key={l}>{l}</li>
              ))}
              <li>{P.imCanThenBeChosen}</li>
            </ul>
          </div>
          <p className="font-small muted">{P.auditNoteAccount}</p>
          <div className="dialog-actions stack-actions">
            <SubmitButton pending={pending}>{P.changeRoleTo(newRole)}</SubmitButton>
            <CancelButton onClick={onCancel} />
          </div>
        </div>
      ) : null}
    </Dialog>
  );
}
