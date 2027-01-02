'use client';

import {
  P,
  completeDispenseCode,
  dispenseItemLabel,
  dispenseLotOptionLabel,
  dispenseSearchDetails,
  formatDate,
  preselectDispenseLot,
  showDispense,
  unitCount,
  validateDispenseFormWithUnit,
  type DispenseSearchItem,
  type ProductGroup,
  type Role,
} from '@pvs/shared';
import { useRouter } from 'next/navigation';
import { useEffect, useId, useRef, useState } from 'react';
import {
  dispenseAction,
  loadDispenseLotsAction,
  searchDispenseItemsAction,
  type DispenseActionState,
  type DispenseLotsState,
} from '@/app/app/(shell)/dispenseActions';
import { CancelButton, Dialog } from './Dialog';
import { ErrorSummary, Field, SelectField, SubmitButton, useFormAction } from './forms';
import { Banner, ExpiryTag, ProductGroupBadge } from './ui';

type LotRow = NonNullable<DispenseLotsState['lots']>[number];

function newRequestId() {
  return crypto.randomUUID();
}

export function DispenseHomeButton({ role }: { role: Role }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLButtonElement>(null);
  if (!role) return null;
  const close = () => {
    setOpen(false);
    requestAnimationFrame(() => {
      if (ref.current?.isConnected) ref.current.focus();
      else document.querySelector('h1')?.focus();
    });
  };
  return (
    <>
      <button
        ref={ref}
        type="button"
        className="btn btn-primary"
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
      >
        {P.dispense}
      </button>
      {open ? <DispenseDialog source="home" onClose={close} /> : null}
    </>
  );
}

export function DispenseItemButton({
  itemId,
  productGroup,
  role,
  lots,
  unit,
  itemName,
  manufacturer,
  strength,
  dosageForm,
}: {
  itemId: string;
  productGroup: ProductGroup;
  role: Role;
  lots: { stock_lot_id: string }[];
  unit: string;
  itemName: string;
  manufacturer: string | null;
  strength: string | null;
  dosageForm: string | null;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLButtonElement>(null);
  if (!showDispense(role, productGroup) || lots.length === 0) return null;
  const close = () => {
    setOpen(false);
    requestAnimationFrame(() => {
      if (ref.current?.isConnected) ref.current.focus();
      else document.querySelector('h1')?.focus();
    });
  };
  return (
    <>
      <button
        ref={ref}
        type="button"
        className="btn btn-primary"
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
      >
        {P.dispense}
      </button>
      {open ? (
        <DispenseDialog
          source="item"
          itemId={itemId}
          unit={unit}
          itemName={itemName}
          manufacturer={manufacturer}
          productGroup={productGroup}
          strength={strength}
          dosageForm={dosageForm}
          onClose={close}
        />
      ) : null}
    </>
  );
}

function DispenseDialog({
  source,
  itemId,
  unit,
  itemName,
  manufacturer,
  productGroup,
  strength,
  dosageForm,
  onClose,
}: {
  source: 'home' | 'item';
  itemId?: string;
  unit?: string;
  itemName?: string;
  manufacturer?: string | null;
  productGroup?: ProductGroup;
  strength?: string | null;
  dosageForm?: string | null;
  onClose: () => void;
}) {
  const router = useRouter();
  const searchRef = useRef<HTMLInputElement>(null);
  const lotFocusRef = useRef<HTMLSelectElement | null>(null);
  const qtyRef = useRef<HTMLInputElement>(null);
  const itemTextRef = useRef<HTMLParagraphElement>(null);
  const successRef = useRef<HTMLDivElement>(null);
  const bannerRef = useRef<HTMLDivElement>(null);
  const searchSeq = useRef(0);
  const statusId = useId();
  const listId = useId();
  const warnId = useId();
  const unitId = useId();
  const blockId = useId();

  const [view, setView] = useState<'search' | 'dispense'>(
    source === 'home' ? 'search' : 'dispense',
  );
  const [query, setQuery] = useState('');
  const [keptQuery, setKeptQuery] = useState('');
  const [results, setResults] = useState<DispenseSearchItem[]>([]);
  const [matchCount, setMatchCount] = useState(0);
  const [listOpen, setListOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState(false);
  const [status, setStatus] = useState('');
  const [selected, setSelected] = useState<DispenseSearchItem | null>(
    itemId
      ? {
          item_id: itemId,
          item_name: itemName ?? '',
          manufacturer: manufacturer ?? null,
          product_group: productGroup ?? 'not_medication',
          strength: strength ?? null,
          dosage_form: dosageForm ?? null,
          ndc: null,
          unit: unit ?? '',
          barcodes: [],
          has_stock: true,
        }
      : null,
  );
  const [lots, setLots] = useState<LotRow[]>([]);
  const [lotsLoading, setLotsLoading] = useState(source === 'item');
  const [lotId, setLotId] = useState('');
  const [quantity, setQuantity] = useState('');
  const [note, setNote] = useState('');
  const [clientErrors, setClientErrors] = useState<Record<string, string>>({});
  const [requestId, setRequestId] = useState(newRequestId);
  const [controlled, setControlled] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [userMovedFocus, setUserMovedFocus] = useState(false);
  const [state, onSubmit, pending] = useFormAction(dispenseAction, {} as DispenseActionState);
  const attemptedRequestId = useRef<string | null>(null);
  const errors = { ...clientErrors, ...(state.errors ?? {}) };
  const selectedLot = lots.find((l) => l.stock_lot_id === lotId) ?? null;
  const expired = selectedLot?.expiry_tag === 'expired';
  const deleted = selectedLot != null && selectedLot.location_id == null;
  const noStock = view === 'dispense' && !lotsLoading && lots.length === 0;
  const blocked = deleted || noStock || controlled;
  const shown = results.slice(0, 8);
  const liveStatus =
    expired && selectedLot
      ? `${P.dispenseExpiredTitle} ${P.dispenseExpiredBody(selectedLot.lot_number, formatDate(selectedLot.expires_on ?? ''))}`
      : status;

  const initialFocusRef = view === 'search' ? searchRef : selectedLot ? qtyRef : lotFocusRef;

  const loadLots = async (id: string) => {
    setLotsLoading(true);
    setLoadError(null);
    setStatus(P.loading);
    const res = await loadDispenseLotsAction(id);
    setLotsLoading(false);
    if (!res.ok) {
      setControlled(Boolean(res.controlled));
      setLoadError(res.error ?? P.dispenseNotAllowed);
      setLots([]);
      setLotId('');
      setStatus('');
      return;
    }
    const nextLots = res.lots ?? [];
    setLots(nextLots);
    setControlled(false);
    const pre = preselectDispenseLot(nextLots);
    setLotId(pre?.stock_lot_id ?? '');
    setStatus('');
    if (res.item) {
      setSelected({
        item_id: res.item.id,
        item_name: res.item.name,
        manufacturer: res.item.manufacturer,
        product_group: res.item.product_group,
        strength: res.item.strength,
        dosage_form: res.item.dosage_form,
        ndc: null,
        unit: res.item.unit,
        barcodes: [],
        has_stock: nextLots.length > 0,
      });
    }
  };

  const pickItem = (item: DispenseSearchItem, allowEmpty = false) => {
    if (!item.has_stock && !allowEmpty) return;
    setSelected(item);
    setView('dispense');
    setListOpen(false);
    setKeptQuery(query);
    setQuantity('');
    setNote('');
    setClientErrors({});
    setRequestId(newRequestId());
    setUserMovedFocus(false);
    void loadLots(item.item_id);
    requestAnimationFrame(() => itemTextRef.current?.focus());
  };

  const runSearch = (raw: string) => {
    const q = raw.trim();
    const seq = ++searchSeq.current;
    if (!q) {
      setResults([]);
      setMatchCount(0);
      setListOpen(false);
      setActive(-1);
      setSearchError(false);
      setSearching(false);
      setStatus('');
      return;
    }
    setSearching(true);
    setStatus(P.loading);
    window.setTimeout(() => {
      void searchDispenseItemsAction(q).then((res) => {
        if (seq !== searchSeq.current) return;
        setSearching(false);
        if (!res.ok) {
          setSearchError(true);
          setResults([]);
          setStatus(P.loadFailed);
          return;
        }
        setSearchError(false);
        const items = res.items ?? [];
        setResults(items);
        setMatchCount(res.matchCount ?? items.length);
        if (res.autoSelectId) {
          const hit = items.find((i) => i.item_id === res.autoSelectId);
          if (hit) {
            pickItem(hit, true);
            return;
          }
        }
        setListOpen(items.length > 0);
        setActive(-1);
        setStatus(
          items.length === 0
            ? P.dispenseNoResults(q)
            : P.dispenseItemsFound(res.matchCount ?? items.length),
        );
      });
    }, 150);
  };

  useEffect(() => {
    if (source !== 'item' || !itemId) return;
    let cancelled = false;
    void loadDispenseLotsAction(itemId).then((res) => {
      if (cancelled) return;
      setLotsLoading(false);
      if (!res.ok) {
        setControlled(Boolean(res.controlled));
        setLoadError(res.error ?? P.dispenseNotAllowed);
        setLots([]);
        setLotId('');
        setStatus('');
        return;
      }
      const nextLots = res.lots ?? [];
      setLots(nextLots);
      setControlled(false);
      const pre = preselectDispenseLot(nextLots);
      setLotId(pre?.stock_lot_id ?? '');
      setStatus('');
      if (res.item) {
        setSelected({
          item_id: res.item.id,
          item_name: res.item.name,
          manufacturer: res.item.manufacturer,
          product_group: res.item.product_group,
          strength: res.item.strength,
          dosage_form: res.item.dosage_form,
          ndc: null,
          unit: res.item.unit,
          barcodes: [],
          has_stock: nextLots.length > 0,
        });
      }
    });
    return () => {
      cancelled = true;
    };
  }, [source, itemId]);

  useEffect(() => {
    lotFocusRef.current = document.getElementById(
      'field-stock_lot_id_ui',
    ) as HTMLSelectElement | null;
  }, [lots, lotId, lotsLoading, view]);

  useEffect(() => {
    if (state.ok) {
      router.refresh();
      requestAnimationFrame(() => successRef.current?.focus());
    } else if (state.banner) {
      requestAnimationFrame(() => bannerRef.current?.focus());
    }
  }, [state.ok, state.stamp, state.banner, router]);

  useEffect(() => {
    if (!state.refreshLots || !selected) return;
    let cancelled = false;
    void loadDispenseLotsAction(selected.item_id).then((res) => {
      if (cancelled || !res.ok) return;
      const nextLots = res.lots ?? [];
      setLots(nextLots);
      const still = nextLots.find((l) => l.stock_lot_id === lotId);
      if (!still) setLotId(preselectDispenseLot(nextLots)?.stock_lot_id ?? '');
    });
    return () => {
      cancelled = true;
    };
    // Reload lots after a field refusal.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.stamp, state.refreshLots]);

  useEffect(() => {
    if (view !== 'dispense' || lotsLoading || userMovedFocus || state.ok) return;
    if (selectedLot) qtyRef.current?.focus();
    else lotFocusRef.current?.focus();
  }, [view, lotsLoading, selectedLot, userMovedFocus, state.ok]);

  const changeItem = () => {
    setView('search');
    setSelected(null);
    setLots([]);
    setLotId('');
    setQuantity('');
    setNote('');
    setClientErrors({});
    setQuery(keptQuery);
    setRequestId(newRequestId());
    runSearch(keptQuery);
    requestAnimationFrame(() => {
      searchRef.current?.focus();
      searchRef.current?.select();
    });
  };

  const onSearchKey = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (lotsLoading) {
      e.preventDefault();
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (!shown.length) return;
      setListOpen(true);
      setActive((i) => (i < 0 ? 0 : Math.min(shown.length - 1, i + 1)));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((i) => (i <= 0 ? 0 : i - 1));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (active >= 0 && shown[active]?.has_stock) {
        pickItem(shown[active]!);
        return;
      }
      const complete = completeDispenseCode(query);
      if (complete) {
        const exact = results.filter(
          (i) =>
            i.barcodes.includes(complete.barcode) ||
            (complete.ndcDigits && i.ndc && i.ndc.replace(/\D/g, '') === complete.ndcDigits),
        );
        if (exact.length === 1) {
          pickItem(exact[0]!, true);
          return;
        }
      }
      const nameHits = shown.filter(
        (i) => dispenseItemLabel(i).toLowerCase() === query.trim().toLowerCase(),
      );
      if (nameHits.length === 1 && nameHits[0]!.has_stock) {
        pickItem(nameHits[0]!);
        return;
      }
      if (shown.length) {
        setListOpen(true);
        setActive(0);
      } else {
        setStatus(P.dispenseNoResults(query.trim()));
      }
    } else if (e.key === 'Tab') {
      setListOpen(false);
    } else if (e.key === 'Escape' && listOpen) {
      e.preventDefault();
      e.stopPropagation();
      setListOpen(false);
    }
  };

  const label = selected ? dispenseItemLabel(selected) : '';
  const unitLabel = selected?.unit ?? unit ?? '';
  const helper = selectedLot
    ? P.dispenseQuantityHelpOnHand(unitCount(selectedLot.on_hand, unitLabel))
    : P.dispenseQuantityHelp;

  const close = () => {
    if (pending) return;
    onClose();
  };

  return (
    <Dialog
      open
      onClose={close}
      title={P.dispense}
      initialFocusRef={initialFocusRef}
      closeLocked={pending}
    >
      <div id={statusId} role="status" aria-live="polite" className="visually-hidden">
        {liveStatus}
      </div>
      {state.ok && state.saved ? (
        <div className="form-stack">
          <div ref={successRef} tabIndex={-1}>
            <Banner
              kind="success"
              title={P.dispenseSaved(
                unitCount(state.saved.amount, state.saved.unit),
                label || state.saved.item,
                state.saved.lot,
                state.saved.location,
                unitCount(state.saved.remaining, state.saved.unit),
              )}
              live={false}
            >
              {P.dispenseSavedHelp}
            </Banner>
          </div>
          <div className="dialog-actions">
            <button type="button" className="btn btn-primary" onClick={close}>
              {P.dispenseDone}
            </button>
          </div>
        </div>
      ) : view === 'search' ? (
        <div className="form-stack">
          <Field name="dispense_item" label={P.col.item} help={P.dispenseSearchHelp}>
            {({ id, describedBy }) => (
              <input
                ref={searchRef}
                id={id}
                className="input"
                role="combobox"
                aria-autocomplete="list"
                aria-expanded={listOpen}
                aria-controls={listId}
                aria-activedescendant={active >= 0 ? `${listId}-${active}` : undefined}
                aria-describedby={describedBy}
                placeholder={P.dispenseSearchPlaceholder}
                autoComplete="off"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  runSearch(e.target.value);
                }}
                onKeyDown={onSearchKey}
              />
            )}
          </Field>
          {searchError ? (
            <Banner kind="error" title={P.loadFailed}>
              <button type="button" className="btn btn-secondary" onClick={() => runSearch(query)}>
                {P.tryAgain}
              </button>
            </Banner>
          ) : null}
          {query.trim() && !searching && !searchError && results.length === 0 ? (
            <p>{P.dispenseNoResults(query.trim())}</p>
          ) : null}
          {listOpen && shown.length ? (
            <ul id={listId} role="listbox" aria-label={P.col.item} className="dispense-results">
              {shown.map((item, i) => {
                const disabled = !item.has_stock;
                return (
                  <li
                    key={item.item_id}
                    id={`${listId}-${i}`}
                    role="option"
                    aria-selected={active === i}
                    aria-disabled={disabled || undefined}
                    className={`scan-pick-row${active === i ? ' is-active' : ''}${disabled ? ' is-disabled' : ''}`}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => pickItem(item)}
                  >
                    <span className="scan-pick-label">{dispenseItemLabel(item)}</span>
                    <span className="muted">{dispenseSearchDetails(item)}</span>
                    {disabled ? <span className="muted">{P.dispenseNoStockRow}</span> : null}
                  </li>
                );
              })}
            </ul>
          ) : null}
          {matchCount > 8 ? <p className="help">{P.dispenseShowing(matchCount)}</p> : null}
          <div className="dialog-actions">
            <CancelButton onClick={close} />
          </div>
        </div>
      ) : (
        <form
          className="form-stack"
          noValidate
          onSubmit={(e) => {
            if (pending || blocked) {
              e.preventDefault();
              return;
            }
            const retry = attemptedRequestId.current === requestId;
            const next = validateDispenseFormWithUnit(
              { stock_lot_id: lotId, quantity, note },
              selectedLot,
              unitLabel,
              { checkOnHand: !retry },
            );
            setClientErrors(next);
            if (Object.keys(next).length) {
              e.preventDefault();
              return;
            }
            setClientErrors({});
            attemptedRequestId.current = requestId;
            onSubmit(e);
          }}
        >
          <input type="hidden" name="item_id" value={selected?.item_id ?? ''} />
          <input type="hidden" name="stock_lot_id" value={lotId} />
          <input type="hidden" name="client_request_id" value={requestId} />
          <input type="hidden" name="quantity" value={quantity} />
          <input type="hidden" name="note" value={note} />
          <ErrorSummary
            errors={errors}
            order={['lot', 'quantity']}
            labels={{ lot: P.adjustLot, quantity: P.dispenseQuantity }}
            focusKey={state.stamp}
          />
          {state.banner && !state.ok ? (
            <div ref={bannerRef} tabIndex={-1}>
              <Banner kind="error" title={state.banner} />
            </div>
          ) : null}
          {loadError ? <Banner kind="error" title={loadError} /> : null}
          <div className="field">
            <p className="font-small-600">{P.col.item}</p>
            <p ref={itemTextRef} className="readonly-value" tabIndex={-1}>
              <span style={{ fontWeight: 600 }}>{label}</span>
              {selected?.manufacturer ? (
                <span className="muted"> {selected.manufacturer}</span>
              ) : null}
              {controlled ? <ProductGroupBadge group="controlled_drug" /> : null}
            </p>
            {source === 'home' ? (
              <button type="button" className="btn btn-secondary" onClick={changeItem}>
                {P.dispenseChangeItem}
              </button>
            ) : (
              <input type="hidden" name="item_id_ro" value={selected?.item_id ?? ''} />
            )}
          </div>
          {lotsLoading ? <p>{P.loading}</p> : null}
          {noStock ? (
            <p id={blockId}>{source === 'home' ? P.dispenseNoStock : P.dispenseNoStockDetail}</p>
          ) : null}
          {noStock ? null : (
            <SelectField
              key={`${selected?.item_id ?? ''}:${lots.map((l) => l.stock_lot_id).join(',')}:${lotId}`}
              name="stock_lot_id_ui"
              label={P.adjustLot}
              error={errors.lot ?? (deleted ? P.adjustLocationGone : undefined)}
              extraDescribedBy={expired ? warnId : undefined}
              placeholder={P.dispenseLotPlaceholder}
              defaultValue={lotId}
              disabled={pending}
              options={lots.map((l) => ({
                value: l.stock_lot_id,
                label: dispenseLotOptionLabel({
                  lot_number: l.lot_number,
                  location_name: l.location_name,
                  expires_on: l.expires_on,
                  on_hand: l.on_hand,
                  unit: unitLabel,
                  expired: l.expiry_tag === 'expired',
                }),
              }))}
              onChange={(v) => {
                setLotId(v);
                setClientErrors((prev) => {
                  const next = { ...prev };
                  delete next.lot;
                  delete next.quantity;
                  return next;
                });
              }}
            />
          )}
          {expired && selectedLot ? (
            <div id={warnId}>
              <Banner kind="warning" title={P.dispenseExpiredTitle} live={false}>
                {P.dispenseExpiredBody(
                  selectedLot.lot_number,
                  formatDate(selectedLot.expires_on ?? ''),
                )}
              </Banner>
              <ExpiryTag tag="expired" />
            </div>
          ) : null}
          <div className="field">
            <p className="font-small-600">{P.location}</p>
            <p className="readonly-value">
              {selectedLot ? selectedLot.location_name : P.dispenseLocationAfterLot}
            </p>
            <p className="help">{P.dispenseLocationFollows}</p>
          </div>
          <Field name="quantity" label={P.dispenseQuantity} help={helper} error={errors.quantity}>
            {({ id, describedBy }) => (
              <div className="pv-suffix">
                <input
                  ref={qtyRef}
                  id={id}
                  className="input"
                  inputMode="numeric"
                  value={quantity}
                  readOnly={pending}
                  aria-describedby={[describedBy, unitId].filter(Boolean).join(' ')}
                  aria-invalid={errors.quantity ? true : undefined}
                  onChange={(e) => {
                    setQuantity(e.target.value);
                    setClientErrors((prev) => {
                      const next = { ...prev };
                      delete next.quantity;
                      return next;
                    });
                  }}
                  onFocus={() => setUserMovedFocus(true)}
                />
                <span id={unitId}>{unitLabel}</span>
              </div>
            )}
          </Field>
          <Field name="note" label={P.adjustNote} help={P.dispenseNoteHint}>
            {({ id, describedBy }) => (
              <textarea
                id={id}
                className="textarea"
                value={note}
                readOnly={pending}
                aria-describedby={describedBy}
                onChange={(e) => setNote(e.target.value)}
              />
            )}
          </Field>
          <div className="dialog-actions">
            <SubmitButton
              pending={pending}
              forceDisabled={blocked}
              describedBy={noStock ? blockId : deleted ? 'err-stock_lot_id_ui' : undefined}
            >
              {P.dispenseSave}
            </SubmitButton>
            <CancelButton onClick={close} />
          </div>
        </form>
      )}
    </Dialog>
  );
}
