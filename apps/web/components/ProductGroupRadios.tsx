'use client';

import { P, PRODUCT_GROUPS, type ProductGroup } from '@pvs/shared';
import { useId, useRef, useState } from 'react';
import { FieldError } from './forms';

/** COPY-028a G5 to G8: the hint under each group, keyed by the stored value. */
const HINT: Record<ProductGroup, string> = {
  not_medication: P.productGroupHint.supplies,
  perishables: P.productGroupHint.perishables,
  non_controlled_drug: P.productGroupHint.drug,
  controlled_drug: P.productGroupHint.controlled_drug,
};

/**
 * The Product group choice (LAYOUT-028a §3.1): an APG radio group like the Role choice, one Tab
 * stop, arrows move and check, nothing is checked until the person chooses. Each option has a hint.
 * The value goes out in a hidden input; the first radio carries the id the error summary links to.
 */
export function ProductGroupRadios({
  name,
  value,
  onChange,
  error,
  options = PRODUCT_GROUPS,
  legend = P.productGroup,
  hideLegend,
  radioRef,
}: {
  name: string;
  value: ProductGroup | null;
  onChange: (g: ProductGroup) => void;
  error?: string;
  /** PVS-028a addendum: Switch to offers only the other groups (S4), in G1 order. */
  options?: readonly ProductGroup[];
  legend?: string;
  /** Edit's Product group card already has the heading (LAYOUT-028a §3.10). */
  hideLegend?: boolean;
  /** Called with the checked (or first) radio, so a caller can move focus to it. */
  radioRef?: (el: HTMLDivElement | null) => void;
}) {
  const uid = useId();
  const labelId = `${uid}-label`;
  const errId = `${uid}-err`;
  const refs = useRef<(HTMLDivElement | null)[]>([]);
  const checked = value ? options.indexOf(value) : -1;
  const [focusIndex, setFocusIndex] = useState(checked >= 0 ? checked : 0);
  const stop = checked >= 0 ? checked : focusIndex;

  const choose = (i: number) => {
    setFocusIndex(i);
    refs.current[i]?.focus();
    onChange(options[i]!);
  };
  const onKeyDown = (e: React.KeyboardEvent, i: number) => {
    const n = options.length;
    let next: number | null = null;
    if (e.key === 'ArrowDown' || e.key === 'ArrowRight') next = (i + 1) % n;
    else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') next = (i - 1 + n) % n;
    if (next !== null) {
      e.preventDefault();
      choose(next);
      return;
    }
    if (e.key === ' ' || e.key === 'Enter') {
      e.preventDefault(); // Enter doesn't submit from inside the group
      choose(i);
    }
  };

  return (
    <div className={`field pv-grp${error ? ' has-error' : ''}`}>
      <span className={hideLegend ? 'visually-hidden' : 'pv-lg'} id={labelId}>
        {legend}
      </span>
      <div id={errId}>
        <FieldError message={error} />
      </div>
      <div
        role="radiogroup"
        aria-labelledby={labelId}
        aria-describedby={error ? errId : undefined}
        aria-required="true"
        aria-invalid={error ? true : undefined}
        className="role-radios"
      >
        {options.map((g, i) => (
          <div key={g} className="role-option-wrap">
            <div
              ref={(el) => {
                refs.current[i] = el;
                if (radioRef && i === stop) radioRef(el);
              }}
              id={i === 0 ? `field-${name}` : undefined}
              role="radio"
              aria-checked={g === value}
              aria-describedby={`${uid}-hint-${i}`}
              tabIndex={i === stop ? 0 : -1}
              className="role-option"
              onClick={() => choose(i)}
              onKeyDown={(e) => onKeyDown(e, i)}
              onFocus={() => setFocusIndex(i)}
            >
              <span className="role-circle" aria-hidden="true" />
              <span className="pv-opt">
                <span className="role-label">{P.productGroups[g]}</span>
                <span className="help" id={`${uid}-hint-${i}`}>
                  {HINT[g]}
                </span>
              </span>
            </div>
          </div>
        ))}
      </div>
      <input type="hidden" name={name} value={value ?? ''} />
    </div>
  );
}
