'use client';

import {
  deleteShape,
  P,
  splitDeleteList,
  type LocationDeleteCheck,
  type LocationRow,
} from '@pvs/shared';
import { useEffect, useRef, useState } from 'react';
import {
  addLocation,
  checkLocationDelete,
  deleteLocation,
  renameLocation,
  type LocationActionState,
} from '@/app/app/(shell)/locations/actions';
import { CancelButton, Dialog } from './Dialog';
import { ErrorSummary, SelectField, SubmitButton, TextField, useFormAction } from './forms';
import { WithMaker } from './ItemName';
import { Banner, Icon } from './ui';

type Open =
  | null
  | { kind: 'add' }
  | { kind: 'rename'; loc: LocationRow }
  | { kind: 'delete'; loc: LocationRow; check: LocationDeleteCheck };

const NAME_ORDER = ['name'];

/** COPY-028a L5: "None", "1 lot", "3 lots". */
const lotsText = (n: number) => (n > 0 ? P.lotsCount(n) : P.none);
const itemsText = (n: number) => (n > 0 ? P.itemsCount(n) : P.none);

/**
 * PVS-028a Locations (LAYOUT-028a §2): a table of the clinic's locations with the lots on hand
 * and the items that default to each, Add, Rename and Delete. Delete opens the shape the server
 * says it needs (`location_delete_check`).
 */
export function LocationsScreen({ locations }: { locations: LocationRow[] }) {
  const [open, setOpen] = useState<Open>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [error, setError] = useState(false);
  const [checking, setChecking] = useState<string | null>(null);
  const bannerRef = useRef<HTMLDivElement>(null);
  /** QA-028a D6: the button that opened the dialog gets focus back when it closes without a result. */
  const opener = useRef<HTMLElement | null>(null);
  const close = () => {
    setOpen(null);
    const el = opener.current;
    requestAnimationFrame(() => {
      if (el && el.isConnected) el.focus();
    });
  };
  useEffect(() => {
    if (success) bannerRef.current?.querySelector<HTMLElement>('[role=status]')?.focus();
  }, [success]);

  const done = (msg: string) => {
    setOpen(null);
    setSuccess(msg);
  };

  const startDelete = async (loc: LocationRow) => {
    if (checking) return;
    setChecking(loc.id);
    setError(false);
    const r = await checkLocationDelete(loc.id);
    setChecking(null);
    if ('error' in r) setError(true);
    else setOpen({ kind: 'delete', loc, check: r.check });
  };

  const addButton = (
    <button
      type="button"
      className="btn btn-primary"
      onClick={(e) => {
        opener.current = e.currentTarget;
        setSuccess(null);
        setOpen({ kind: 'add' });
      }}
    >
      <Icon name="plus" />
      {P.addLocation}
    </button>
  );

  // QA-028a D7: the table and the narrow-width cards both name the location (LAYOUT 3.1).
  const actions = (l: LocationRow) => (
    <div className="pv-actions">
      <button
        type="button"
        className="btn btn-secondary"
        aria-label={P.actionFor(P.rename, l.name)}
        onClick={(e) => {
          opener.current = e.currentTarget;
          setSuccess(null);
          setOpen({ kind: 'rename', loc: l });
        }}
      >
        {P.rename}
      </button>
      <button
        type="button"
        className="btn btn-secondary"
        aria-label={P.actionFor(P.delete, l.name)}
        aria-busy={checking === l.id || undefined}
        onClick={(e) => {
          opener.current = e.currentTarget;
          setSuccess(null);
          void startDelete(l);
        }}
      >
        {P.delete}
      </button>
    </div>
  );

  return (
    <>
      <div className="page-head pv-head">
        <h1 tabIndex={-1}>{P.locationsTitle}</h1>
        {locations.length > 0 ? addButton : null}
      </div>
      <div ref={bannerRef}>{success ? <Banner kind="success" title={success} focus /> : null}</div>
      {error ? <Banner kind="error" title={P.loadFailed} /> : null}
      {locations.length === 0 ? (
        <section className="card pv-zero" aria-labelledby="h-zero">
          <span className="pv-empty-ico">
            <Icon name="info" size={28} />
          </span>
          <h2 className="font-h4" id="h-zero">
            {P.noLocationsTitle}
          </h2>
          <p className="muted">{P.noLocationsLine}</p>
          {addButton}
        </section>
      ) : (
        <>
          <p className="muted" style={{ margin: '0 0 var(--space-4)' }}>
            {P.locationsHelp}
          </p>
          <div className="table-container responsive">
            <table className="data">
              <caption className="visually-hidden">{P.locationsTitle}</caption>
              <thead>
                <tr>
                  <th scope="col">{P.location}</th>
                  <th scope="col" className="right">
                    {P.col.onHand}
                  </th>
                  <th scope="col" className="right">
                    {P.col.defaultFor}
                  </th>
                  <th scope="col">{P.col.actions}</th>
                </tr>
              </thead>
              <tbody>
                {locations.map((l) => (
                  <tr key={l.id}>
                    <th scope="row">{l.name}</th>
                    <td className="right">{lotsText(l.lots_on_hand)}</td>
                    <td className="right">{itemsText(l.default_items)}</td>
                    <td>{actions(l)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <ul
            className="card-list"
            aria-label={P.locationsTitle}
            style={{ listStyle: 'none', margin: 0, padding: 0 }}
          >
            {locations.map((l) => (
              <li key={l.id} className="card card-padded">
                <p className="font-h5" style={{ margin: 0 }}>
                  {l.name}
                </p>
                <dl className="summary-list">
                  <dt>{P.col.onHand}</dt>
                  <dd>{lotsText(l.lots_on_hand)}</dd>
                  <dt>{P.col.defaultFor}</dt>
                  <dd>{itemsText(l.default_items)}</dd>
                </dl>
                {actions(l)}
              </li>
            ))}
          </ul>
        </>
      )}
      <NameDialog
        key={open?.kind === 'rename' ? open.loc.id : open?.kind === 'add' ? 'add' : 'none'}
        open={open?.kind === 'add' || open?.kind === 'rename'}
        rename={open?.kind === 'rename' ? open.loc : null}
        onClose={close}
        onDone={done}
      />
      <DeleteDialog
        key={open?.kind === 'delete' ? open.loc.id : 'none'}
        open={open?.kind === 'delete'}
        loc={open?.kind === 'delete' ? open.loc : null}
        check={open?.kind === 'delete' ? open.check : null}
        others={locations.filter((l) => open?.kind === 'delete' && l.id !== open.loc.id)}
        onClose={close}
        onDone={done}
      />
    </>
  );
}

/** Add location and Rename share one dialog (LAYOUT-028a §4.1). */
function NameDialog({
  open,
  rename,
  onClose,
  onDone,
}: {
  open: boolean;
  rename: LocationRow | null;
  onClose: () => void;
  onDone: (msg: string) => void;
}) {
  const [state, onSubmit, pending] = useFormAction<LocationActionState>(
    rename ? renameLocation : addLocation,
    {},
  );
  useEffect(() => {
    if (state.done && state.success) onDone(state.success);
    else if (state.done) onClose(); // QA-028a D2: an unchanged rename closes like Cancel
    // A new result only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.stamp]);
  const errors = state.errors ?? {};
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={rename ? P.renameTitle(rename.name) : P.addLocation}
    >
      <form className="form-stack" onSubmit={onSubmit} noValidate>
        <ErrorSummary errors={errors} order={NAME_ORDER} focusKey={state.stamp} />
        {state.banner ? <Banner kind="error" title={state.banner} /> : null}
        {rename ? (
          <>
            <input type="hidden" name="location_id" value={rename.id} />
            <input type="hidden" name="old_name" value={rename.name} />
          </>
        ) : null}
        <TextField
          name="name"
          label={P.name}
          help={rename ? undefined : P.locationNameHelp}
          error={errors.name}
          defaultValue={rename?.name ?? ''}
        />
        {rename ? <p className="muted">{P.renameLine}</p> : null}
        <p className="pv-ro">{P.auditNoteSettings}</p>
        <div className="dialog-actions">
          <SubmitButton pending={pending}>{rename ? P.saveChanges : P.addLocation}</SubmitButton>
          <CancelButton onClick={onClose} />
        </div>
      </form>
    </Dialog>
  );
}

/**
 * Delete location (LAYOUT-028a §4.2). Four shapes, chosen from the server's check: stock on hand
 * and "last location" are refused with only Close; items defaulting here need a replacement
 * chosen; otherwise a plain confirmation.
 */
function DeleteDialog({
  open,
  loc,
  check,
  others,
  onClose,
  onDone,
}: {
  open: boolean;
  loc: LocationRow | null;
  check: LocationDeleteCheck | null;
  others: LocationRow[];
  onClose: () => void;
  onDone: (msg: string) => void;
}) {
  const [state, onSubmit, pending] = useFormAction<LocationActionState>(deleteLocation, {});
  useEffect(() => {
    if (state.done && state.success) onDone(state.success);
    // A new result only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.stamp]);
  if (!loc || !check)
    return (
      <Dialog open={false} onClose={onClose} title="">
        {null}
      </Dialog>
    );
  // Something changed under the dialog: the refusal replaces the confirmation.
  const shape = state.refused ?? deleteShape(check);
  if (shape === 'stock' || shape === 'last') {
    return (
      <Dialog open={open} onClose={onClose} title={P.cantDeleteTitle(loc.name)}>
        <div className="form-stack">
          <p>
            {shape === 'stock'
              ? P.cantDeleteStock(check.lots_on_hand || 1)
              : P.cantDeleteLast(check.default_count)}
          </p>
          <div className="dialog-actions">
            <button type="button" className="btn btn-primary" onClick={onClose}>
              {P.close}
            </button>
          </div>
        </div>
      </Dialog>
    );
  }
  const errors = state.errors ?? {};
  const replace = shape === 'replace';
  const { shown, more } = splitDeleteList(check.items, check.default_count);
  return (
    <Dialog open={open} onClose={onClose} title={P.deleteLocationTitle(loc.name)}>
      <form className="form-stack" onSubmit={onSubmit} noValidate>
        <ErrorSummary errors={errors} order={['new_default']} focusKey={state.stamp} />
        {state.banner ? <Banner kind="error" title={state.banner} /> : null}
        <input type="hidden" name="location_id" value={loc.id} />
        <input type="hidden" name="name" value={loc.name} />
        <input type="hidden" name="needs_new_default" value={replace ? '1' : '0'} />
        <p>{P.deleteLocationKeeps(loc.name)}</p>
        {replace ? (
          <>
            <div>
              <p style={{ margin: 0 }}>{P.deleteLocationDefaults(check.default_count)}</p>
              <ul className="pv-list">
                {shown.map((i) => (
                  <li key={i.id}>
                    <WithMaker label={P.itemLabel(i)} maker={i.manufacturer} />
                  </li>
                ))}
              </ul>
              {more > 0 ? (
                <p className="muted" style={{ margin: 'var(--space-1) 0 0 var(--space-5)' }}>
                  {P.andMore(more)}
                </p>
              ) : null}
            </div>
            <SelectField
              name="new_default"
              label={P.newDefaultLocation}
              error={errors.new_default}
              placeholder=""
              defaultValue={others.length === 1 ? others[0]?.id : undefined}
              options={others.map((o) => ({ value: o.id, label: o.name }))}
            />
          </>
        ) : null}
        <p className="pv-ro">{P.auditNoteSettings}</p>
        <div className="dialog-actions">
          <SubmitButton pending={pending} kind="destructive">
            {P.deleteLocation}
          </SubmitButton>
          <CancelButton onClick={onClose} />
        </div>
      </form>
    </Dialog>
  );
}
