import { useEffect, useLayoutEffect, type RefObject } from 'react';

/**
 * What gives way in the status bar when the bar is too narrow for everything
 * it has to say, first to last.
 *
 * The hint names a tool that is pressed in the ribbon as well; the privacy
 * note stands on the first screen and in the help; the spread indicator is
 * named by the page range of the strip too; the geometry, the weight and the
 * zoom of the strip are read in the page rail and in the ribbon as well. The
 * reading that the work is kept comes last, and the warning that nothing is
 * kept never gives way here: on a narrow screen it gets the whole bar.
 */
const YIELDS: readonly (readonly string[])[] = [
  ['.status__hint'],
  ['.status__privacy'],
  ['.status__spread-sep', '.status__spread'],
  ['.status__geometry'],
  ['.status__weight'],
  ['.status__zoom'],
  ['.status__kept'],
];

/** Whether the text of a node is cut by the box of the node. */
function truncated(node: HTMLElement): boolean {
  const text = document.createRange();
  text.selectNodeContents(node);
  // A tree that lays nothing out measures no text.
  const measured = text.getBoundingClientRect?.();
  return measured !== undefined && measured.width > node.getBoundingClientRect().width + 0.05;
}

/** Whether every reading of the bar lies whole inside the live region. */
function fits(live: HTMLElement): boolean {
  const right = live.getBoundingClientRect().right;
  const strip = live.querySelector<HTMLElement>('.status__measure');
  // The strip takes the room that is left and ends with ellipsis. Its full text
  // must fit in the room that is left; otherwise the readings before it give
  // way one by one until it does.
  if (strip && truncated(strip)) return false;
  const others = [...live.children].filter((child) => child !== strip);
  return others.every((child) => child.getBoundingClientRect().right <= right + 0.5);
}

/**
 * Shows every reading again and hides them in turn until the bar fits.
 *
 * All of it happens before the page is painted, so no reading is seen giving
 * way: the bar goes from one settled state to the next.
 */
function settle(live: HTMLElement): void {
  const readings = YIELDS.map((selectors) =>
    selectors
      .map((selector) => live.querySelector<HTMLElement>(selector))
      .filter((node): node is HTMLElement => node !== null),
  );
  for (const reading of readings) for (const node of reading) node.removeAttribute('hidden');
  for (const reading of readings) {
    if (fits(live)) break;
    for (const node of reading) node.setAttribute('hidden', '');
  }
}

/**
 * Yields the readings of the status bar in the order of `YIELDS` whenever the
 * bar is too narrow for them (§12).
 *
 * The words of the bar have other widths in every language and with every
 * page count, so the room is measured in the page instead of being guessed by
 * a rule of the width of the window. The bar is measured after every render
 * and whenever its room changes; a tree that lays nothing out, like the one
 * of the suite, hides nothing.
 */
export function useStatusBarYield(live: RefObject<HTMLDivElement | null>): void {
  useLayoutEffect(() => {
    const node = live.current;
    if (node) settle(node);
  });

  useEffect(() => {
    const node = live.current;
    if (!node) return;
    const again = () => settle(node);
    // The words take their width from the fonts, and a font can arrive after
    // the first measure.
    document.fonts?.addEventListener('loadingdone', again);
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', again);
      return () => {
        window.removeEventListener('resize', again);
        document.fonts?.removeEventListener('loadingdone', again);
      };
    }
    const observer = new ResizeObserver(again);
    observer.observe(node);
    return () => {
      observer.disconnect();
      document.fonts?.removeEventListener('loadingdone', again);
    };
  }, [live]);
}
