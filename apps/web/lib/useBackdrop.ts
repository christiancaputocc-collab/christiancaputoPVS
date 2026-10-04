'use client';

import { useRef, type MouseEvent, type PointerEvent, type RefObject } from 'react';
import { backdropClick, hasInputFields, isOutside } from './popup';

/**
 * Wires B1 onto a native modal <dialog> (web Dialog and Sheet). A backdrop click or tap on a
 * pop-up with no input field calls `onCancel`, the same handler as Esc, the close button and
 * Cancel; on a pop-up with any input field it does nothing.
 */
export function useBackdrop(ref: RefObject<HTMLDialogElement | null>, onCancel: () => void) {
  const pressed = useRef(false);
  const onBackdrop = (e: { target: EventTarget; clientX: number; clientY: number }) => {
    const d = ref.current;
    if (!d || e.target !== d) return false;
    return isOutside(d.getBoundingClientRect(), e.clientX, e.clientY);
  };
  return {
    onPointerDown: (e: PointerEvent<HTMLDialogElement>) => {
      pressed.current = onBackdrop(e);
    },
    onClick: (e: MouseEvent<HTMLDialogElement>) => {
      const d = ref.current;
      const action = backdropClick({
        pressedOnBackdrop: pressed.current,
        releasedOnBackdrop: onBackdrop(e),
        hasInputs: d ? hasInputFields(d) : true,
      });
      pressed.current = false;
      if (action === 'cancel') {
        e.stopPropagation();
        onCancel();
      }
    },
  };
}
