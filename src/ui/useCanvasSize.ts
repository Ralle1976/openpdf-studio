import { useEffect, type RefObject } from 'react';

import type { CanvasSize } from './useViewport';

/**
 * Reports the room the canvas offers: the scrollport without the padding of
 * the page stack, and the gap the style of the stack sets between two pages.
 *
 * The stack itself grows with its pages, so its height says nothing about
 * what is visible. The gap is read from the style of the stack, so no second
 * number is named for it (§12).
 */
export function useCanvasSize(
  port: RefObject<HTMLElement | null>,
  stack: RefObject<HTMLDivElement | null>,
  onSize: ((size: CanvasSize) => void) | undefined,
): void {
  useEffect(() => {
    const element = port.current;
    const pages = stack.current;
    if (!element || !pages || !onSize) return;
    const report = () => {
      const padding = getComputedStyle(pages);
      const inset = (side: string) => Number.parseFloat(side) || 0;
      onSize({
        width: element.clientWidth - inset(padding.paddingLeft) - inset(padding.paddingRight),
        height: element.clientHeight - inset(padding.paddingTop) - inset(padding.paddingBottom),
        gutter: inset(padding.columnGap),
      });
    };
    report();

    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', report);
      return () => window.removeEventListener('resize', report);
    }
    const observer = new ResizeObserver(report);
    observer.observe(element);
    observer.observe(pages);
    return () => observer.disconnect();
  }, [port, stack, onSize]);
}
