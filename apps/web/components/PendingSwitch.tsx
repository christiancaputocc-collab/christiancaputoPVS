'use client';

import { P, type ProductGroup } from '@pvs/shared';
import { useRef, useState } from 'react';
import { cancelSwitch, type SwitchActionState } from '@/app/app/(shell)/inventory/switchActions';
import { Dialog } from './Dialog';
import { SubmitButton, useFormAction } from './forms';
import { Banner, Icon } from './ui';

export interface PendingSwitchData {
  id: string;
  to_group: ProductGroup;
  /** Shown as "Oct 26, 2026". */
  date: string;
  scheduled_by_name: string;
  /** When it was scheduled, shown as "Oct 19, 2026". */
  when: string;
  reason: string;
  exemption: boolean;
  matched_entry: string | null;
}

/**
 * PVS-028a addendum A9 (LAYOUT-028a §3.12): the pending switch card, for every role. IM and Owner
 * on the web get Cancel switch; other roles get S26c instead.
 */
export function PendingSwitch({
  pending,
  itemId,
  label,
  fromGroup,
  canCancel,
}: {
  pending: PendingSwitchData;
  itemId: string;
  label: string;
  fromGroup: ProductGroup;
  canCancel: boolean;
}) {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const [state, onSubmit, busy] = useFormAction<SwitchActionState>(cancelSwitch, {});
  const close = () => {
    setOpen(false);
    button.current?.focus();
  };
  return (
    <section className="pv-pending" aria-labelledby="h-pending">
      <div className="banner banner-info">
        <Icon name="calendar" />
        <div>
          <h2 id="h-pending">{P.pendingSwitchTitle}</h2>
          <p>
            {P.pendingSwitchLine(
              P.productGroups[pending.to_group],
              pending.date,
              pending.scheduled_by_name,
              pending.when,
            )}
          </p>
          <p>{P.pendingSwitchReason(pending.reason)}</p>
          {pending.exemption && pending.matched_entry ? (
            <p>
              {P.exemptionLine(
                pending.reason,
                pending.scheduled_by_name,
                pending.when,
                pending.matched_entry,
              )}
            </p>
          ) : null}
          {canCancel ? (
            <div>
              <button
                ref={button}
                type="button"
                className="btn btn-secondary"
                onClick={() => setOpen(true)}
              >
                {P.cancelSwitch}
              </button>
            </div>
          ) : (
            <p className="font-small">{P.pendingSwitchNoCancel}</p>
          )}
        </div>
      </div>
      {canCancel ? (
        <Dialog open={open} onClose={close} title={P.cancelSwitchTitle}>
          <form className="form-stack" onSubmit={onSubmit} noValidate>
            {state.banner ? <Banner kind="error" title={state.banner} /> : null}
            <input type="hidden" name="item_id" value={itemId} />
            <input type="hidden" name="switch_id" value={pending.id} />
            <p style={{ margin: 0 }}>{P.cancelSwitchLine(label, P.productGroups[fromGroup])}</p>
            <div className="dialog-actions">
              <SubmitButton pending={busy}>{P.cancelSwitch}</SubmitButton>
              <button type="button" className="btn btn-secondary" onClick={close}>
                {P.keepSwitch}
              </button>
            </div>
          </form>
        </Dialog>
      ) : null}
    </section>
  );
}
