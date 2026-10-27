'use client';

import { formatNdc, NDC_PATTERNS, P, type NdcPattern } from '@pvs/shared';
import { useId, useRef, useState } from 'react';
import { FieldError } from './forms';

/**
 * PVS-028a addendum A2c (LAYOUT-028a §3.8b): the NDC dash-format pick for 10 bare digits. Nothing
 * is chosen and nothing is recommended; the format is never guessed. The LAYOUT-024 role-radios
 * pattern: one Tab stop, arrows move and check. The first radio carries the summary's link target.
 */
export function NdcFormatPicker({
  digits,
  chosen,
  error,
  onChoose,
}: {
  digits: string;
  chosen: NdcPattern | null;
  error?: string;
  onChoose: (p: NdcPattern) => void;
}) {
  const uid = useId();
  const refs = useRef<(HTMLDivElement | null)[]>([]);
  const checked = chosen ? NDC_PATTERNS.indexOf(chosen) : -1;
  const [focusIndex, setFocusIndex] = useState(0);
  const stop = checked >= 0 ? checked : focusIndex;
  const choose = (i: number, move: boolean) => {
    setFocusIndex(i);
    if (move) refs.current[i]?.focus();
    onChoose(NDC_PATTERNS[i]!);
  };
  const onKeyDown = (e: React.KeyboardEvent, i: number) => {
    const n = NDC_PATTERNS.length;
    let next: number | null = null;
    if (e.key === 'ArrowDown' || e.key === 'ArrowRight') next = (i + 1) % n;
    else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') next = (i - 1 + n) % n;
    if (next !== null) {
      e.preventDefault();
      choose(next, true);
    } else if (e.key === ' ' || e.key === 'Enter') {
      e.preventDefault();
      choose(i, false);
    }
  };
  return (
    <div className={`field pv-grp pv-ndcfmt${error ? ' has-error' : ''}`}>
      <span className="pv-lg" id={`${uid}-lg`}>
        {P.ndcFormatLegend}
      </span>
      <p className="help" id={`${uid}-help`}>
        {P.ndcFormatHelp}
      </p>
      <div id={`${uid}-err`}>
        <FieldError message={error} />
      </div>
      <div
        role="radiogroup"
        aria-labelledby={`${uid}-lg`}
        aria-describedby={[`${uid}-help`, error ? `${uid}-err` : null].filter(Boolean).join(' ')}
        aria-required="true"
        aria-invalid={error ? true : undefined}
        className="role-radios"
      >
        {NDC_PATTERNS.map((p, i) => {
          const shown = formatNdc(digits, p);
          return (
            <div key={p} className="role-option-wrap">
              <div
                ref={(el) => {
                  refs.current[i] = el;
                }}
                id={i === 0 ? 'field-ndc_format' : undefined}
                role="radio"
                aria-checked={p === chosen}
                aria-label={P.ndcFormatOption(shown, p)}
                tabIndex={i === stop ? 0 : -1}
                className="role-option"
                onClick={() => choose(i, false)}
                onKeyDown={(e) => onKeyDown(e, i)}
                onFocus={() => setFocusIndex(i)}
              >
                <span className="role-circle" aria-hidden="true" />
                <span className="pv-opt" aria-hidden="true">
                  <span className="role-label">{shown}</span>
                  <span className="help">{p}</span>
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
