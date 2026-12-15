// @vitest-environment jsdom
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import type { ComponentProps } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { railPages } from '../../src/state/selectors';
import { Canvas } from '../../src/ui/Canvas';
import { makeDocState, makeOrder } from '../state/fixture';
import { stubSheetEnvironment } from './sheetFixture';

const noop = (): void => undefined;

type Props = ComponentProps<typeof Canvas>;

/** The props of the canvas apart from the active page, which changes while it is shown. */
type Fixed = Omit<Props, 'activePosition'>;

/** Three pages of 100 px in a scrollport of 240 px, the second one under the middle. */
const SPREAD: Record<string, [number, number]> = { '0': [-40, 60], '1': [76, 176], '2': [192, 292] };
/** The last page at the end of the document: mostly in view, never under the middle. */
const AT_THE_END: Record<string, [number, number]> = { '0': [-160, -60], '1': [44, 144], '2': [160, 260] };
/** Two pages beside each other (§12): the second and the third share the middle. */
const BOOK: Record<string, [number, number]> = {
  '0': [-160, -60],
  '1': [76, 176],
  '2': [76, 176],
  '3': [192, 292],
};

/** A document of four blank pages. */
function fourPages() {
  const doc = makeDocState();
  const order = makeOrder(4);
  return { ...doc, pageCount: 4, order, initial: { ...doc.initial, order } };
}

/** A canvas whose pages lie as the layout says, counted from the top edge of the port. */
function mount(activePosition = 0, spread = SPREAD, doc = makeDocState()) {
  stubSheetEnvironment();
  const laid = { ...spread };
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    // The port itself lies at the top edge: 0..240.
    const [top, bottom] = laid[(this as HTMLElement).dataset.position ?? ''] ?? [0, 240];
    return { top, bottom, left: 0, right: 0, width: 0, height: bottom - top } as DOMRect;
  });
  vi.spyOn(Element.prototype, 'clientHeight', 'get').mockReturnValue(240);
  // jsdom scrolls nothing into view; the call is what matters here.
  const intoView = vi.fn();
  Object.defineProperty(Element.prototype, 'scrollIntoView', { value: intoView, configurable: true });
  const onActivate = vi.fn();
  const props: Fixed = {
    doc,
    pages: railPages(doc),
    boxes: [],
    zoom: 100,
    tool: null,
    burnText: '',
    fontSize: 12,
    color: '#000000',
    signature: null,
    matches: [],
    selectedBurnId: null,
    onAddMarkup: noop,
    onAddBurn: noop,
    onAddField: noop,
    onCrop: noop,
    onActivate,
    onGoToPage: noop,
  };
  const view = render(<Canvas {...props} activePosition={activePosition} />);
  return {
    ...view,
    laid,
    port: view.container.querySelector('.canvas')!,
    props,
    onActivate,
    intoView,
    activate: (next: number) => view.rerender(<Canvas {...props} activePosition={next} />),
  };
}

/** The canvas was scrolled; `ms` later the scrolling has rested, or not yet. */
function scroll(port: Element, ms: number) {
  fireEvent.scroll(port);
  act(() => vi.advanceTimersByTime(ms));
}

describe('the active page of the canvas', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('AT-U83 becomes the page under the middle once the scrolling rests', () => {
    const { port, onActivate } = mount();

    scroll(port, 100);
    expect(onActivate).not.toHaveBeenCalled();
    // Every scroll event starts the wait anew; the canvas rests after it.
    scroll(port, 150);
    expect(onActivate).toHaveBeenCalledTimes(1);
    expect(onActivate).toHaveBeenCalledWith(1);
  });

  it('AT-U83 waits for a canvas that is still moving', () => {
    // On its way to a page the canvas passes other pages.
    const { port, onActivate } = mount();

    scroll(port, 140);
    scroll(port, 140);
    scroll(port, 140);
    expect(onActivate).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(150));
    expect(onActivate).toHaveBeenCalledTimes(1);
  });

  it('AT-U83 does not scroll to a page that came under the middle by scrolling', () => {
    // The canvas rests with the second page under the middle, and the session follows it.
    const { port, intoView, activate } = mount();

    scroll(port, 150);
    activate(1);
    expect(intoView).not.toHaveBeenCalled();
  });

  it('AT-U83 stays the page the canvas was sent to when that page cannot reach the middle', () => {
    const { port, intoView, onActivate, activate } = mount(0, AT_THE_END);

    activate(2);
    expect(intoView).toHaveBeenCalledWith({ block: 'center', behavior: 'smooth' });
    scroll(port, 150);
    // The middle of the port lies on the second page; the third one was asked for.
    expect(onActivate).not.toHaveBeenCalled();
  });

  it('AT-U83 gives way to the page under the middle once the canvas is scrolled on', () => {
    const { port, laid, onActivate, activate } = mount(0, AT_THE_END);

    activate(2);
    scroll(port, 150);
    expect(onActivate).not.toHaveBeenCalled();

    // The canvas moves on until the page it was sent to has left the port.
    laid['2'] = [300, 400];
    scroll(port, 150);
    expect(onActivate).toHaveBeenCalledWith(1);
  });

  it('AT-Y11 keeps the right page of a spread active while the spread lies under the middle', () => {
    const { port, intoView, onActivate, activate } = mount(0, BOOK, fourPages());

    // The canvas was sent to the right page of the spread: the row is centred
    // already, so nothing moves.
    activate(2);
    expect(intoView).toHaveBeenCalledTimes(1);
    scroll(port, 150);
    // The user scrolls on a little; the spread still lies under the middle.
    scroll(port, 150);
    expect(onActivate).not.toHaveBeenCalled();
  });

  it('AT-Y11 names the left page of a spread that came under the middle by scrolling', () => {
    const { port, onActivate } = mount(0, BOOK, fourPages());

    scroll(port, 150);
    expect(onActivate).toHaveBeenCalledExactlyOnceWith(1);
  });

  it('AT-U84 stays where it is when a page is activated by pointing at it', () => {
    // The page lies under the pointer: a scroll to it would move it away from there.
    const { container, intoView, onActivate, activate } = mount();

    fireEvent.pointerDown(container.querySelector('.canvas__slot[data-position="2"] canvas')!, {
      pointerId: 7,
    });
    expect(onActivate).toHaveBeenCalledWith(2);
    activate(2);
    expect(intoView).not.toHaveBeenCalled();
  });
});
