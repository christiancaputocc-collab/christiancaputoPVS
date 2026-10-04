'use client';

import { useEffect, useRef, useState } from 'react';

/**
 * LAYOUT-020 item 2: a login email in two parts, up to and including the @, then the domain, so
 * it breaks only after the @ (each part is `nowrap`). No @ returns null (shown as stored).
 */
export function splitEmail(email: string): [string, string] | null {
  const at = email.indexOf('@');
  return at < 0 ? null : [email.slice(0, at + 1), email.slice(at + 1)];
}

/**
 * LAYOUT-020 item 2: a table container that scrolls sideways is a focusable region named by the
 * table caption, only while it overflows, so a keyboard user can scroll it and nothing extra is
 * in the tab order when the table fits.
 */
export function scrollRegionProps(
  overflows: boolean,
  labelledBy: string,
): { tabIndex?: 0; role?: 'region'; 'aria-labelledby'?: string } {
  return overflows ? { tabIndex: 0, role: 'region', 'aria-labelledby': labelledBy } : {};
}

/** Whether the element is wider inside than its box, kept current by a resize observer. */
export function useOverflowsX<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [overflows, setOverflows] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    // The observer reports once when it starts, then on every size change of the box or table.
    const ro = new ResizeObserver(() => setOverflows(el.scrollWidth > el.clientWidth));
    ro.observe(el);
    if (el.firstElementChild) ro.observe(el.firstElementChild);
    return () => ro.disconnect();
  }, []);
  return [ref, overflows] as const;
}
