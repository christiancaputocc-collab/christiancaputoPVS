'use client';

import { P } from '@pvs/shared';
import { useEffect, useId, useRef, type ReactNode } from 'react';
import { useBackdrop } from '@/lib/useBackdrop';
import { closeOpenTooltip } from './RoleTag';
import { Icon } from './ui';

/**
 * PVS-028a addendum (LAYOUT-028a §3.11 "Dialog structure"): the shell for the switch dialogs. The
 * head and footer stay put and only the body scrolls, with a pure-CSS edge cue. While the body
 * overflows it is a labelled, focusable group so a keyboard user can scroll it. Focus goes to the
 * title on open. `strong` dialogs (the warning and both confirms) never close from the backdrop;
 * Escape is always Cancel.
 */
export function SwitchDialog({
  open,
  onClose,
  title,
  children,
  footer,
  strong,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  footer: ReactNode;
  strong?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const backdrop = useBackdrop(ref, strong ? () => {} : onClose);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) {
      closeOpenTooltip();
      d.showModal();
      titleRef.current?.focus();
    } else if (!open && d.open) d.close();
    return () => {
      if (d.open) d.close();
    };
  }, [open]);
  useEffect(() => {
    const b = bodyRef.current;
    if (!open || !b) return;
    const sync = () => {
      const scrolls = b.scrollHeight > b.clientHeight + 1;
      if (scrolls) {
        b.setAttribute('tabindex', '0');
        b.setAttribute('role', 'group');
        b.setAttribute('aria-labelledby', titleId);
      } else {
        b.removeAttribute('tabindex');
        b.removeAttribute('role');
        b.removeAttribute('aria-labelledby');
      }
    };
    sync();
    const ro = new ResizeObserver(sync);
    ro.observe(b);
    for (const c of Array.from(b.children)) ro.observe(c);
    const mo = new MutationObserver(sync);
    mo.observe(b, { childList: true, subtree: true });
    return () => {
      ro.disconnect();
      mo.disconnect();
    };
  }, [open, titleId]);
  return (
    <dialog
      ref={ref}
      className="dialog pv-sdialog"
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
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
            <button type="button" className="icon-button" aria-label={P.close} onClick={onClose}>
              <Icon name="x" />
            </button>
          </div>
          <div className="pv-sbody" ref={bodyRef}>
            {children}
          </div>
          <div className="pv-sfoot">{footer}</div>
        </>
      ) : null}
    </dialog>
  );
}
