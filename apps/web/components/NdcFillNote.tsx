'use client';

import { P } from '@pvs/shared';
import { Icon } from './ui';

/** What the last committed barcode said about the NDC (LAYOUT-028a §3.8b). */
export type NdcNoteState =
  | { kind: 'none' }
  /** P5c with Undo (Undo restores `previous`). */
  | { kind: 'filled'; previous: string }
  /** P5m with Use scanned NDC. */
  | { kind: 'differs'; digits: string }
  /** P5d: a barcode with no NDC in it, NDC empty. */
  | { kind: 'no_ndc' }
  /** P5k: a drug-looking barcode whose check digit fails, NDC empty. */
  | { kind: 'unreadable' };

/**
 * PVS-028a addendum A2c: the note under the NDC field after a barcode commit, standalone so
 * INV-4's scan-or-type and INV-6's receive can reuse it. The value is the person's to confirm.
 */
export function NdcFillNote({
  state,
  onUndo,
  onUse,
}: {
  state: NdcNoteState;
  onUndo: () => void;
  onUse: (digits: string) => void;
}) {
  return (
    <div role="status">
      {state.kind === 'filled' ? (
        <div className="pv-note">
          <Icon name="info" size={18} />
          <span>{P.ndcFromBarcode}</span>
          <button type="button" className="btn btn-tertiary" onClick={onUndo}>
            {P.ndcUndoFill}
          </button>
        </div>
      ) : null}
      {state.kind === 'differs' ? (
        <div className="pv-note">
          <Icon name="info" size={18} />
          <span>{P.ndcScannedDiffers(state.digits)}</span>
          <button type="button" className="btn btn-secondary" onClick={() => onUse(state.digits)}>
            {P.useScannedNdc}
          </button>
        </div>
      ) : null}
      {state.kind === 'no_ndc' ? (
        <p className="pv-note">
          <Icon name="info" size={18} />
          <span>{P.ndcNotInBarcode}</span>
        </p>
      ) : null}
      {state.kind === 'unreadable' ? (
        <p className="pv-warn">
          <Icon name="triangle-alert" size={18} />
          <span>{P.ndcBarcodeUnreadable}</span>
        </p>
      ) : null}
    </div>
  );
}
