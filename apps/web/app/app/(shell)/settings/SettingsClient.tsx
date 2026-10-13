'use client';

import { formatDateTimeInZone, P, SCHEDULES, type Role } from '@pvs/shared';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { type ClinicAccount, ManageImForm } from '@/components/ClinicDialogs';
import { ClinicFields, CLINIC_FIELD_ORDER } from '@/components/ClinicFields';
import { CancelButton, Dialog } from '@/components/Dialog';
import {
  ErrorSummary,
  SelectField,
  SubmitButton,
  TextField,
  Toggle,
  useFormAction,
} from '@/components/forms';
import { Badge, Banner, EmptyPanel, Icon, ZeroState } from '@/components/ui';
import type { ActionState } from '../users/actions';
import { addDrug, removeDrug, saveClinicDetails } from './actions';
import { saveNotifications } from './clinicActions';

export interface ClinicRecord {
  id: string;
  name: string;
  address: string;
  dea_number: string;
  warning_window_days: number;
  time_zone: string;
  notify_low_stock: boolean;
  notify_expiring: boolean;
}

export interface DrugEntry {
  id: string;
  drug_name: string;
  schedule: string;
  added_by_name: string;
  added_at: string;
  add_reason: string;
  removed_by_name: string | null;
  removed_at: string | null;
  remove_reason: string | null;
}

type Msg = { kind: 'success' | 'error'; text: string } | null;

/** A section card (LAYOUT-027 §3): heading, optional description and head action, body, foot. */
function SettingsCard({
  id,
  title,
  desc,
  action,
  headingRef,
  children,
}: {
  id: string;
  title: string;
  desc?: string;
  action?: ReactNode;
  headingRef?: React.Ref<HTMLHeadingElement>;
  children: ReactNode;
}) {
  return (
    <section className="card card-padded settings-card" aria-labelledby={id}>
      <div className="settings-card-head">
        <div>
          <h2 id={id} ref={headingRef} tabIndex={-1}>
            {title}
          </h2>
          {desc ? <p className="settings-desc">{desc}</p> : null}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

/** The foot of an editable card: the audit note, then Cancel and Save, bottom right. */
function CardFoot({
  save,
  pending,
  onCancel,
}: {
  save: string;
  pending: boolean;
  onCancel: () => void;
}) {
  return (
    <div className="settings-card-foot">
      <p className="settings-audit">{P.auditNoteSettings}</p>
      <button type="button" className="btn btn-secondary" onClick={onCancel}>
        {P.cancel}
      </button>
      <SubmitButton pending={pending}>{save}</SubmitButton>
    </div>
  );
}

export function SettingsClient({
  clinic,
  drugs,
  timeZone,
  role,
  im,
  candidates,
  historyOpen,
  children,
}: {
  clinic: ClinicRecord;
  drugs: DrugEntry[];
  timeZone: string;
  role: Role;
  /** The clinic's active Inventory manager, if any. */
  im: ClinicAccount | undefined;
  /** Owner only: active accounts of this clinic that could become its IM. */
  candidates: ClinicAccount[];
  /** Settings history starts collapsed, except while paging it with Show more. */
  historyOpen: boolean;
  children: ReactNode;
}) {
  const owner = role === 'owner';
  const [open, setOpen] = useState<{ kind: 'add' } | { kind: 'remove'; entry: DrugEntry } | null>(
    null,
  );
  const [managing, setManaging] = useState(false);
  const [listMsg, setListMsg] = useState<Msg>(null);
  const [imMsg, setImMsg] = useState<Msg>(null);
  const [histOpen, setHistOpen] = useState(historyOpen);
  const histId = useId();
  const active = drugs.filter((d) => !d.removed_at);
  const removed = drugs.filter((d) => d.removed_at);
  const when = (iso: string) => formatDateTimeInZone(iso, timeZone);
  return (
    <>
      <h1 tabIndex={-1}>{P.settingsTitle}</h1>
      <p className="settings-context">
        {/* Every Owner has the switcher (PVS-027); the IM has none. */}
        {P.settingsForClinic(clinic.name, owner)}
      </p>
      <div className="settings-stack">
        <DetailsCard clinic={clinic} />
        <NotificationsCard clinic={clinic} owner={owner} />
        <SettingsCard id="h-im" title={P.col.inventoryManager}>
          {imMsg ? <Banner kind={imMsg.kind} title={imMsg.text} focus /> : null}
          <div className="settings-row settings-im" style={{ padding: 0 }}>
            <div>
              <p className="settings-ro">{im ? im.name : P.noImBadge}</p>
              {im ? null : <p className="settings-help">{P.noImLine}</p>}
            </div>
            {owner ? (
              <button type="button" className="btn btn-secondary" onClick={() => setManaging(true)}>
                {P.col.manageIm}
              </button>
            ) : null}
          </div>
        </SettingsCard>
        <SettingsCard
          id="h-list"
          title={P.controlledList}
          desc={P.controlledListHelp}
          action={
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => setOpen({ kind: 'add' })}
            >
              <Icon name="plus" />
              {P.addDrug}
            </button>
          }
        >
          {listMsg ? <Banner kind={listMsg.kind} title={listMsg.text} focus /> : null}
          {active.length === 0 && removed.length === 0 ? (
            <EmptyPanel
              image="/brand/empty-state-controlled-list.svg"
              title={P.noClinicDrugsTitle}
              line={P.noClinicDrugsLine}
            />
          ) : active.length === 0 ? (
            <ZeroState icon="info" text={P.noClinicDrugsTitle} />
          ) : (
            <>
              <div className="table-container responsive">
                <table className="data">
                  <thead>
                    <tr>
                      <th scope="col">{P.col.drugName}</th>
                      <th scope="col">{P.col.schedule}</th>
                      <th scope="col">{P.col.addedByOn}</th>
                      <th scope="col">{P.col.reason}</th>
                      <th scope="col">{P.col.remove}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {active.map((d) => (
                      <tr key={d.id}>
                        <th scope="row">{d.drug_name}</th>
                        <td>{P.schedule(d.schedule)}</td>
                        <td>
                          {d.added_by_name} · <span className="num">{when(d.added_at)}</span>
                        </td>
                        <td>{d.add_reason}</td>
                        <td>
                          <button
                            type="button"
                            className="btn btn-secondary"
                            onClick={() => setOpen({ kind: 'remove', entry: d })}
                            aria-label={`${P.removeFromList}: ${d.drug_name}`}
                          >
                            {P.removeIm}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <ul className="card-list" style={{ listStyle: 'none', margin: 0, padding: 0 }}>
                {active.map((d) => (
                  <li key={d.id} className="card card-padded form-stack">
                    <p className="font-small-600">{d.drug_name}</p>
                    <p className="font-small">{P.schedule(d.schedule)}</p>
                    <p className="font-small muted">
                      {d.added_by_name} · <span className="num">{when(d.added_at)}</span> ·{' '}
                      {d.add_reason}
                    </p>
                    <div>
                      <button
                        type="button"
                        className="btn btn-secondary"
                        onClick={() => setOpen({ kind: 'remove', entry: d })}
                        aria-label={`${P.removeFromList}: ${d.drug_name}`}
                      >
                        {P.removeIm}
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            </>
          )}
          {removed.length ? (
            <>
              <h3 className="settings-label" style={{ margin: 0 }}>
                {P.removeEntries}
              </h3>
              <div className="table-container responsive">
                <table className="data">
                  <thead>
                    <tr>
                      <th scope="col">{P.col.drugName}</th>
                      <th scope="col">{P.col.schedule}</th>
                      <th scope="col">{P.col.addedRemoved}</th>
                      <th scope="col">{P.col.status}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {removed.map((d) => (
                      <tr key={d.id}>
                        <th scope="row">{d.drug_name}</th>
                        <td>{P.schedule(d.schedule)}</td>
                        <td>
                          {d.added_by_name} · <span className="num">{when(d.added_at)}</span> ·{' '}
                          {d.add_reason}
                          <br />
                          {d.removed_by_name} · <span className="num">{when(d.removed_at!)}</span> ·{' '}
                          {d.remove_reason}
                        </td>
                        <td>
                          <Badge kind="badge-neutral">{P.removed}</Badge>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <ul className="card-list" style={{ listStyle: 'none', margin: 0, padding: 0 }}>
                {removed.map((d) => (
                  <li key={d.id} className="card card-padded form-stack">
                    <p className="font-small-600">{d.drug_name}</p>
                    <p className="font-small">{P.schedule(d.schedule)}</p>
                    <p className="font-small muted">
                      {d.added_by_name} · <span className="num">{when(d.added_at)}</span> ·{' '}
                      {d.add_reason}
                    </p>
                    <p className="font-small muted">
                      {d.removed_by_name} · <span className="num">{when(d.removed_at!)}</span> ·{' '}
                      {d.remove_reason}
                    </p>
                    <div className="badge-row">
                      <Badge kind="badge-neutral">{P.removed}</Badge>
                    </div>
                  </li>
                ))}
              </ul>
            </>
          ) : null}
        </SettingsCard>
        <section
          className={`card card-padded settings-card${histOpen ? '' : ' collapsed'}`}
          aria-labelledby={`${histId}-h`}
        >
          <h2 id={`${histId}-h`} style={{ margin: 0 }}>
            <button
              type="button"
              className="disclosure"
              aria-expanded={histOpen}
              aria-controls={histId}
              onClick={() => setHistOpen((o) => !o)}
            >
              <Icon name={histOpen ? 'chevron-down' : 'chevron-right'} />
              <span className="font-h4">{P.settingsHistory}</span>
            </button>
          </h2>
          <div
            id={histId}
            className="settings-stack"
            style={{ gap: 'var(--space-4)' }}
            hidden={!histOpen}
          >
            {children}
          </div>
        </section>
      </div>
      <Dialog open={open?.kind === 'add'} onClose={() => setOpen(null)} title={P.addDrug}>
        {open?.kind === 'add' ? (
          <AddDrugForm
            onDone={(m) => {
              setOpen(null);
              setListMsg({ kind: 'success', text: m });
            }}
            onCancel={() => setOpen(null)}
          />
        ) : null}
      </Dialog>
      <Dialog
        open={open?.kind === 'remove'}
        onClose={() => setOpen(null)}
        title={open?.kind === 'remove' ? P.removeDrugTitle(open.entry.drug_name) : ''}
      >
        {open?.kind === 'remove' ? (
          <RemoveDrugForm
            entry={open.entry}
            onDone={(m) => {
              setOpen(null);
              setListMsg({ kind: 'success', text: m });
            }}
            onCancel={() => setOpen(null)}
          />
        ) : null}
      </Dialog>
      {owner ? (
        <Dialog
          open={managing}
          onClose={() => setManaging(false)}
          title={P.manageImTitle(clinic.name)}
        >
          {managing ? (
            <ManageImForm
              clinic={clinic}
              im={im}
              candidates={candidates}
              onDone={(m) => {
                setManaging(false);
                setImMsg({ kind: 'success', text: m });
              }}
              onCancel={() => setManaging(false)}
            />
          ) : null}
        </Dialog>
      ) : null}
    </>
  );
}

/**
 * Clinic details. Cancel puts back the saved values and clears any errors: the form is remounted
 * (a fresh key), so its fields and its action state start again from what the server has.
 */
function DetailsCard({ clinic }: { clinic: ClinicRecord }) {
  const [round, setRound] = useState(0);
  const [success, setSuccess] = useState<string | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  return (
    <SettingsCard id="h-clinic" title={P.clinicDetails} headingRef={headingRef}>
      {success ? <Banner kind="success" title={success} focus /> : null}
      <DetailsForm
        key={round}
        clinic={clinic}
        onSaving={() => setSuccess(null)}
        onSaved={setSuccess}
        onCancel={() => {
          setSuccess(null);
          setRound((r) => r + 1);
          headingRef.current?.focus();
        }}
      />
    </SettingsCard>
  );
}

function DetailsForm({
  clinic,
  onSaving,
  onSaved,
  onCancel,
}: {
  clinic: ClinicRecord;
  onSaving: () => void;
  onSaved: (m: string) => void;
  onCancel: () => void;
}) {
  const [state, onSubmit, pending] = useFormAction<ActionState>(saveClinicDetails, {});
  useEffect(() => {
    if (state.done && state.success) onSaved(state.success);
  }, [state, onSaved]);
  const errors = state.done ? {} : (state.errors ?? {});
  return (
    <form
      onSubmit={(e) => {
        onSaving();
        onSubmit(e);
      }}
      noValidate
    >
      <ErrorSummary errors={errors} order={CLINIC_FIELD_ORDER} />
      {state.banner ? <Banner kind="error" title={state.banner} /> : null}
      <div className="form-stack">
        <ClinicFields values={clinic} errors={errors} />
      </div>
      <CardFoot save={P.saveClinicDetails} pending={pending} onCancel={onCancel} />
    </form>
  );
}

/**
 * Notifications. The Owner edits both switches and saves them with Save (Cancel puts the saved
 * values back); the IM sees On or Off as text, with no switches and no Save.
 */
function NotificationsCard({ clinic, owner }: { clinic: ClinicRecord; owner: boolean }) {
  const [low, setLow] = useState(clinic.notify_low_stock);
  const [exp, setExp] = useState(clinic.notify_expiring);
  const [state, onSubmit, pending] = useFormAction<ActionState>(saveNotifications, {});
  const headingRef = useRef<HTMLHeadingElement>(null);
  const [shown, setShown] = useState<Msg>(null);
  useEffect(() => {
    if (!state.stamp) return;
    const result: Msg =
      state.done && state.success
        ? { kind: 'success', text: state.success }
        : { kind: 'error', text: state.banner ?? P.serverRefusal };
    // eslint-disable-next-line react-hooks/set-state-in-effect -- show the result the server sent
    setShown(result);
  }, [state]);
  const row = (label: string, setting: string, on: boolean, set: (v: boolean) => void) => (
    <div className="settings-row">
      <p className="settings-label">{label}</p>
      {owner ? (
        <Toggle label={label} checked={on} onChange={set} name={setting} busy={pending} />
      ) : (
        <p className="settings-ro">{on ? P.on : P.off}</p>
      )}
    </div>
  );
  const rows = (
    <div className="settings-rows">
      {row(P.col.lowStock, 'notify_low_stock', low, setLow)}
      {row(P.col.expiring, 'notify_expiring', exp, setExp)}
    </div>
  );
  return (
    <SettingsCard
      id="h-notif"
      title={P.notificationsTitle}
      desc={owner ? P.notificationsHelp : P.managedByOwner}
      headingRef={headingRef}
    >
      {shown ? <Banner kind={shown.kind} title={shown.text} focus /> : null}
      {owner ? (
        <form
          onSubmit={(e) => {
            setShown(null);
            onSubmit(e);
          }}
          noValidate
        >
          <input type="hidden" name="clinic_id" value={clinic.id} />
          {rows}
          <CardFoot
            save={P.saveNotifications}
            pending={pending}
            onCancel={() => {
              setShown(null);
              setLow(clinic.notify_low_stock);
              setExp(clinic.notify_expiring);
              headingRef.current?.focus();
            }}
          />
        </form>
      ) : (
        rows
      )}
    </SettingsCard>
  );
}

function AddDrugForm({ onDone, onCancel }: { onDone: (m: string) => void; onCancel: () => void }) {
  const [state, onSubmit, pending] = useFormAction<ActionState>(addDrug, {});
  useEffect(() => {
    if (state.done && state.success) onDone(state.success);
  }, [state, onDone]);
  const errors = state.errors ?? {};
  return (
    <form onSubmit={onSubmit} className="form-stack" noValidate>
      <ErrorSummary errors={errors} order={['drug_name', 'schedule', 'reason']} />
      {state.banner ? <Banner kind="error" title={state.banner} /> : null}
      <TextField name="drug_name" label={P.drugName} error={errors.drug_name} autoComplete="off" />
      <SelectField
        name="schedule"
        label={P.scheduleField}
        placeholder={P.chooseSchedule}
        options={SCHEDULES.map((s) => ({ value: s, label: P.schedule(s) }))}
        error={errors.schedule}
      />
      <TextField name="reason" label={P.reason} multiline error={errors.reason} />
      <p className="font-small muted">{P.auditNoteSettings}</p>
      <div className="dialog-actions">
        <SubmitButton pending={pending}>{P.addDrug}</SubmitButton>
        <CancelButton onClick={onCancel} />
      </div>
    </form>
  );
}

function RemoveDrugForm({
  entry,
  onDone,
  onCancel,
}: {
  entry: DrugEntry;
  onDone: (m: string) => void;
  onCancel: () => void;
}) {
  const [state, onSubmit, pending] = useFormAction<ActionState>(removeDrug, {});
  useEffect(() => {
    if (state.done && state.success) onDone(state.success);
  }, [state, onDone]);
  const errors = state.errors ?? {};
  return (
    <form onSubmit={onSubmit} className="form-stack" noValidate>
      <ErrorSummary errors={errors} order={['reason']} />
      {state.banner ? <Banner kind="error" title={state.banner} /> : null}
      <input type="hidden" name="entry_id" value={entry.id} />
      <input type="hidden" name="drug_name" value={entry.drug_name} />
      <TextField name="reason" label={P.reason} multiline error={errors.reason} />
      <p className="font-small">{P.removeDrugKeeps}</p>
      <p className="font-small muted">{P.auditNoteSettings}</p>
      <div className="dialog-actions">
        <SubmitButton pending={pending}>{P.removeFromList}</SubmitButton>
        <CancelButton onClick={onCancel} />
      </div>
    </form>
  );
}
