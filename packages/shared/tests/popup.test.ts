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
    expect(sheetDragStarts({ dy: 200, dx: 0 }, true)).toBe(false);
    expect(sheetDragOffset(200, true)).toBe(0);
    expect(sheetDragCloses({ dy: 399, dx: 0, vy: 3, height }, true)).toBe(false);
  });
  it('a no-input sheet takes a downward drag past the start distance, not taps or sideways moves', () => {
    expect(sheetDragStarts({ dy: SHEET_DRAG.startPx + 1, dx: 0 }, false)).toBe(true);
    expect(sheetDragStarts({ dy: SHEET_DRAG.startPx, dx: 0 }, false)).toBe(false);
    expect(sheetDragStarts({ dy: 20, dx: 40 }, false)).toBe(false);
    expect(sheetDragStarts({ dy: -40, dx: 0 }, false)).toBe(false);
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
