'use client';

import {
  ADJUST_REASONS,
  P,
  showAdjustCount,
  validateAdjustCountForm,
  type AdjustLotChoice,
  type ProductGroup,
  type Role,
} from '@pvs/shared';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  adjustCountAction,
  type AdjustActionState,
} from '@/app/app/(shell)/inventory/adjustActions';
import { CancelButton, Dialog } from './Dialog';
import { ErrorSummary, Field, SelectField, SubmitButton, TextField, useFormAction } from './forms';
import { Banner } from './ui';

export interface AdjustCountLot {
  stock_lot_id: string;
  lot_number: string;
  location_id: string | null;
  location_name: string;
  on_hand: number;
}

export function AdjustCountButton({
  itemId,
  productGroup,
  role,
  lots,
}: {
  itemId: string;
  productGroup: ProductGroup;
  role: Role;
  lots: AdjustCountLot[];
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLButtonElement>(null);
  if (!showAdjustCount(role, productGroup) || lots.length === 0) return null;
  const close = () => {
    setOpen(false);
    requestAnimationFrame(() => {
      if (ref.current?.isConnected) ref.current.focus();
    });
  };
  return (
    <>
      <button ref={ref} type="button" className="btn btn-secondary" onClick={() => setOpen(true)}>
        {P.adjustCount}
      </button>
      {open ? <AdjustCountDialog itemId={itemId} lots={lots} onClose={close} /> : null}
    </>
  );
}

function AdjustCountDialog({
  itemId,
  lots,
  onClose,
}: {
  itemId: string;
  lots: AdjustCountLot[];
  onClose: () => void;
}) {
  const router = useRouter();
  const first = lots[0];
  const [lotId, setLotId] = useState(first?.stock_lot_id ?? '');
  const selected = lots.find((l) => l.stock_lot_id === lotId) ?? first;
  const [locationId, setLocationId] = useState(selected?.location_id ?? '');
  const [mode, setMode] = useState<'new_count' | 'change_by'>('new_count');
  const [clientErrors, setClientErrors] = useState<Record<string, string>>({});
  const [state, onSubmit, pending] = useFormAction(adjustCountAction, {} as AdjustActionState);
  const errors = { ...clientErrors, ...(state.errors ?? {}) };

  const lotChoice: AdjustLotChoice | null = selected
    ? {
        stock_lot_id: selected.stock_lot_id,
        location_id: selected.location_id,
        on_hand: selected.on_hand,
      }
    : null;

  const locationOptions =
    selected?.location_id != null
      ? [{ value: selected.location_id, label: selected.location_name }]
      : [];

  const reasonOptions = useMemo(
    () =>
      ADJUST_REASONS.map((r) => ({
        value: r,
        label: P.movementReasons[r],
      })),
    [],
  );

  useEffect(() => {
    if (!state.ok) return;
    onClose();
    router.replace(`/app/inventory/${itemId}?saved=count`);
    router.refresh();
  }, [state.ok, state.stamp, itemId, onClose, router]);

  return (
    <Dialog open onClose={onClose} title={P.adjustCount}>
      <form
        className="form-stack"
        noValidate
        onSubmit={(e) => {
          const data = new FormData(e.currentTarget);
          const next = validateAdjustCountForm(
            {
              stock_lot_id: String(data.get('stock_lot_id') ?? ''),
              location_id: String(data.get('location_id') ?? ''),
              mode: String(data.get('mode') ?? ''),
              quantity: String(data.get('quantity') ?? ''),
              reason: String(data.get('reason') ?? ''),
              note: String(data.get('note') ?? ''),
            },
            lotChoice,
          );
          setClientErrors(next);
          if (Object.keys(next).length) {
            e.preventDefault();
            return;
          }
          setClientErrors({});
          onSubmit(e);
        }}
      >
        <input type="hidden" name="item_id" value={itemId} />
        <ErrorSummary
          errors={errors}
          order={['lot', 'location', 'quantity', 'reason']}
          labels={{
            lot: P.adjustLot,
            location: P.adjustLocation,
            quantity: mode === 'new_count' ? P.adjustNewCount : P.adjustChangeBy,
            reason: P.adjustReason,
          }}
          focusKey={state.stamp}
        />
        {state.banner && !state.ok ? <Banner kind="error" title={state.banner} /> : null}
        <SelectField
          name="stock_lot_id"
          label={P.adjustLot}
          error={errors.lot}
          options={lots.map((l) => ({
            value: l.stock_lot_id,
            label: `${l.lot_number} / ${l.location_name}`,
          }))}
          defaultValue={lotId}
          onChange={(v) => {
            setLotId(v);
            const lot = lots.find((l) => l.stock_lot_id === v);
            setLocationId(lot?.location_id ?? '');
          }}
        />
        <SelectField
          key={`${lotId}:${locationId}`}
          name="location_id"
          label={P.adjustLocation}
          error={
            errors.location ?? (selected?.location_id == null ? P.adjustLocationGone : undefined)
          }
          options={locationOptions}
          defaultValue={locationId}
          onChange={setLocationId}
        />
        <div className="radio-row" role="radiogroup" aria-label={P.adjustBy}>
          <label className="radio">
            <input
              type="radio"
              name="mode"
              value="new_count"
              checked={mode === 'new_count'}
              onChange={() => setMode('new_count')}
            />
            {P.adjustNewCount}
          </label>
          <label className="radio">
            <input
              type="radio"
              name="mode"
              value="change_by"
              checked={mode === 'change_by'}
              onChange={() => setMode('change_by')}
            />
            {P.adjustChangeBy}
          </label>
        </div>
        <TextField
          name="quantity"
          label={mode === 'new_count' ? P.adjustNewCount : P.adjustChangeBy}
          error={errors.quantity}
          extra={{ required: true, inputMode: 'numeric' }}
        />
        <SelectField
          name="reason"
          label={P.adjustReason}
          error={errors.reason}
          placeholder={P.adjustReason}
          options={reasonOptions}
        />
        <Field name="note" label={P.adjustNote}>
          {({ id, describedBy }) => (
            <textarea id={id} name="note" className="textarea" aria-describedby={describedBy} />
          )}
        </Field>
        <div className="dialog-actions">
          <SubmitButton pending={pending}>{P.adjustSave}</SubmitButton>
          <CancelButton onClick={onClose} />
        </div>
      </form>
    </Dialog>
  );
}
