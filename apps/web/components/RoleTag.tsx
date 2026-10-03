'use client';

import { hasControlledAccess, isKnownRole, P, ROLE_TAG_LABELS, roleTagIcon } from '@pvs/shared';
import { delay } from '@pvs/tokens';
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { Icon } from './ui';

/** LAYOUT-014 §4.5: hide 100 ms after the pointer has left both the tag and the tooltip. */
const HIDE_GRACE_MS = 100;
/** Arrow tip to tag edge (§4.5 "Offset") and the viewport inset. */
const OFFSET_PX = 8;
const ARROW_PX = 6;
const INSET_PX = 8;

// One tooltip open at a time (§4.5): opening one closes any other, and dialogs close it.
let closeCurrent: (() => void) | null = null;
export function closeOpenTooltip() {
  closeCurrent?.();
}

type OpenedBy = 'hover' | 'focus' | 'tap' | null;

/**
 * The compact role tag (LAYOUT-014 §4.1-4.9). The visible text is the role name only; the full
 * role is the tag's text content (a visually hidden remainder), so every viewer gets the same
 * words. With `tooltip` (Owner and IM viewers), the tag is focusable and shows the full role on
 * hover (after delay-tooltip), on focus and on tap. It's never a button: no role, no
 * aria-expanded, no title.
 */
export function RoleTag({ role, tooltip }: { role: unknown; tooltip: boolean }) {
  const known = isKnownRole(role);
  const short = known ? ROLE_TAG_LABELS[role] : P.roleTag.unknown;
  const controlled = hasControlledAccess(role);
  const icon = roleTagIcon(role);
  const remainder =
    controlled === null ? null : controlled ? P.roleTag.withRemainder : P.roleTag.withoutRemainder;
  const tipText = controlled === null ? P.roleTag.unknown : P.roleTag.tooltip(short, controlled);

  const tipId = useId();
  const [openedBy, setOpenedBy] = useState<OpenedBy>(null);
  const tagRef = useRef<HTMLSpanElement>(null);
  const tipRef = useRef<HTMLSpanElement>(null);
  const showTimer = useRef<number | undefined>(undefined);
  const hideTimer = useRef<number | undefined>(undefined);
  const pointerDown = useRef(false);
  const open = openedBy !== null;

  const clearTimers = () => {
    window.clearTimeout(showTimer.current);
    window.clearTimeout(hideTimer.current);
  };
  const close = () => {
    clearTimers();
    setOpenedBy(null);
  };
  const show = (by: Exclude<OpenedBy, null>) => {
    clearTimers();
    closeCurrent?.();
    setOpenedBy(by);
  };

  // While open: register as the one open tooltip; a tap or click outside closes it.
  useEffect(() => {
    if (!open) return;
    const mine = () => {
      window.clearTimeout(showTimer.current);
      window.clearTimeout(hideTimer.current);
      setOpenedBy(null);
    };
    closeCurrent = mine;
    const outside = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!tagRef.current?.contains(t) && !tipRef.current?.contains(t)) mine();
    };
    // Esc dismisses it without moving the pointer or focus (SC 1.4.13); focus stays on the tag.
    const esc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') mine();
    };
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('pointerdown', outside, true);
      document.removeEventListener('keydown', esc);
      if (closeCurrent === mine) closeCurrent = null;
    };
  }, [open]);

  useEffect(() => clearTimers, []);

  // Placement (§4.5): above and centred; below if there's no room under the sticky app bar;
  // 8 px inside the viewport; kept attached while the page scrolls. Written straight to the DOM.
  useLayoutEffect(() => {
    if (!open) return;
    const place = () => {
      const tag = tagRef.current;
      const tip = tipRef.current;
      if (!tag || !tip) return;
      const r = tag.getBoundingClientRect();
      const w = tip.offsetWidth;
      const h = tip.offsetHeight;
      const vw = document.documentElement.clientWidth;
      const bar = document.querySelector('.appbar')?.getBoundingClientRect().bottom ?? 0;
      const centre = r.left + r.width / 2;
      const left = Math.min(Math.max(centre - w / 2, INSET_PX), vw - INSET_PX - w);
      const above = r.top - OFFSET_PX - ARROW_PX - h >= Math.max(bar, 0) + INSET_PX;
      const top = above ? r.top - OFFSET_PX - ARROW_PX - h : r.bottom + OFFSET_PX + ARROW_PX;
      tip.style.left = `${left}px`;
      tip.style.top = `${top}px`;
      tip.dataset.placement = above ? 'above' : 'below';
      const arrow = Math.min(Math.max(centre - left, 12), w - 12);
      tip.style.setProperty('--arrow-x', `${arrow}px`);
    };
    place();
    window.addEventListener('scroll', place, true);
    window.addEventListener('resize', place);
    return () => {
      window.removeEventListener('scroll', place, true);
      window.removeEventListener('resize', place);
    };
  }, [open]);

  const label = (
    <>
      {icon ? <Icon name={icon} size={16} /> : null}
      <span>{short}</span>
      {remainder ? <span className="visually-hidden">{remainder}</span> : null}
    </>
  );

  if (!tooltip) return <span className={`role-tag${icon ? ' has-icon' : ''}`}>{label}</span>;

  const isMouse = (e: React.PointerEvent) => e.pointerType === 'mouse';
  const leave = () => {
    window.clearTimeout(showTimer.current);
    if (openedBy === 'hover') hideTimer.current = window.setTimeout(close, HIDE_GRACE_MS);
  };
  const stay = () => window.clearTimeout(hideTimer.current);

  return (
    <span className="role-tag-anchor">
      <span
        ref={tagRef}
        className={`role-tag interactive${icon ? ' has-icon' : ''}`}
        tabIndex={0}
        data-tooltip-id={tipId}
        data-open={openedBy === 'tap' ? 'tap' : undefined}
        onPointerEnter={(e) => {
          if (!isMouse(e)) return;
          stay();
          if (!open) showTimer.current = window.setTimeout(() => show('hover'), delay.tooltip);
        }}
        onPointerLeave={(e) => {
          if (isMouse(e)) leave();
        }}
        onPointerDown={() => {
          pointerDown.current = true;
        }}
        onFocus={() => {
          // A tap or click focuses the tag too; that's handled as a toggle in onClick.
          if (pointerDown.current) return;
          show('focus');
        }}
        onBlur={() => {
          pointerDown.current = false;
          close();
        }}
        onClick={() => {
          pointerDown.current = false;
          if (openedBy === 'tap' || openedBy === 'hover' || openedBy === 'focus') close();
          else show('tap');
        }}
        onKeyDown={(e) => {
          // Enter or Space toggles it, so a keyboard user who pressed Esc can bring it back.
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            if (open) close();
            else show('focus');
          }
        }}
      >
        {label}
      </span>
      <span
        ref={tipRef}
        id={tipId}
        className="tooltip"
        role="tooltip"
        aria-hidden="true"
        hidden={!open}
        onPointerEnter={(e) => {
          if (isMouse(e)) stay();
        }}
        onPointerLeave={(e) => {
          if (isMouse(e)) leave();
        }}
      >
        {tipText}
      </span>
    </span>
  );
}
