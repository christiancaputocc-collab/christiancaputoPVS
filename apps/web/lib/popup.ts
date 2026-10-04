import { backdropDismissible } from '@pvs/shared';

/**
 * B1 (check 64) on the web: "has an input field" is decided from the DOM at the moment of the
 * backdrop click, so it always matches what the pop-up shows right then (for example Manage on a
 * deactivated account, whose fields are all read-only text) and no call site can forget to say.
 * Hidden inputs carry form data, not something the person typed, so they don't count.
 */
export const INPUT_FIELD_SELECTOR = [
  'input:not([type="hidden"])',
  'select',
  'textarea',
  '[contenteditable]:not([contenteditable="false"])',
  '[role="textbox"]',
  '[role="searchbox"]',
  '[role="combobox"]',
  '[role="listbox"]',
  '[role="radio"]',
  '[role="checkbox"]',
  '[role="switch"]',
  '[role="slider"]',
  '[role="spinbutton"]',
].join(', ');

export function hasInputFields(root: Pick<ParentNode, 'querySelector'>): boolean {
  return root.querySelector(INPUT_FIELD_SELECTOR) !== null;
}

export interface Box {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

/** A point outside the pop-up's box is on the backdrop (a modal <dialog>'s ::backdrop click
 * targets the <dialog> element itself, outside its box). */
export function isOutside(box: Box, x: number, y: number): boolean {
  return x < box.left || x > box.right || y < box.top || y > box.bottom;
}

/**
 * What a click on a pop-up does: 'cancel' only when both the press and the release were on the
 * backdrop (so a text selection dragged out of the pop-up never closes it) and the pop-up has no
 * input field. Everything else is 'ignore'.
 */
export function backdropClick(args: {
  pressedOnBackdrop: boolean;
  releasedOnBackdrop: boolean;
  hasInputs: boolean;
}): 'cancel' | 'ignore' {
  return args.pressedOnBackdrop && args.releasedOnBackdrop && backdropDismissible(args.hasInputs)
    ? 'cancel'
    : 'ignore';
}
