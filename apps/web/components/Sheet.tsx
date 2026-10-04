'use client';

import { P } from '@pvs/shared';
import { duration } from '@pvs/tokens';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { useBackdrop } from '@/lib/useBackdrop';
import { closeOpenTooltip } from './RoleTag';
import { Icon } from './ui';

/**
 * LAYOUT-009 G4.4 bottom sheet for the compact web layout (native <dialog>, so focus is trapped;
 * Esc and close mean cancel). Motion is BRAND PVS-014 "Bottom sheet motion": the sheet slides in
 * over duration-sheet-enter (ease-out) and out over duration-sheet-exit (ease-in); the scrim
 * fades on its own timing (150 ms in, 100 ms out). Under reduced motion nothing animates and the
 * sheet closes at once. It unmounts, and the browser returns focus to the trigger, after the
 * exit ends.
 *
 * B1 (check 64): a tap on the scrim closes a sheet with no input field (the date picker sheet), as
 * Cancel, through `onClose`; a sheet with any input field (Filters and sort) ignores it. Decided
 * from the DOM at the moment of the tap, like Dialog. B2: the scrim is `color-scrim` and the
 * native modal makes the page behind inert to pointer, keyboard and screen reader.
 */
export function Sheet({
  open,
  onClose,
  title,
  children,
  onOpened,
  className,
  id,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  /** Called after the sheet opens, instead of focusing the title (the date picker focuses a day). */
  onOpened?: () => void;
  className?: string;
  id?: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const titleId = useId();
  const backdrop = useBackdrop(ref, onClose);
  // Stays true through the exit slide so the content doesn't vanish while it moves.
  const [shown, setShown] = useState(open);
  if (open && !shown) setShown(true);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open) {
      d.classList.remove('closing');
      if (!d.open) {
        closeOpenTooltip();
        d.showModal();
        if (onOpened) onOpened();
        else titleRef.current?.focus(); // focus moves in at once; it doesn't wait for the slide
      }
      return;
    }
    if (!d.open) return;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    d.classList.add('closing');
    const t = window.setTimeout(
      () => {
        d.close();
        d.classList.remove('closing');
        setShown(false);
      },
      reduce ? 0 : duration.sheetExit,
    );
    return () => window.clearTimeout(t);
    // onOpened is read only at the moment of opening.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  return (
    <dialog
      ref={ref}
      id={id}
      className={`sheet${className ? ` ${className}` : ''}`}
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onPointerDown={backdrop.onPointerDown}
      onClick={backdrop.onClick}
    >
      {open || shown ? (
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
