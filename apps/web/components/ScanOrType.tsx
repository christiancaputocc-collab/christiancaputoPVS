'use client';

import {
  P,
  SAMPLE_BARCODES,
  decodeScanSymbol,
  identifyFromScan,
  isDrugGroup,
  itemLabel,
  searchByDisplayName,
  type ScanItem,
} from '@pvs/shared';
import Link from 'next/link';
import { useActionState, useMemo, useState, useTransition } from 'react';
import {
  createOnReceiveAction,
  linkBarcodeAction,
  receiveStockAction,
  type ScanActionState,
} from '@/app/app/(shell)/inventory/scanActions';
import { CancelButton, Dialog } from './Dialog';
import { Field, SelectField, TextField } from './forms';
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

type Step =
  | { kind: 'search' }
  | { kind: 'identified'; item: ScanItem; decodeLot?: string; decodeExp?: string; barcode?: string }
  | { kind: 'unknown'; barcode: string; decodeLot?: string; decodeExp?: string; ndcDigits?: string }
  | { kind: 'link'; barcode: string; decodeLot?: string; decodeExp?: string }
  | { kind: 'create'; barcode: string; decodeLot?: string; decodeExp?: string; ndcDigits?: string }
  | {
      kind: 'confirm-facts';
      item: ScanItem;
      decodeLot?: string;
      decodeExp?: string;
      barcode?: string;
    }
  | {
      kind: 'receive';
      item: ScanItem;
      decodeLot?: string;
      decodeExp?: string;
      barcode?: string;
    };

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
  const [step, setStep] = useState<Step>({ kind: 'search' });
  const [samplesOpen, setSamplesOpen] = useState(false);
  const [photoName, setPhotoName] = useState<string | null>(null);
  const [receiveState, receiveAction, receivePending] = useActionState(
    receiveStockAction,
    {} as ScanActionState,
  );
  const [linkState, linkAction, linkPending] = useActionState(
    linkBarcodeAction,
    {} as ScanActionState,
  );
  const [createState, createAction, createPending] = useActionState(
    createOnReceiveAction,
    {} as ScanActionState,
  );
  const [, startTransition] = useTransition();
  const nameMatches = useMemo(
    () => (nameQuery.trim() ? searchByDisplayName(items, nameQuery) : []),
    [items, nameQuery],
  );

  function resetToSearch() {
    setStep({ kind: 'search' });
    setPhotoName(null);
    setScanValue('');
    setNameQuery('');
  }

  function openIdentified(
    item: ScanItem,
    opts: { decodeLot?: string; decodeExp?: string; barcode?: string; confirmFacts?: boolean },
  ) {
    if (mode === 'item-form' && onItemPicked) {
      onItemPicked(item.item_id);
      return;
    }
    if (opts.confirmFacts && isDrugGroup(item.product_group)) {
      setStep({
        kind: 'confirm-facts',
        item,
        decodeLot: opts.decodeLot,
        decodeExp: opts.decodeExp,
        barcode: opts.barcode,
      });
      return;
    }
    setStep({
      kind: 'identified',
      item,
      decodeLot: opts.decodeLot,
      decodeExp: opts.decodeExp,
      barcode: opts.barcode,
    });
  }

  function commitScan(raw: string) {
    const code = raw.trim();
    if (!code) return;
    const result = identifyFromScan(code, items);
    const decode = decodeScanSymbol(code);
    if (result.kind === 'exact') {
      openIdentified(result.item, {
        decodeLot: decode.lot,
        decodeExp: decode.expiresOn,
        barcode: code,
        confirmFacts: Boolean(decode.ndcDigits || decode.lot || decode.expiresOn),
      });
      return;
    }
    if (result.kind === 'unknown') {
      setStep({
        kind: 'unknown',
        barcode: result.barcode,
        decodeLot: decode.lot,
        decodeExp: decode.expiresOn,
        ndcDigits: decode.ndcDigits,
      });
    }
  }

  function startReceive(item: ScanItem, decodeLot?: string, decodeExp?: string, barcode?: string) {
    setPhotoName(null);
    setStep({ kind: 'receive', item, decodeLot, decodeExp, barcode });
  }

  if (receiveState.ok) {
    return (
      <section className="card" aria-label={P.scanOrTypeTitle}>
        <Banner kind="success" title={P.receiveSaved} />
        <div className="row-actions">
          <button type="button" className="btn btn-primary" onClick={resetToSearch}>
            {P.scanOrTypeTitle}
          </button>
          {receiveState.itemId ? (
            <Link href={`/app/inventory/${receiveState.itemId}`} className="btn btn-secondary">
              {P.viewDetails}
            </Link>
          ) : null}
        </div>
      </section>
    );
  }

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
                    onClick={() => openIdentified(m, {})}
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
              onClick={() => startReceive(step.item, step.decodeLot, step.decodeExp, step.barcode)}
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
              onClick={() =>
                setStep({
                  kind: 'identified',
                  item: step.item,
                  decodeLot: step.decodeLot,
                  decodeExp: step.decodeExp,
                  barcode: step.barcode,
                })
              }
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
              onClick={() =>
                setStep({
                  kind: 'create',
                  barcode: step.barcode,
                  decodeLot: step.decodeLot,
                  decodeExp: step.decodeExp,
                  ndcDigits: step.ndcDigits,
                })
              }
            >
              {P.createItemAndReceive}
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() =>
                setStep({
                  kind: 'link',
                  barcode: step.barcode,
                  decodeLot: step.decodeLot,
                  decodeExp: step.decodeExp,
                })
              }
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
                <button
                  type="submit"
                  className="scan-pick-row"
                  disabled={linkPending}
                  onClick={() => {
                    startTransition(() => {
                      startReceive(m, step.decodeLot, step.decodeExp, step.barcode);
                    });
                  }}
                >
                  <span className="scan-pick-label">{labelOf(m)}</span>
                </button>
              </form>
            ))}
          </div>
          {linkState.banner && !linkState.ok ? (
            <Banner kind="error" title={linkState.banner} />
          ) : null}
          <button type="button" className="btn btn-secondary" onClick={resetToSearch}>
            {P.cancel}
          </button>
        </div>
      ) : null}

      {step.kind === 'create' ? (
        <form
          action={(fd) => {
            const barcode = step.barcode;
            const decodeLot = step.decodeLot;
            const decodeExp = step.decodeExp;
            startTransition(async () => {
              const next = await createOnReceiveAction({}, fd);
              if (next.ok && next.itemId) {
                startReceive(
                  {
                    item_id: next.itemId,
                    item_name: String(fd.get('name') ?? 'Created item'),
                    manufacturer: String(fd.get('manufacturer') || '') || null,
                    product_group: (String(fd.get('product_group') || 'not_medication') ||
                      'not_medication') as ScanItem['product_group'],
                    strength: null,
                    dosage_form: null,
                    ndc: null,
                    barcodes: [barcode],
                    default_location_id: String(fd.get('default_location') || '') || null,
                  },
                  decodeLot,
                  decodeExp,
                  barcode,
                );
              } else if (next.banner) {
                createAction(fd);
              }
            });
          }}
        >
          <Banner kind="info" title={P.createItemAndReceive}>
            {step.barcode}
          </Banner>
          <input type="hidden" name="barcode" value={step.barcode} />
          <TextField name="name" label="Name" />
          <TextField name="manufacturer" label="Manufacturer" />
          <SelectField
            name="product_group"
            label="Product group"
            defaultValue="not_medication"
            options={[
              { value: 'not_medication', label: 'Supplies' },
              { value: 'perishables', label: 'Perishables' },
              { value: 'non_controlled_drug', label: 'Drug' },
            ]}
          />
          <input type="hidden" name="unit" value="each" />
          <SelectField
            name="default_location"
            label={P.receiveLocation}
            defaultValue={locations[0]?.id}
            options={locations.map((l) => ({ value: l.id, label: l.name }))}
          />
          <input type="hidden" name="reorder_point" value="0" />
          {createState.banner && !createState.ok ? (
            <Banner kind="error" title={createState.banner} />
          ) : null}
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
          />
          <SelectField
            name="location_id"
            label={P.receiveLocation}
            defaultValue={step.item.default_location_id ?? locations[0]?.id}
            options={locations.map((l) => ({ value: l.id, label: l.name }))}
            error={receiveState.errors?.location_id}
          />
          <TextField
            name="lot"
            label={P.receiveLot}
            defaultValue={step.decodeLot ?? ''}
            help={step.decodeLot ? P.receiveLotPrefillHelp : undefined}
          />
          <TextField
            name="expires_on"
            label={P.receiveExpiration}
            type="date"
            defaultValue={step.decodeExp ?? ''}
            help={step.decodeExp ? P.receiveExpirationPrefillHelp : undefined}
            error={receiveState.errors?.expires_on}
          />
          {/* Desktop: optional upload saved with the receipt only. No OCR here (addendum §3);
              lot and expiration stay typed unless the scanned barcode itself filled them. */}
          <div className="field">
            <span className="field-label">{P.labelPhoto}</span>
            <p className="help">{P.labelPhotoHelpDesktop}</p>
            {photoName ? (
              <div className="row-actions">
                <span>{photoName}</span>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setPhotoName(null)}
                >
                  {P.labelPhotoRemove}
                </button>
                <input
                  type="hidden"
                  name="attachment_path"
                  value={`receipts/local/${step.item.item_id}/${photoName}`}
                />
                <input type="hidden" name="attachment_content_type" value="image/jpeg" />
              </div>
            ) : (
              <label className="btn btn-secondary">
                {P.labelPhotoAddDesktop}
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  hidden
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) setPhotoName(file.name);
                  }}
                />
              </label>
            )}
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
