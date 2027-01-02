'use client';

import { P } from '@pvs/shared';
import { useEffect, useId, useRef, type ReactNode } from 'react';
import { useBackdrop } from '@/lib/useBackdrop';
import { closeOpenTooltip } from './RoleTag';
import { Icon } from './ui';

/** G4.4 modal dialog: focus to the title on open and trapped (native showModal), Esc and close
 * = Cancel, focus returns to the trigger.
 *
 * B1 (check 64, BRIEF-008-addendum Round 3): a dialog with no input field closes from a backdrop
 * click or tap, through `onClose` (the same handler as Esc and the close button; every Cancel
 * button calls the same close). A dialog with any input field ignores the backdrop. Whether it has
 * one is read from the DOM at the moment of the click (`lib/popup.ts`). `alert` makes it a
 * `role="alertdialog"` (the role-change and Deactivate confirmations), described by `describedBy`. */
export function Dialog({
  open,
  onClose,
  title,
  children,
  alert,
  describedBy,
  initialFocusRef,
  closeLocked,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  alert?: boolean;
  describedBy?: string;
  /** Optional first-focus target. Other dialogs keep focusing the title. */
  initialFocusRef?: { current: HTMLElement | null };
  /** When true, Esc and Close do not dismiss (Dispense submit in flight). */
  closeLocked?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const titleId = useId();
  const backdrop = useBackdrop(ref, closeLocked ? () => undefined : onClose);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) {
      closeOpenTooltip(); // LAYOUT-014 §4.5: a tooltip never shows over a dialog
      d.showModal();
      if (initialFocusRef?.current) initialFocusRef.current.focus();
      else titleRef.current?.focus();
    } else if (!open && d.open) d.close();
  }, [open, initialFocusRef]);
  return (
    <dialog
      ref={ref}
      className="dialog"
      role={alert ? 'alertdialog' : undefined}
      aria-labelledby={titleId}
      aria-describedby={describedBy}
      onCancel={(e) => {
        e.preventDefault();
        if (!closeLocked) onClose();
      }}
      onPointerDown={backdrop.onPointerDown}
      onClick={backdrop.onClick}
    >
      {open ? (
        <>
          <div className="dialog-head">
            <h2 id={titleId} className="font-h4" tabIndex={-1} ref={titleRef}>
              {title}
            </h2>
            <button
              type="button"
              className="icon-button"
              aria-label={P.close}
              onClick={() => {
                if (!closeLocked) onClose();
              }}
            >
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
