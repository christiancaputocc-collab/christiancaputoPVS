'use client';

import { P, type ProductGroup } from '@pvs/shared';
import { ProductGroupRadios } from './ProductGroupRadios';
import { Icon } from './ui';

/**
 * PVS-028a addendum A2 (LAYOUT-028a §3.8): the pieces of the two-step Add item, separate children
 * so the flow can move on the phone. Step 1 chooses the group (nothing preselected, no
 * auto-advance); step 2 shows the group row with Change group, then the fields for that group.
 */
export function StepLine({ id, n }: { id: string; n: 1 | 2 }) {
  return (
    <p className="pv-step" id={id} role="status">
      {P.stepOf(n, 2)}
    </p>
  );
}

export function GroupStep({
  value,
  onChange,
  error,
  radioRef,
}: {
  value: ProductGroup | null;
  onChange: (g: ProductGroup) => void;
  error?: string;
  radioRef?: (el: HTMLDivElement | null) => void;
}) {
  return (
    <fieldset className="card card-padded settings-card" aria-describedby="help-step1">
      <legend className="visually-hidden">{P.productGroup}</legend>
      <div className="settings-card-head">
        <div>
          <h2 className="font-h4" aria-hidden="true">
            {P.productGroup}
          </h2>
          <p className="settings-context muted" id="help-step1">
            {P.chooseGroupHelp}
          </p>
        </div>
      </div>
      <ProductGroupRadios
        name="product_group"
        value={value}
        onChange={onChange}
        error={error}
        hideLegend
        radioRef={radioRef}
      />
    </fieldset>
  );
}

export function GroupRow({ group, onChange }: { group: ProductGroup; onChange: () => void }) {
  return (
    <div className="pv-grouprow">
      <p>
        {P.stepGroupLine(P.productGroups[group])}
        {group === 'controlled_drug' ? <Icon name="lock" size={16} /> : null}
      </p>
      <button type="button" className="btn btn-tertiary" onClick={onChange}>
        {P.changeGroup}
      </button>
    </div>
  );
}
