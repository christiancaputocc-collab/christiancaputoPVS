import { describe, expect, it } from 'vitest';
import {
  backdropDismissible,
  dismissAllowed,
  SHEET_DRAG,
  sheetDragCloses,
  sheetDragOffset,
  sheetDragStarts,
  type DismissVia,
} from '../src/popup';

const ALL: DismissVia[] = ['backdrop', 'drag', 'escape', 'close', 'cancel'];

describe('B1 / check 64: the backdrop rule depends only on input fields', () => {
  it('a pop-up with no input field closes from the backdrop (as Cancel)', () => {
    expect(backdropDismissible(false)).toBe(true);
    expect(dismissAllowed('backdrop', false)).toBe(true);
  });
  it('a pop-up with an input field ignores the backdrop', () => {
    expect(backdropDismissible(true)).toBe(false);
    expect(dismissAllowed('backdrop', true)).toBe(false);
  });
  it('dragging a phone sheet down follows the same rule', () => {
    expect(dismissAllowed('drag', false)).toBe(true);
    expect(dismissAllowed('drag', true)).toBe(false);
  });
  it('Esc, the close button and Cancel work everywhere', () => {
    for (const hasInputs of [true, false]) {
      expect(ALL.filter((v) => !dismissAllowed(v, hasInputs))).toEqual(
        hasInputs ? ['backdrop', 'drag'] : [],
      );
    }
  });
});

describe('B1: phone sheet drag', () => {
  const height = 400;
  it('an input sheet never takes the drag, never moves and never closes', () => {
    expect(sheetDragStarts({ dy: 200, dx: 0 }, true, true)).toBe(false);
    expect(sheetDragOffset(200, true)).toBe(0);
    expect(sheetDragCloses({ dy: 399, dx: 0, vy: 3, height }, true)).toBe(false);
  });
  it('a no-input sheet takes a downward drag past the start distance, not taps or sideways moves', () => {
    expect(sheetDragStarts({ dy: SHEET_DRAG.startPx + 1, dx: 0 }, false, true)).toBe(true);
    expect(sheetDragStarts({ dy: SHEET_DRAG.startPx, dx: 0 }, false, true)).toBe(false);
    expect(sheetDragStarts({ dy: 20, dx: 40 }, false, true)).toBe(false);
    expect(sheetDragStarts({ dy: -40, dx: 0 }, false, true)).toBe(false);
  });
  it('a no-input sheet follows the finger down only', () => {
    expect(sheetDragOffset(120, false)).toBe(120);
    expect(sheetDragOffset(-30, false)).toBe(0);
  });
  it('closes past a quarter of its height or on a downward flick, otherwise springs back', () => {
    expect(sheetDragCloses({ dy: 100, dx: 0, vy: 0, height }, false)).toBe(true);
    expect(sheetDragCloses({ dy: 99, dx: 0, vy: 0, height }, false)).toBe(false);
    expect(sheetDragCloses({ dy: 30, dx: 0, vy: 0.6, height }, false)).toBe(true);
    expect(sheetDragCloses({ dy: -10, dx: 0, vy: 2, height }, false)).toBe(false);
  });
});

// LAYOUT-020 item 6 (checks C20-6.1 to C20-6.8), height 400 as in the spec.
describe('LAYOUT-020: drag to close refinements', () => {
  const height = 400;
  const closes = (dy: number, vy: number) => sheetDragCloses({ dy, dx: 0, vy, height }, false);
  it('C20-6.1: pulled 40% but flicked up faster than 0.5 px/ms springs back', () => {
    expect(closes(160, -0.6)).toBe(false);
  });
  it('C20-6.2: exactly -0.5 px/ms is not "faster than", so the distance rule applies', () => {
    expect(closes(160, -0.5)).toBe(true);
  });
  it('C20-6.3: exactly 0.5 px/ms down is not a flick, and 10% is under a quarter', () => {
    expect(closes(40, 0.5)).toBe(false);
  });
  it('C20-6.4: just over 0.5 px/ms down is a flick and closes', () => {
    expect(closes(40, 0.51)).toBe(true);
  });
  it('C20-6.5: exactly a quarter of the height closes', () => {
    expect(closes(100, 0)).toBe(true);
  });
  it('C20-6.6: just under a quarter with a slow release springs back', () => {
    expect(closes(99, 0.1)).toBe(false);
  });
  it('C20-6.7: an input sheet never closes by drag, whatever the distance or speed', () => {
    for (const [dy, vy] of [
      [399, 3],
      [160, -0.6],
      [40, 0.51],
      [100, 0],
    ] as const)
      expect(sheetDragCloses({ dy, dx: 0, vy, height }, true)).toBe(false);
  });
  it('C20-6.8: the drag starts only with the body at the top; 8 px still does not start it', () => {
    expect(sheetDragStarts({ dy: 9, dx: 2 }, false, false)).toBe(false);
    expect(sheetDragStarts({ dy: 9, dx: 2 }, false, true)).toBe(true);
    expect(sheetDragStarts({ dy: 8, dx: 2 }, false, true)).toBe(false);
  });
  it('the SHEET_DRAG numbers are unchanged (8 px, a quarter, 0.5 px/ms)', () => {
    expect(SHEET_DRAG).toEqual({ startPx: 8, closeFraction: 0.25, closeVelocity: 0.5 });
  });
});
