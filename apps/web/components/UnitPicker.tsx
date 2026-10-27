'use client';

import { P, unitOptions, UNIT_OTHER, type ProductGroup } from '@pvs/shared';
import { Field } from './forms';

/**
 * PVS-028a addendum A2b (LAYOUT-028a §3.9): the Unit select with the group's list and "Other unit",
 * which opens Unit name under it. Focus never jumps on change (arrow-key browsing of a select).
 * Switching back to a list unit hides Unit name and keeps its text until Save.
 */
export function UnitPicker({
  group,
  unit,
  customUnit,
  onUnit,
  onCustomUnit,
  errors,
}: {
  group: ProductGroup | null;
  unit: string;
  customUnit: string;
  onUnit: (u: string) => void;
  onCustomUnit: (u: string) => void;
  errors: { unit?: string; custom_unit?: string };
}) {
  const options = unitOptions(group);
  const other = unit === UNIT_OTHER;
  return (
    <>
      <Field name="unit" label={P.unit} help={P.unitHelp} error={errors.unit}>
        {({ id, describedBy }) => (
          <select
            id={id}
            name="unit"
            className="select"
            value={unit}
            aria-required="true"
            aria-describedby={describedBy}
            aria-invalid={errors.unit ? true : undefined}
            onChange={(e) => onUnit(e.target.value)}
          >
            <option value="" />
            {options.map((u) => (
              <option key={u} value={u}>
                {u}
              </option>
            ))}
            <option value={UNIT_OTHER}>{P.unitOther}</option>
          </select>
        )}
      </Field>
      {other ? (
        <Field
          name="custom_unit"
          label={P.customUnit}
          help={P.customUnitHelp}
          error={errors.custom_unit}
        >
          {({ id, describedBy }) => (
            <input
              id={id}
              name="custom_unit"
              className="input"
              value={customUnit}
              autoComplete="off"
              aria-required="true"
              aria-describedby={describedBy}
              aria-invalid={errors.custom_unit ? true : undefined}
              onChange={(e) => onCustomUnit(e.target.value)}
            />
          )}
        </Field>
      ) : (
        <input type="hidden" name="custom_unit" value={customUnit} />
      )}
    </>
  );
}
