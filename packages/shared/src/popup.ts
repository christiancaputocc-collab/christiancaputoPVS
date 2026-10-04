/**
 * Pop-up dismissal (BRIEF-008-addendum Round 3, rulings B1 and B2; checks 64 and 65). One rule for
 * web dialogs, web sheets and phone sheets, decided only by whether the pop-up holds an input field.
 *
 * - Any input field: a backdrop click or tap does nothing, and on the phone neither does dragging
 *   the sheet down. A stray tap must never throw away what someone typed.
 * - No input field: the backdrop (and the phone drag) closes it, and that counts as Cancel.
 * - Esc (Android back), the close button and Cancel work everywhere (LAYOUT-009 G4.4).
 *
 * What counts as an input field: anything that holds a value the person sets (text, password,
 * select, radio, checkbox, switch). Buttons, links and read-only text don't.
 */

/** Every way a pop-up can be dismissed without its primary action. */
export type DismissVia = 'backdrop' | 'drag' | 'escape' | 'close' | 'cancel';

/** B1: whether a backdrop click or tap (and, on the phone, a drag down) dismisses the pop-up. */
export function backdropDismissible(hasInputs: boolean): boolean {
  return !hasInputs;
}

/** B1: whether a dismissal by `via` closes the pop-up (as Cancel). Esc, close and Cancel always do. */
export function dismissAllowed(via: DismissVia, hasInputs: boolean): boolean {
  return via === 'backdrop' || via === 'drag' ? backdropDismissible(hasInputs) : true;
}

/**
 * Phone sheet drag (B1: "dragging the sheet down follows the same rule"; BRAND "Bottom sheet
 * motion", drag to close, LAYOUT-020). These are interaction thresholds, not design tokens: a
 * release closes the sheet once it has been pulled down a quarter of its height, or flicked down
 * faster than 0.5 px/ms (React Native's gesture velocity unit), unless the finger is moving up
 * faster than 0.5 px/ms.
 */
export const SHEET_DRAG = {
  /** Vertical movement before the sheet takes the gesture, so taps inside it still work. */
  startPx: 8,
  closeFraction: 0.25,
  closeVelocity: 0.5,
} as const;

export interface SheetDrag {
  /** Downward movement since the touch started, px (negative is up). */
  dy: number;
  /** Sideways movement since the touch started, px. */
  dx: number;
  /** Vertical velocity at release, px/ms (positive is down). */
  vy: number;
  /** The sheet's height, px. */
  height: number;
}

/**
 * Whether the sheet takes a drag at all. An input sheet never does, so it doesn't move. LAYOUT-020
 * (b): `bodyAtTop` is true when the sheet's body doesn't scroll or is scrolled to offset 0, read
 * when the gesture starts; otherwise the gesture scrolls the body for its whole length.
 */
export function sheetDragStarts(
  g: Pick<SheetDrag, 'dy' | 'dx'>,
  hasInputs: boolean,
  bodyAtTop: boolean,
): boolean {
  return (
    dismissAllowed('drag', hasInputs) &&
    bodyAtTop &&
    g.dy > SHEET_DRAG.startPx &&
    Math.abs(g.dy) > Math.abs(g.dx)
  );
}

/** How far the sheet follows the finger: down only, and not at all on an input sheet. */
export function sheetDragOffset(dy: number, hasInputs: boolean): number {
  return dismissAllowed('drag', hasInputs) ? Math.max(0, dy) : 0;
}

/**
 * On release: true closes the sheet (as Cancel), false springs it back into place. In order
 * (LAYOUT-020 §2 item 6): an input sheet or no downward pull springs back; an upward flick faster
 * than the threshold springs back even past a quarter; then a quarter of the height, or a
 * downward flick strictly faster than the threshold, closes.
 */
export function sheetDragCloses(g: SheetDrag, hasInputs: boolean): boolean {
  if (!dismissAllowed('drag', hasInputs) || g.dy <= 0) return false;
  if (g.vy < -SHEET_DRAG.closeVelocity) return false;
  return g.dy >= g.height * SHEET_DRAG.closeFraction || g.vy > SHEET_DRAG.closeVelocity;
}
