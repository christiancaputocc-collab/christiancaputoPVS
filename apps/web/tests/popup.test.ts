import { describe, expect, it } from 'vitest';
import { backdropClick, hasInputFields, INPUT_FIELD_SELECTOR, isOutside } from '../lib/popup';

/** A stand-in root whose querySelector reports a match when any listed selector part matches. */
function rootWith(...present: string[]) {
  return {
    querySelector: (sel: string) =>
      sel
        .split(',')
        .map((p) => p.trim())
        .some((p) => present.includes(p))
        ? ({} as Element)
        : null,
  };
}

describe('B1 / check 64 on the web: what a backdrop click does', () => {
  const box = { left: 100, right: 500, top: 100, bottom: 400 };
  it('a point outside the dialog box is the backdrop; inside is not', () => {
    expect(isOutside(box, 50, 200)).toBe(true);
    expect(isOutside(box, 300, 450)).toBe(true);
    expect(isOutside(box, 300, 200)).toBe(false);
    expect(isOutside(box, 100, 100)).toBe(false);
  });
  it('no input field: a press and release on the backdrop cancels', () => {
    expect(
      backdropClick({ pressedOnBackdrop: true, releasedOnBackdrop: true, hasInputs: false }),
    ).toBe('cancel');
  });
  it('any input field: the backdrop does nothing', () => {
    expect(
      backdropClick({ pressedOnBackdrop: true, releasedOnBackdrop: true, hasInputs: true }),
    ).toBe('ignore');
  });
  it('a press that started inside the dialog (a text selection dragged out) never cancels', () => {
    expect(
      backdropClick({ pressedOnBackdrop: false, releasedOnBackdrop: true, hasInputs: false }),
    ).toBe('ignore');
    expect(
      backdropClick({ pressedOnBackdrop: true, releasedOnBackdrop: false, hasInputs: false }),
    ).toBe('ignore');
  });
});

describe('B1 on the web: "has an input field" comes from the DOM', () => {
  it('counts text, select, textarea, radios, checkboxes and switches; not hidden inputs', () => {
    for (const p of [
      'input:not([type="hidden"])',
      'select',
      'textarea',
      '[role="radio"]',
      '[role="checkbox"]',
      '[role="switch"]',
      '[role="combobox"]',
    ]) {
      expect(INPUT_FIELD_SELECTOR.split(', ')).toContain(p);
      expect(hasInputFields(rootWith(p))).toBe(true);
    }
    expect(INPUT_FIELD_SELECTOR).not.toMatch(/(^|, )input(,|$)/);
  });
  it('a pop-up of buttons, links and text alone has no input field', () => {
    expect(hasInputFields(rootWith('button', 'a', 'p', 'input[type="hidden"]'))).toBe(false);
  });
});
