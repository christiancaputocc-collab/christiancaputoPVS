'use client';

import { OUTGOING_IM_ROLES, P, ROLE_LABELS, type Role } from '@pvs/shared';
import { useEffect, useState, useTransition } from 'react';
import { ADD_CLINIC_FIELD_ORDER, ClinicFields } from '@/components/ClinicFields';
import { CancelButton, Dialog } from '@/components/Dialog';
import { ErrorSummary, SelectField, SubmitButton, Toggle, useFormAction } from '@/components/forms';
import { Badge, Banner, Icon } from '@/components/ui';
import type { ActionState } from '../users/actions';
import { addClinic, manageIm, setNotification } from './actions';

export interface ClinicRow {
  id: string;
  name: string;
  address: string;
  notify_low_stock: boolean;
  notify_expiring: boolean;
}
export interface ClinicAccount {
  for_clinic_id: string;
  id: string;
  name: string;
  role: Role;
  status: 'active' | 'deactivated';
}

type Msg = { kind: 'success' | 'error'; text: string } | null;

export function ClinicsClient({
  clinics,
  accounts,
}: {
  clinics: ClinicRow[];
  accounts: ClinicAccount[];
}) {
  const [msg, setMsg] = useState<Msg>(null);
  const [adding, setAdding] = useState(false);
  const [managing, setManaging] = useState<ClinicRow | null>(null);
  const imOf = (clinicId: string) =>
    accounts.find((a) => a.for_clinic_id === clinicId && a.role === 'inventory_manager');
  return (
    <>
      <div className="page-head">
        <h1 tabIndex={-1}>{P.clinicsTitle}</h1>
        <button type="button" className="btn btn-primary" onClick={() => setAdding(true)}>
          <Icon name="plus" />
          {P.addClinic}
        </button>
      </div>
      {msg ? <Banner kind={msg.kind} title={msg.text} focus /> : null}
      <div className="table-container responsive">
        <table className="data rows-clinics">
          <thead>
            <tr>
              <th scope="col">{P.col.clinicName}</th>
              <th scope="col">{P.col.address}</th>
              <th scope="col">{P.col.inventoryManager}</th>
              <th scope="col">{P.col.lowStock}</th>
              <th scope="col">{P.col.expiring}</th>
              <th scope="col">
                <span className="visually-hidden">{P.col.manageIm}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {clinics.map((c) => {
              const im = imOf(c.id);
              return (
                <tr key={c.id}>
                  <th scope="row">{c.name}</th>
                  <td className="pre-line">{c.address}</td>
                  <td>
                    {im ? (
                      im.name
                    ) : (
                      <Badge kind="badge-info" icon="info">
                        {P.noImBadge}
                      </Badge>
                    )}
                  </td>
                  <td>
                    <NotificationToggle
                      clinic={c}
                      setting="notify_low_stock"
                      initial={c.notify_low_stock}
                      onMessage={setMsg}
                    />
                  </td>
                  <td>
                    <NotificationToggle
                      clinic={c}
                      setting="notify_expiring"
                      initial={c.notify_expiring}
                      onMessage={setMsg}
                    />
                  </td>
                  <td>
                    <button
                      type="button"
                      className="btn btn-secondary"
                      onClick={() => setManaging(c)}
                      aria-label={`${P.col.manageIm}: ${c.name}`}
                    >
                      {P.col.manageIm}
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {/* compact (under 48rem): the table becomes stacked cards (G2). */}
      <ul className="card-list" style={{ listStyle: 'none', margin: 0, padding: 0 }}>
        {clinics.map((c) => {
          const im = imOf(c.id);
          return (
            <li key={c.id} className="card card-padded form-stack">
              <p className="font-small-600">{c.name}</p>
              <p className="muted pre-line">{c.address}</p>
              <div>
                <span className="label">{P.col.inventoryManager}</span>
                <div>
                  {im ? (
                    im.name
                  ) : (
                    <Badge kind="badge-info" icon="info">
                      {P.noImBadge}
                    </Badge>
                  )}
                </div>
              </div>
              <div>
                <span className="label">{P.col.lowStock}</span>
                <div>
                  <NotificationToggle
                    clinic={c}
                    setting="notify_low_stock"
                    initial={c.notify_low_stock}
                    onMessage={setMsg}
                  />
                </div>
              </div>
              <div>
                <span className="label">{P.col.expiring}</span>
                <div>
                  <NotificationToggle
                    clinic={c}
                    setting="notify_expiring"
                    initial={c.notify_expiring}
                    onMessage={setMsg}
                  />
                </div>
              </div>
              <div>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setManaging(c)}
                  aria-label={`${P.col.manageIm}: ${c.name}`}
                >
                  {P.col.manageIm}
                </button>
              </div>
            </li>
          );
        })}
      </ul>
      <p className="font-small muted">{P.notificationsHelp}</p>
      <Dialog open={adding} onClose={() => setAdding(false)} title={P.addClinic}>
        {adding ? (
          <AddClinicForm
            onDone={(m) => {
              setAdding(false);
              setMsg({ kind: 'success', text: m });
            }}
            onCancel={() => setAdding(false)}
          />
        ) : null}
      </Dialog>
      <Dialog
        open={!!managing}
        onClose={() => setManaging(null)}
        title={managing ? P.manageImTitle(managing.name) : ''}
      >
        {managing ? (
          <ManageImForm
            clinic={managing}
            im={imOf(managing.id)}
            candidates={accounts.filter(
              (a) =>
                a.for_clinic_id === managing.id &&
                a.status === 'active' &&
                a.role !== 'inventory_manager',
            )}
            onDone={(m) => {
              setManaging(null);
              setMsg({ kind: 'success', text: m });
            }}
            onCancel={() => setManaging(null)}
          />
        ) : null}
      </Dialog>
    </>
  );
}

function NotificationToggle({
  clinic,
  setting,
  initial,
  onMessage,
}: {
  clinic: ClinicRow;
  setting: 'notify_low_stock' | 'notify_expiring';
  initial: boolean;
  onMessage: (m: Msg) => void;
}) {
  const [on, setOn] = useState(initial);
  const [busy, start] = useTransition();
  const settingLabel = P.fields[setting] ?? setting;
  const label = P.toggleName(settingLabel, clinic.name);
  return (
    <Toggle
      label={label}
      checked={on}
      busy={busy}
      onChange={(next) => {
        setOn(next);
        start(async () => {
          const r = await setNotification(clinic.id, setting, next);
          if (r.ok)
            onMessage({
              kind: 'success',
              text: P.saved.notification(clinic.name, settingLabel, next ? P.on : P.off),
            });
          else {
            setOn(!next);
            onMessage({ kind: 'error', text: P.serverRefusal });
          }
        });
      }}
    />
  );
}

function AddClinicForm({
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

const roleOptions = (roles: Role[]) => roles.map((r) => ({ value: r, label: ROLE_LABELS[r] }));

function ManageImForm({
  clinic,
  im,
  candidates,
  onDone,
  onCancel,
}: {
  clinic: ClinicRow;
  im: ClinicAccount | undefined;
  candidates: ClinicAccount[];
  onDone: (m: string) => void;
  onCancel: () => void;
}) {
  const [state, onSubmit, pending] = useFormAction<ActionState>(manageIm, {});
  const [mode, setMode] = useState<'assign' | 'replace' | 'remove'>(im ? 'replace' : 'assign');
  useEffect(() => {
    if (state.done && state.success) onDone(state.success);
  }, [state, onDone]);
  const errors = state.errors ?? {};
  const accountOptions = candidates.map((a) => ({
    value: a.id,
    label: `${a.name} · ${ROLE_LABELS[a.role]} · ${a.status === 'active' ? P.active : P.deactivated}`,
  }));
  return (
    <form onSubmit={onSubmit} className="form-stack" noValidate>
      <ErrorSummary errors={errors} order={['new_im', 'outgoing_role']} />
      {state.banner ? <Banner kind="error" title={state.banner} /> : null}
      <input type="hidden" name="clinic_id" value={clinic.id} />
      <input type="hidden" name="clinic_name" value={clinic.name} />
      <input type="hidden" name="mode" value={mode} />
      {!im ? (
        <>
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
        </>
      ) : (
        <>
          <p className="empty-title">{P.currentIm(im.name)}</p>
          <fieldset className="field radio-row">
            <legend className="visually-hidden">{P.currentIm(im.name)}</legend>
            <label className="radio">
              <input
                type="radio"
                name="mode_choice"
                checked={mode === 'replace'}
                onChange={() => setMode('replace')}
              />
              {P.replaceIm}
            </label>
            <label className="radio">
              <input
                type="radio"
                name="mode_choice"
                checked={mode === 'remove'}
                onChange={() => setMode('remove')}
              />
              {P.removeIm}
            </label>
          </fieldset>
          {mode === 'replace' ? (
            candidates.length ? (
              <>
                <SelectField
                  name="new_im"
                  label={P.newIm}
                  placeholder={P.chooseAccount}
                  options={accountOptions}
                  error={errors.new_im}
                />
                <p className="font-small muted">{P.imVetNote}</p>
              </>
            ) : (
              <p>{P.noOtherAccounts}</p>
            )
          ) : (
            <p>{P.clinicWillHaveNoIm}</p>
          )}
          <SelectField
            name="outgoing_role"
            label={P.newRoleFor(im.name)}
            placeholder={P.chooseNewRole}
            options={roleOptions(OUTGOING_IM_ROLES)}
            error={errors.outgoing_role}
          />
        </>
      )}
      <p className="font-small muted">{P.auditNoteAccount}</p>
      <div className="dialog-actions">
        {!im && !candidates.length ? null : <SubmitButton pending={pending}>{P.save}</SubmitButton>}
        <CancelButton onClick={onCancel} />
      </div>
    </form>
  );
}
