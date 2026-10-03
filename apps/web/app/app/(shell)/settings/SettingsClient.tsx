'use client';

import { formatDateTimeInZone, P, SCHEDULES } from '@pvs/shared';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ClinicFields, CLINIC_FIELD_ORDER } from '@/components/ClinicFields';
import { CancelButton, Dialog } from '@/components/Dialog';
import {
  ErrorSummary,
  SelectField,
  SubmitButton,
  TextField,
  useFormAction,
} from '@/components/forms';
import { Badge, Banner, EmptyPanel, Icon, ZeroState } from '@/components/ui';
import type { ActionState } from '../users/actions';
import { addDrug, removeDrug, saveClinicDetails } from './actions';

export interface ClinicRecord {
  id: string;
  name: string;
  address: string;
  dea_number: string;
  warning_window_days: number;
  time_zone: string;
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

export function SettingsClient({
  clinic,
  drugs,
  timeZone,
  children,
}: {
  clinic: ClinicRecord;
  drugs: DrugEntry[];
  timeZone: string;
  children: ReactNode;
}) {
  const [state, onSubmit, pending] = useFormAction<ActionState>(saveClinicDetails, {});
  const [open, setOpen] = useState<{ kind: 'add' } | { kind: 'remove'; entry: DrugEntry } | null>(
    null,
  );
  const [success, setSuccess] = useState<string | null>(null);
  const bannerRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- show the saved banner after the server confirms
    if (state.done && state.success) setSuccess(state.success);
  }, [state]);
  useEffect(() => {
    if (success) bannerRef.current?.querySelector<HTMLElement>('[role=status]')?.focus();
  }, [success]);
  const active = drugs.filter((d) => !d.removed_at);
  const removed = drugs.filter((d) => d.removed_at);
  const errors = state.done ? {} : (state.errors ?? {});
  const when = (iso: string) => formatDateTimeInZone(iso, timeZone);
  return (
    <>
      <h1 tabIndex={-1}>{P.settingsTitle}</h1>
      <div ref={bannerRef}>{success ? <Banner kind="success" title={success} focus /> : null}</div>
      <ErrorSummary errors={errors} order={CLINIC_FIELD_ORDER} />
      {state.banner ? <Banner kind="error" title={state.banner} /> : null}
      <section className="section" aria-labelledby="h-clinic">
        <h2 className="font-h2" id="h-clinic">
          {P.clinicDetails}
        </h2>
        <form
          onSubmit={(e) => {
            setSuccess(null);
            onSubmit(e);
          }}
          className="card card-padded form-stack"
          noValidate
        >
          <ClinicFields values={clinic} errors={errors} />
          <div>
            <SubmitButton pending={pending}>{P.saveClinicDetails}</SubmitButton>
          </div>
          <p className="font-small muted">{P.auditNoteSettings}</p>
        </form>
      </section>
      <section className="section" aria-labelledby="h-list">
        <h2 className="font-h2" id="h-list">
          {P.controlledList}
        </h2>
        <p className="muted">{P.controlledListHelp}</p>
        <div>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => setOpen({ kind: 'add' })}
          >
            <Icon name="plus" />
            {P.addDrug}
          </button>
        </div>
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
            <h3 className="font-h3">{P.removeEntries}</h3>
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
      </section>
      {children}
      <Dialog open={open?.kind === 'add'} onClose={() => setOpen(null)} title={P.addDrug}>
        {open?.kind === 'add' ? (
          <AddDrugForm
            onDone={(m) => {
              setOpen(null);
              setSuccess(m);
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
              setSuccess(m);
            }}
            onCancel={() => setOpen(null)}
          />
        ) : null}
      </Dialog>
    </>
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
