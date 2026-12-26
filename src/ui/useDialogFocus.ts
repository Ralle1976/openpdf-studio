import { useEffect, useRef } from 'react';

import type { RefObject } from 'react';

const TABBABLE = ['a[href]', 'button', 'input', 'select', 'textarea', '[tabindex]'].join(',');

/**
 * Ancestors that take every descendant out of the Tab order.
 * `[tabindex="-1"]` only removes the element itself from Tab order, not its
 * focusable descendants, so it is checked on `node` directly.
 */
const HIDDEN_ANCESTOR = '[inert], [hidden], [aria-hidden="true"], .visually-hidden';

/** Whether the browser paints an element and every box it stands in. */
function shown(node: HTMLElement): boolean {
  if (getComputedStyle(node).visibility === 'hidden') return false;
  for (let box: HTMLElement | null = node; box; box = box.parentElement) {
    if (getComputedStyle(box).display === 'none') return false;
  }
  return true;
}

/**
 * The elements the Tab key walks through inside a panel, in document order.
 *
 * The list has to be the order the browser walks: a stop listed that the
 * browser skips makes the panel miss its real last or first control, and the
 * key leaves the dialog from there.
 */
function tabbables(panel: HTMLElement): HTMLElement[] {
  return [...panel.querySelectorAll<HTMLElement>(TABBABLE)].filter(
    (node) =>
      !node.matches('[tabindex="-1"]') &&
      !node.closest(HIDDEN_ANCESTOR) &&
      !node.matches(':disabled') &&
      shown(node),
  );
}

/**
 * The focus of a modal.
 *
 * The focus moves into the panel when the modal opens, the Tab key stays inside
 * it while it is on the screen, and the focus returns to the opener when the
 * modal closes.
 */
export function useDialogFocus(panel: RefObject<HTMLElement | null>): void {
  const opener = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const node = panel.current;
    if (!node) return;
    opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    tabbables(node)[0]?.focus();

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Tab' || !panel.current) return;
      const stops = tabbables(panel.current);
      const first = stops[0];
      const last = stops.at(-1);
      // A panel without a stop keeps the key, or it would leave the modal.
      if (!first || !last) {
        event.preventDefault();
        return;
      }
      // The focus stands outside the order of the panel — behind the modal, or
      // on a control only the script reaches — or on the end the key points at.
      const at = document.activeElement instanceof HTMLElement ? stops.indexOf(document.activeElement) : -1;
      const leaves = at === -1 || (event.shiftKey ? at === 0 : at === stops.length - 1);
      if (!leaves) return;
      event.preventDefault();
      (event.shiftKey ? last : first).focus();
    };

    // A click on the backdrop would hand the focus to the page behind the
    // modal, and the next keystroke would be lost.
    const keepFocus = (event: MouseEvent) => {
      if (event.target instanceof Node && !node.contains(event.target)) event.preventDefault();
    };

    window.addEventListener('keydown', onKeyDown);
    document.addEventListener('mousedown', keepFocus);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('mousedown', keepFocus);
      if (opener.current?.isConnected) opener.current.focus();
    };
  }, [panel]);
}
