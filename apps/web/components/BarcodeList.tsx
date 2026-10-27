'use client';

import { P } from '@pvs/shared';
import { useRef } from 'react';
import { FieldError } from './forms';
import { Icon } from './ui';

/**
 * The scan-or-type step for barcodes (LAYOUT-028a §3.3), a standalone component so the phone's
 * camera step can later sit beside it. Typing and a desktop USB scanner (which types, then presses
 * Enter) both work: Enter adds a row and focuses it instead of submitting. Removing a row moves
 * focus to the next row, or to Add barcode. There is always at least one row; blank rows are
 * ignored on Save (the form cleans them).
 */
export function BarcodeList({
  name,
  values,
  onChange,
  error,
  errorRow,
  onCommit,
  rowNotes,
}: {
  /** Field name for each row in the form data. */
  name: string;
  values: string[];
  onChange: (next: string[]) => void;
  /** The server's message about a taken barcode. */
  error?: string;
  /** Index of the row the message belongs to. */
  errorRow: number | null;
  /** PVS-028a addendum A2c: a row was committed (the scanner's Enter, or typing and leaving it). */
  onCommit?: (i: number, value: string) => void;
  /** A small line under a row (P5o "NDC … read from this barcode."). */
  rowNotes?: Record<number, string>;
}) {
  const inputs = useRef<(HTMLInputElement | null)[]>([]);
  const addRef = useRef<HTMLButtonElement>(null);
  const focusAfter = useRef<number | 'add' | null>(null);
  const committed = useRef<Map<number, string>>(new Map());
  const commit = (i: number, value: string) => {
    if (!onCommit || !value.trim() || committed.current.get(i) === value) return;
    committed.current.set(i, value);
    onCommit(i, value);
  };

  // Focus is applied after the row list re-renders.
  const flush = () => {
    const t = focusAfter.current;
    focusAfter.current = null;
    queueMicrotask(() =>
      window.requestAnimationFrame(() => {
        if (t === 'add') addRef.current?.focus();
        else if (typeof t === 'number') inputs.current[t]?.focus();
      }),
    );
  };

  const add = (after: number) => {
    const next = [...values];
    next.splice(after + 1, 0, '');
    focusAfter.current = after + 1;
    onChange(next);
    flush();
  };
  const remove = (i: number) => {
    if (values.length === 1) {
      focusAfter.current = 0;
      onChange(['']);
    } else {
      const next = values.filter((_, k) => k !== i);
      focusAfter.current = i < next.length ? i : 'add';
      onChange(next);
    }
    flush();
  };

  const rowWithError = errorRow !== null && errorRow < values.length ? errorRow : error ? 0 : -1;
  return (
    <div className="pv-bc">
      {values.map((v, i) => {
        const hasError = !!error && i === rowWithError;
        return (
          <div key={i} className={`field${hasError ? ' has-error' : ''}`}>
            <label
              htmlFor={
                i === rowWithError || (rowWithError < 0 && i === 0) ? 'field-barcodes' : `bc-${i}`
              }
              className="visually-hidden"
            >
              {P.barcodeLabel(i + 1)}
            </label>
            <div id={hasError ? 'err-barcodes' : undefined}>
              {hasError ? <FieldError message={error} /> : null}
            </div>
            <div className="pv-bcrow">
              <input
                ref={(el) => {
                  inputs.current[i] = el;
                }}
                id={
                  i === rowWithError || (rowWithError < 0 && i === 0) ? 'field-barcodes' : `bc-${i}`
                }
                name={name}
                className="input"
                value={v}
                autoComplete="off"
                spellCheck={false}
                aria-invalid={hasError ? true : undefined}
                aria-describedby={hasError ? 'err-barcodes' : undefined}
                onChange={(e) => onChange(values.map((x, k) => (k === i ? e.target.value : x)))}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    commit(i, e.currentTarget.value);
                    add(i);
                  }
                }}
                onBlur={(e) => commit(i, e.currentTarget.value)}
              />
              <button
                type="button"
                className="icon-button"
                aria-label={P.removeBarcode(i + 1)}
                onClick={() => remove(i)}
              >
                <Icon name="x" />
              </button>
            </div>
            {rowNotes?.[i] ? <p className="pv-bcnote">{rowNotes[i]}</p> : null}
          </div>
        );
      })}
      <div>
        <button
          ref={addRef}
          type="button"
          className="btn btn-tertiary"
          onClick={() => add(values.length - 1)}
        >
          <Icon name="plus" />
          {P.addBarcode}
        </button>
      </div>
    </div>
  );
}
