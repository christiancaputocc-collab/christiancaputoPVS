'use client';

import {
  P,
  SAMPLE_BARCODES,
  SCHEDULES,
  INITIAL_SCAN_FLOW,
  createOnReceiveGroups,
  formatNdc,
  identifyFromScan,
  isControlledGroup,
  isDrugGroup,
  itemLabel,
  ndcDigits,
  ndcState,
  scanFlowReducer,
  scanItemFromCreate,
  searchByDisplayName,
  shouldAdvanceAfterLink,
  validateCreateOnReceive,
  type ScanItem,
} from '@pvs/shared';
import Link from 'next/link';
import {
  useActionState,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
  useTransition,
} from 'react';
import {
  createOnReceiveAction,
  linkBarcodeAction,
  receiveStockAction,
  type ScanActionState,
} from '@/app/app/(shell)/inventory/scanActions';
import { CancelButton, Dialog } from './Dialog';
import { Field, TextField } from './forms';
import { NdcFormatPicker } from './NdcFormatPicker';
import { Banner } from './ui';

export interface ScanLocation {
  id: string;
  name: string;
}

export interface ScanOrTypeProps {
  items: ScanItem[];
  locations: ScanLocation[];
  mode?: 'inventory' | 'item-form';
  onItemPicked?: (itemId: string) => void;
  compact?: boolean;
}

function labelOf(i: ScanItem) {
  return itemLabel({
    name: i.item_name,
    product_group: i.product_group,
    strength: i.strength,
    dosage_form: i.dosage_form,
  });
}

export function ScanOrType({
  items,
  locations,
  mode = 'inventory',
  onItemPicked,
  compact = false,
}: ScanOrTypeProps) {
  const [nameQuery, setNameQuery] = useState('');
  const [scanValue, setScanValue] = useState('');
  const [step, dispatch] = useReducer(scanFlowReducer, INITIAL_SCAN_FLOW);
  const [samplesOpen, setSamplesOpen] = useState(false);
  const [photoName, setPhotoName] = useState<string | null>(null);
  const photoRef = useRef<HTMLInputElement>(null);
  const [createErrors, setCreateErrors] = useState<Record<string, string>>({});
  const [createBanner, setCreateBanner] = useState<string | null>(null);
  const [linkOpenedAt, setLinkOpenedAt] = useState(0);
  const linkSeen = useRef<number | undefined>(undefined);
  const receiveSeen = useRef<number | undefined>(undefined);
  const [receiveState, receiveAction, receivePending] = useActionState(
    receiveStockAction,
    {} as ScanActionState,
  );
  const [linkState, linkAction, linkPending] = useActionState(
    linkBarcodeAction,
    {} as ScanActionState,
  );
  const [createPending, startCreate] = useTransition();
  const nameMatches = useMemo(
    () => (nameQuery.trim() ? searchByDisplayName(items, nameQuery) : []),
    [items, nameQuery],
  );

  useEffect(() => {
    if (!linkState.stamp || linkState.stamp === linkSeen.current) return;
    linkSeen.current = linkState.stamp;
    if (!shouldAdvanceAfterLink(Boolean(linkState.ok)) || !linkState.itemId) return;
    if (step.kind !== 'link') return;
    const item = items.find((i) => i.item_id === linkState.itemId);
    if (!item) return;
    dispatch({ type: 'linked', item });
  }, [linkState, step, items]);

  useEffect(() => {
    if (!receiveState.stamp || receiveState.stamp === receiveSeen.current) return;
    receiveSeen.current = receiveState.stamp;
    if (!receiveState.ok || !receiveState.itemId) return;
    dispatch({ type: 'saved', itemId: receiveState.itemId });
  }, [receiveState]);

  function resetToSearch() {
    dispatch({ type: 'reset' });
    setPhotoName(null);
    setScanValue('');
    setNameQuery('');
    setCreateErrors({});
    setCreateBanner(null);
  }

  function commitScan(raw: string) {
    const code = raw.trim();
    if (!code) return;
    if (mode === 'item-form' && onItemPicked) {
      const result = identifyFromScan(code, items);
      if (result.kind === 'exact') {
        onItemPicked(result.item.item_id);
        return;
      }
    }
    setPhotoName(null);
    dispatch({ type: 'commit-scan', raw: code, items });
  }

  function pickNamed(item: ScanItem) {
    if (mode === 'item-form' && onItemPicked) {
      onItemPicked(item.item_id);
      return;
    }
    dispatch({ type: 'pick-item', item });
  }

  if (step.kind === 'saved') {
    return (
      <section className="card" aria-label={P.scanOrTypeTitle}>
        <Banner kind="success" title={P.receiveSaved} />
        <div className="row-actions">
          <button type="button" className="btn btn-primary" onClick={resetToSearch}>
            {P.scanOrTypeTitle}
          </button>
          <Link href={`/app/inventory/${step.itemId}`} className="btn btn-secondary">
            {P.viewDetails}
          </Link>
        </div>
      </section>
    );
  }

  const linkError =
    step.kind === 'link' &&
    linkState.banner &&
    !linkState.ok &&
    (linkState.stamp ?? 0) >= linkOpenedAt
      ? linkState.banner
      : null;

  return (
    <section className={`card scan-or-type${compact ? ' scan-or-type--compact' : ''}`}>
      <div className="page-head pv-head">
        <div>
          <h2 className="font-h3" style={{ margin: 0 }}>
            {P.scanOrTypeTitle}
          </h2>
          {!compact ? <p className="settings-context">{P.scanOrTypeHelp}</p> : null}
        </div>
        <button type="button" className="btn btn-secondary" onClick={() => setSamplesOpen(true)}>
          {P.sampleBarcodesTitle}
        </button>
      </div>

      {step.kind === 'search' ? (
        <>
          <Field name="scan_barcode" label={P.scanBarcodePlaceholder}>
            {({ id, describedBy }) => (
              <input
                id={id}
                className="input"
                value={scanValue}
                aria-describedby={describedBy}
                autoComplete="off"
                onChange={(e) => setScanValue(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    commitScan(scanValue);
                  }
                }}
              />
            )}
          </Field>
          <div className="row-actions">
            <button type="button" className="btn btn-primary" onClick={() => commitScan(scanValue)}>
              Find
            </button>
          </div>
          <Field name="scan_name" label={P.scanOrTypePlaceholder}>
            {({ id, describedBy }) => (
              <input
                id={id}
                className="input"
                value={nameQuery}
                aria-describedby={describedBy}
                autoComplete="off"
                onChange={(e) => setNameQuery(e.target.value)}
              />
            )}
          </Field>
          {nameQuery.trim() ? (
            <div role="listbox" aria-label={P.scanPickListTitle} className="scan-pick-list">
              <h3 className="font-h4">{P.scanPickListTitle}</h3>
              {nameMatches.length === 0 ? (
                <p>{P.scanNoMatches}</p>
              ) : (
                nameMatches.map((m) => (
                  <button
                    key={m.item_id}
                    type="button"
                    role="option"
                    aria-selected={false}
                    className="scan-pick-row"
                    onClick={() => pickNamed(m)}
                  >
                    <span className="scan-pick-label">{labelOf(m)}</span>
                    <span className="muted">
                      {[m.manufacturer, m.ndc, m.barcodes[0]].filter(Boolean).join(' · ')}
                    </span>
                  </button>
                ))
              )}
            </div>
          ) : null}
        </>
      ) : null}

      {step.kind === 'identified' ? (
        <div>
          <Banner kind="info" title={P.scanExactOpened}>
            <strong>{labelOf(step.item)}</strong>
            {step.item.manufacturer ? ` · ${step.item.manufacturer}` : ''}
          </Banner>
          <div className="row-actions">
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => dispatch({ type: 'add-to-inventory' })}
            >
              {P.addToInventory}
            </button>
            <Link href={`/app/inventory/${step.item.item_id}`} className="btn btn-secondary">
              {P.viewDetails}
            </Link>
            <Link
              href={`/app/inventory/${step.item.item_id}?report=1`}
              className="btn btn-secondary"
            >
              {P.reportIssue}
            </Link>
            <button type="button" className="btn btn-secondary" onClick={resetToSearch}>
              {P.cancel}
            </button>
          </div>
        </div>
      ) : null}

      {step.kind === 'confirm-facts' ? (
        <Dialog open onClose={resetToSearch} title={P.drugFactsConfirmTitle}>
          <p>{P.drugFactsConfirmLead}</p>
          <p>
            <strong>{labelOf(step.item)}</strong>
            {step.item.manufacturer ? ` · ${step.item.manufacturer}` : ''}
          </p>
          {step.item.ndc ? <p>NDC {step.item.ndc}</p> : null}
          {step.item.schedule ? <p>Schedule {step.item.schedule}</p> : null}
          <div className="row-actions">
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => dispatch({ type: 'confirm-continue' })}
            >
              {P.drugFactsConfirmContinue}
            </button>
            <CancelButton onClick={resetToSearch} />
          </div>
        </Dialog>
      ) : null}

      {step.kind === 'unknown' ? (
        <div>
          <Banner kind="info" title={P.unknownBarcodeTitle}>
            {P.unknownBarcodeLead}
          </Banner>
          <p className="mono">{step.barcode}</p>
          <div className="row-actions">
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                setCreateErrors({});
                setCreateBanner(null);
                dispatch({
                  type: 'begin-create',
                  defaultLocationId: locations[0]?.id,
                });
              }}
            >
              {P.createItemAndReceive}
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => {
                setLinkOpenedAt(Date.now());
                setNameQuery('');
                dispatch({ type: 'begin-link' });
              }}
            >
              {P.linkBarcodeToExisting}
            </button>
            <button type="button" className="btn btn-secondary" onClick={resetToSearch}>
              {P.cancel}
            </button>
          </div>
        </div>
      ) : null}

      {step.kind === 'link' ? (
        <div>
          <p>{P.linkBarcodeSearchHelp}</p>
          <Field name="link_name" label={P.scanOrTypePlaceholder}>
            {({ id, describedBy }) => (
              <input
                id={id}
                className="input"
                value={nameQuery}
                aria-describedby={describedBy}
                onChange={(e) => setNameQuery(e.target.value)}
              />
            )}
          </Field>
          <div role="listbox" aria-label={P.scanPickListTitle} className="scan-pick-list">
            {searchByDisplayName(items, nameQuery).map((m) => (
              <form key={m.item_id} action={linkAction}>
                <input type="hidden" name="item_id" value={m.item_id} />
                <input type="hidden" name="barcode" value={step.barcode} />
                <button type="submit" className="scan-pick-row" disabled={linkPending}>
                  <span className="scan-pick-label">{labelOf(m)}</span>
                </button>
              </form>
            ))}
          </div>
          {linkError ? <Banner kind="error" title={linkError} /> : null}
          <button type="button" className="btn btn-secondary" onClick={resetToSearch}>
            {P.cancel}
          </button>
        </div>
      ) : null}

      {step.kind === 'create' ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (step.kind !== 'create') return;
            const draft = step.draft;
            const errors = validateCreateOnReceive(draft, step.decode.ndcDigits);
            if (Object.keys(errors).length) {
              setCreateErrors(errors);
              setCreateBanner(null);
              return;
            }
            const fd = new FormData();
            fd.set('name', draft.name);
            fd.set('manufacturer', draft.manufacturer);
            fd.set('unit', draft.unit);
            fd.set('product_group', draft.product_group);
            fd.set('schedule', draft.schedule);
            fd.set('units_per_container', draft.units_per_container);
            fd.set('default_location', draft.default_location);
            fd.set('reorder_point', draft.reorder_point);
            fd.set('barcode', draft.barcode);
            fd.set('ndc', draft.ndc);
            fd.set('strength', draft.strength);
            fd.set('dosage_form', draft.dosage_form);
            startCreate(async () => {
              const next = await createOnReceiveAction({}, fd);
              if (next.ok && next.itemId) {
                dispatch({ type: 'created', item: scanItemFromCreate(next.itemId, draft) });
                setCreateErrors({});
                setCreateBanner(null);
              } else {
                setCreateErrors(next.errors ?? {});
                setCreateBanner(next.banner ?? null);
              }
            });
          }}
        >
          <Banner kind="info" title={P.createItemAndReceive}>
            {step.barcode}
          </Banner>
          <Field name="name" label="Name" error={createErrors.name}>
            {({ id, describedBy }) => (
              <input
                id={id}
                className="input"
                value={step.draft.name}
                aria-describedby={describedBy}
                onChange={(e) =>
                  dispatch({ type: 'update-draft', patch: { name: e.target.value } })
                }
              />
            )}
          </Field>
          <Field name="manufacturer" label="Manufacturer" error={createErrors.manufacturer}>
            {({ id, describedBy }) => (
              <input
                id={id}
                className="input"
                value={step.draft.manufacturer}
                aria-describedby={describedBy}
                onChange={(e) =>
                  dispatch({ type: 'update-draft', patch: { manufacturer: e.target.value } })
                }
              />
            )}
          </Field>
          <Field name="product_group" label="Product group" error={createErrors.product_group}>
            {({ id, describedBy }) => (
              <select
                id={id}
                className="select"
                value={step.draft.product_group}
                aria-describedby={describedBy}
                onChange={(e) =>
                  dispatch({
                    type: 'update-draft',
                    patch: { product_group: e.target.value as ScanItem['product_group'] },
                  })
                }
              >
                {createOnReceiveGroups(step.decode.ndcDigits).map((g) => (
                  <option key={g} value={g}>
                    {P.productGroups[g]}
                  </option>
                ))}
              </select>
            )}
          </Field>
          {isDrugGroup(step.draft.product_group) ? (
            <>
              <Field name="ndc" label={P.ndc} help={P.ndcHelp} error={createErrors.ndc}>
                {({ id, describedBy }) => (
                  <input
                    id={id}
                    className="input"
                    value={step.draft.ndc}
                    aria-describedby={describedBy}
                    onChange={(e) =>
                      dispatch({ type: 'update-draft', patch: { ndc: e.target.value } })
                    }
                  />
                )}
              </Field>
              {ndcState(step.draft.ndc) === 'needs_format' ? (
                <NdcFormatPicker
                  digits={ndcDigits(step.draft.ndc)}
                  chosen={null}
                  error={createErrors.ndc_format}
                  onChoose={(pattern) =>
                    dispatch({
                      type: 'update-draft',
                      patch: { ndc: formatNdc(ndcDigits(step.draft.ndc), pattern) },
                    })
                  }
                />
              ) : null}
              <Field
                name="strength"
                label={P.strength}
                help={P.strengthHelp}
                error={createErrors.strength}
              >
                {({ id, describedBy }) => (
                  <input
                    id={id}
                    className="input"
                    value={step.draft.strength}
                    aria-describedby={describedBy}
                    onChange={(e) =>
                      dispatch({ type: 'update-draft', patch: { strength: e.target.value } })
                    }
                  />
                )}
              </Field>
              <Field
                name="dosage_form"
                label={P.dosageForm}
                help={P.dosageFormHelp}
                error={createErrors.dosage_form}
              >
                {({ id, describedBy }) => (
                  <input
                    id={id}
                    className="input"
                    value={step.draft.dosage_form}
                    aria-describedby={describedBy}
                    onChange={(e) =>
                      dispatch({ type: 'update-draft', patch: { dosage_form: e.target.value } })
                    }
                  />
                )}
              </Field>
            </>
          ) : null}
          {isControlledGroup(step.draft.product_group) ? (
            <>
              <Field name="schedule" label={P.scheduleField} error={createErrors.schedule}>
                {({ id, describedBy }) => (
                  <select
                    id={id}
                    className="select"
                    value={step.draft.schedule}
                    aria-describedby={describedBy}
                    onChange={(e) =>
                      dispatch({ type: 'update-draft', patch: { schedule: e.target.value } })
                    }
                  >
                    <option value="">{P.chooseSchedule}</option>
                    {SCHEDULES.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                )}
              </Field>
              <Field
                name="units_per_container"
                label={P.unitsPerContainer}
                error={createErrors.units_per_container}
              >
                {({ id, describedBy }) => (
                  <input
                    id={id}
                    className="input"
                    inputMode="numeric"
                    value={step.draft.units_per_container}
                    aria-describedby={describedBy}
                    onChange={(e) =>
                      dispatch({
                        type: 'update-draft',
                        patch: { units_per_container: e.target.value },
                      })
                    }
                  />
                )}
              </Field>
            </>
          ) : null}
          <Field
            name="default_location"
            label={P.receiveLocation}
            error={createErrors.default_location}
          >
            {({ id, describedBy }) => (
              <select
                id={id}
                className="select"
                value={step.draft.default_location}
                aria-describedby={describedBy}
                onChange={(e) =>
                  dispatch({ type: 'update-draft', patch: { default_location: e.target.value } })
                }
              >
                {locations.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.name}
                  </option>
                ))}
              </select>
            )}
          </Field>
          {createBanner ? <Banner kind="error" title={createBanner} /> : null}
          <div className="row-actions">
            <button type="submit" className="btn btn-primary" disabled={createPending}>
              {P.createItemAndReceive}
            </button>
            <button type="button" className="btn btn-secondary" onClick={resetToSearch}>
              {P.cancel}
            </button>
          </div>
        </form>
      ) : null}

      {step.kind === 'receive' ? (
        <form key={step.item.item_id + (step.barcode ?? '')} action={receiveAction}>
          <h3 className="font-h4">{P.addToInventory}</h3>
          <p>
            <strong>{labelOf(step.item)}</strong>
          </p>
          <input type="hidden" name="item_id" value={step.item.item_id} />
          <input type="hidden" name="product_group" value={step.item.product_group} />
          {step.barcode ? <input type="hidden" name="barcode" value={step.barcode} /> : null}
          <TextField
            name="quantity"
            label={P.receiveQuantity}
            error={receiveState.errors?.quantity}
            extra={{ inputMode: 'numeric' }}
          />
          <Field
            name="location_id"
            label={P.receiveLocation}
            error={receiveState.errors?.location_id}
          >
            {({ id, describedBy }) => (
              <select
                id={id}
                name="location_id"
                className="select"
                defaultValue={step.item.default_location_id ?? locations[0]?.id}
                aria-describedby={describedBy}
              >
                {locations.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.name}
                  </option>
                ))}
              </select>
            )}
          </Field>
          <TextField
            name="lot"
            label={P.receiveLot}
            defaultValue={step.decode.lot ?? ''}
            help={step.decode.lot ? P.receiveLotPrefillHelp : undefined}
          />
          <TextField
            name="expires_on"
            label={P.receiveExpiration}
            type="date"
            defaultValue={step.decode.expiresOn ?? ''}
            help={step.decode.expiresOn ? P.receiveExpirationPrefillHelp : undefined}
            error={receiveState.errors?.expires_on}
          />
          {/* Desktop: the file is uploaded to Storage on save. No OCR (addendum §3). */}
          <div className="field">
            <span className="field-label">{P.labelPhoto}</span>
            <p className="help">{P.labelPhotoHelpDesktop}</p>
            <label className="btn btn-secondary">
              {photoName ?? P.labelPhotoAddDesktop}
              <input
                ref={photoRef}
                type="file"
                name="receipt_photo"
                accept="image/jpeg,image/png,image/webp"
                hidden
                onChange={(e) => setPhotoName(e.target.files?.[0]?.name ?? null)}
              />
            </label>
            {photoName ? (
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => {
                  setPhotoName(null);
                  if (photoRef.current) photoRef.current.value = '';
                }}
              >
                {P.labelPhotoRemove}
              </button>
            ) : null}
          </div>
          {receiveState.banner && !receiveState.ok ? (
            <Banner kind="error" title={receiveState.banner} />
          ) : null}
          <div className="row-actions">
            <button type="submit" className="btn btn-primary" disabled={receivePending}>
              {P.receiveSave}
            </button>
            <Link href={`/app/inventory/${step.item.item_id}`} className="btn btn-secondary">
              {P.viewDetails}
            </Link>
            <Link
              href={`/app/inventory/${step.item.item_id}?report=1`}
              className="btn btn-secondary"
            >
              {P.reportIssue}
            </Link>
            <button type="button" className="btn btn-secondary" onClick={resetToSearch}>
              {P.cancel}
            </button>
          </div>
        </form>
      ) : null}

      <Dialog
        open={samplesOpen}
        onClose={() => setSamplesOpen(false)}
        title={P.sampleBarcodesTitle}
      >
        <p>{P.sampleBarcodesHelp}</p>
        <ul className="scan-samples">
          {SAMPLE_BARCODES.map((s) => (
            <li key={s.id}>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => {
                  setSamplesOpen(false);
                  setScanValue(s.symbol);
                  commitScan(s.symbol);
                }}
              >
                {s.label}
              </button>
              <p className="muted">{s.help}</p>
              <code className="mono">{s.symbol}</code>
            </li>
          ))}
        </ul>
        <CancelButton onClick={() => setSamplesOpen(false)} />
      </Dialog>
    </section>
  );
}
