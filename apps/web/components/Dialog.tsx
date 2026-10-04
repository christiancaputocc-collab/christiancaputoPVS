'use client';

import { P } from '@pvs/shared';
import { useEffect, useId, useRef, type ReactNode } from 'react';
import { closeOpenTooltip } from './RoleTag';
import { Icon } from './ui';

/** G4.4 modal dialog: focus to the title on open and trapped (native showModal), Esc and close
 * = Cancel, focus returns to the trigger.
 *
 * B1 (LAYOUT-017 §4.4, §4.6, §4.10 item 7): a confirmation with no input field closes from a
 * backdrop click or tap, as Cancel (`closeOnBackdrop`). Dialogs with inputs keep the backdrop
 * inert (the default). `alert` makes it a `role="alertdialog"` (the role-change and Deactivate
 * confirmations), described by `describedBy`. */
export function Dialog({
  open,
  onClose,
  title,
  children,
  alert,
  closeOnBackdrop,
  describedBy,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  alert?: boolean;
  closeOnBackdrop?: boolean;
  describedBy?: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const titleId = useId();
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) {
      closeOpenTooltip(); // LAYOUT-014 §4.5: a tooltip never shows over a dialog
      d.showModal();
      titleRef.current?.focus();
    } else if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      className="dialog"
      role={alert ? 'alertdialog' : undefined}
      aria-labelledby={titleId}
      aria-describedby={describedBy}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        // A click on the ::backdrop targets the <dialog> itself, outside its box.
        if (!closeOnBackdrop || e.target !== ref.current) return;
        const r = ref.current.getBoundingClientRect();
        const inside =
          e.clientX >= r.left &&
          e.clientX <= r.right &&
          e.clientY >= r.top &&
          e.clientY <= r.bottom;
        if (!inside) {
          e.stopPropagation();
          onClose();
        }
      }}
    >
      {open ? (
        <>
          <div className="dialog-head">
            <h2 id={titleId} className="font-h4" tabIndex={-1} ref={titleRef}>
              {title}
            </h2>
            <button type="button" className="icon-button" aria-label={P.close} onClick={onClose}>
              <Icon name="x" />
            </button>
          </div>
          {children}
        </>
      ) : null}
    </dialog>
  );
}

export function CancelButton({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" className="btn btn-secondary" onClick={onClick}>
      {P.cancel}
    </button>
  );
}
