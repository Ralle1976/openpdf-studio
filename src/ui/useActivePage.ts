import { useEffect, useRef, type RefObject } from 'react';

import { pageUnderMiddle, visibleHeight, type PageSpan } from '../core/scroll';

/**
 * The page the canvas shows.
 *
 * All pages lie in one scrollport. The page under the middle of it is the
 * active one once the scrolling rests, and a page pointed at is too. A page
 * the session names is brought under the middle — unless the canvas brought
 * it there itself. When the pages come to lie another way, the page that was
 * active is brought back under the middle at once (§12).
 *
 * `way` names the way the pages lie; a canvas that is first shown scrolls
 * nothing. What comes back is what a page calls when the pointer works on it.
 */
export function useActivePage(
  port: RefObject<HTMLElement | null>,
  stack: RefObject<HTMLDivElement | null>,
  activePosition: number,
  way: string,
  onActivate: (position: number) => void,
): (position: number) => void {
  const lastPosition = useRef(activePosition);
  // The page the canvas shows already: it was pointed at, or it came under
  // the middle by scrolling. A scroll to it would move it away from there.
  const reached = useRef<number | null>(null);
  // The page the canvas was last sent to. At the end of a document it never
  // reaches the middle of the port; it keeps the lead while most of it is in view.
  const aimed = useRef<number | null>(null);
  const rest = useRef<number | null>(null);

  /** Where the pages lie, counted from the top edge of the port. */
  const spans = (): PageSpan[] => {
    const scroll = port.current;
    const element = stack.current;
    if (!scroll || !element) return [];
    const edge = scroll.getBoundingClientRect().top;
    return [...element.querySelectorAll<HTMLElement>('.canvas__slot')].map((slot) => {
      const box = slot.getBoundingClientRect();
      return {
        position: Number(slot.dataset.position),
        top: box.top - edge,
        bottom: box.bottom - edge,
      };
    });
  };

  useEffect(() => {
    if (lastPosition.current === activePosition) return;
    lastPosition.current = activePosition;
    if (reached.current === activePosition) {
      reached.current = null;
      return;
    }
    aimed.current = activePosition;
    scrollToPage(activePosition, true);
  }, [activePosition, stack]);

  const lastWay = useRef(way);

  /** Brings the named page into view: page 0 at the top edge of the room, any other under the middle. */
  const scrollToPage = (position: number, smooth: boolean) => {
    const portEl = port.current;
    const stackEl = stack.current;
    const slot = stackEl?.querySelector<HTMLElement>(`[data-position="${position}"]`);
    if (!portEl || !stackEl || !slot) return;
    const padding = Number.parseFloat(getComputedStyle(stackEl).paddingTop) || 0;
    slot.scrollIntoView({ block: position === 0 ? 'start' : 'center', behavior: smooth ? 'smooth' : 'auto' });
    // Page 0 stands at the top edge of the room: the stack's padding-top lifts it
    // above the port top, so scroll back up by the padding after aligning the start.
    if (position === 0) portEl.scrollTop = Math.max(0, portEl.scrollTop - padding);
  };

  useEffect(() => {
    if (way === lastWay.current) return;
    lastWay.current = way;
    aimed.current = activePosition;
    reached.current = null;
    scrollToPage(activePosition, false);
  }, [way, activePosition, stack]);

  // The page under the middle of the port becomes the active one once the
  // scrolling rests. On its way to a page the canvas passes other pages, and
  // the page it was sent to keeps the lead while most of it is in view.
  useEffect(() => {
    const scroll = port.current;
    if (!scroll) return;
    const wait = () => {
      window.clearTimeout(rest.current ?? undefined);
      rest.current = window.setTimeout(() => {
        const laid = spans();
        const height = scroll.clientHeight;
        const page = laid.find((span) => span.position === aimed.current);
        aimed.current = null;
        if (page && visibleHeight(page, height) * 2 >= page.bottom - page.top) return;
        const position = pageUnderMiddle(laid, height / 2, lastPosition.current);
        if (position === null || position === lastPosition.current) return;
        reached.current = position;
        onActivate(position);
      }, 150);
    };
    scroll.addEventListener('scroll', wait, { passive: true });
    return () => {
      scroll.removeEventListener('scroll', wait);
      window.clearTimeout(rest.current ?? undefined);
    };
  }, [port, stack, onActivate]);

  // A page under the pointer is in view; the canvas stays still while the
  // pointer works on it.
  return (position: number) => {
    aimed.current = null;
    reached.current = position;
    onActivate(position);
  };
}
