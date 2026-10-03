'use client';

import { P } from '@pvs/shared';
import { useEffect, useId, useRef, type ReactNode } from 'react';
import { closeOpenTooltip } from './RoleTag';
import { Icon } from './ui';

/** G4.4 modal dialog: focus to the title on open and trapped (native showModal), Esc and close
 * = Cancel, focus returns to the trigger. */
export function Dialog({
  open,
  onClose,
  title,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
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
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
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
