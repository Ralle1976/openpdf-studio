// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { SessionProvider, useSession } from '../../src/state/context';
import { Canvas } from '../../src/ui/Canvas';
import { useViewport } from '../../src/ui/useViewport';
import { makeDocState, makeOrder } from '../state/fixture';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const noop = (): void => undefined;

/** Lays the canvas out: a scrollport of 1000×600 around a page stack of 968×4000. */
function layoutWithPadding(padding: string[]): void {
  const sizes: Record<string, [number, number]> = {
    canvas: [1000, 600],
    'canvas__pages': [968, 4000],
  };
  vi.spyOn(Element.prototype, 'clientWidth', 'get').mockImplementation(function (this: Element) {
    return sizes[this.className]?.[0] ?? 0;
  });
  vi.spyOn(Element.prototype, 'clientHeight', 'get').mockImplementation(function (this: Element) {
    return sizes[this.className]?.[1] ?? 0;
  });
  vi.spyOn(window, 'getComputedStyle').mockImplementation(
    () =>
      ({
        paddingTop: padding[0],
        paddingRight: padding[1],
        paddingBottom: padding[2],
        paddingLeft: padding[3],
      }) as unknown as CSSStyleDeclaration,
  );
}

describe('the viewport', () => {
  // The page stack is as tall as its pages. Fit page needs the height that is
  // on the screen, or it fits the width and nothing more.
  it('AT-U54 reports the visible canvas without the padding of the page stack', () => {
    layoutWithPadding(['16px', '16px', '64px', '16px']);
    const onSize = vi.fn();

    render(
      <Canvas
        doc={makeDocState()}
        pages={[]}
        boxes={[]}
        zoom={100}
        tool={null}
        burnText=""
        fontSize={12}
        color="#000000"
        signature={null}
        matches={[]}
        selectedBurnId={null}
        activePosition={0}
        onAddMarkup={noop}
        onAddBurn={noop}
        onAddField={noop}
        onCrop={noop}
        onActivate={noop}
        onGoToPage={noop}
        onSize={onSize}
      />,
    );

    expect(onSize).toHaveBeenCalledWith({ width: 968, height: 520, gutter: 0 });
  });

  it('AT-U54 measures again when the canvas changes its size', () => {
    layoutWithPadding(['0px', '0px', '0px', '0px']);
    const onSize = vi.fn();
    render(
      <Canvas
        doc={makeDocState()}
        pages={[]}
        boxes={[]}
        zoom={100}
        tool={null}
        burnText=""
        fontSize={12}
        color="#000000"
        signature={null}
        matches={[]}
        selectedBurnId={null}
        activePosition={0}
        onAddMarkup={noop}
        onAddBurn={noop}
        onAddField={noop}
        onCrop={noop}
        onActivate={noop}
        onGoToPage={noop}
        onSize={onSize}
      />,
    );
    expect(onSize).toHaveBeenLastCalledWith({ width: 1000, height: 600, gutter: 0 });

    // jsdom has no ResizeObserver, so the canvas listens to the window.
    fireEvent(window, new Event('resize'));
    expect(onSize).toHaveBeenCalledTimes(2);
  });

  it('AT-U55 leaves the zoom alone while no document is open', () => {
    const { result } = renderHook(
      () => {
        const { state } = useSession();
        const viewport = useViewport(null, state.zoom, state.zoomMode, state.twoPages, state.coverPage);
        return { state, viewport };
      },
      { wrapper: SessionProvider },
    );

    act(() => result.current.viewport.step(1));
    act(() => result.current.viewport.fit('fit-page'));

    expect(result.current.state.zoom).toBe(100);
    expect(result.current.state.zoomMode).toBe('fit-width');
  });

  it('AT-U89 fits a page that lies on its side in its turned shape', () => {
    const base = makeDocState();
    const turned = {
      ...base,
      active: 0,
      order: [{ ...base.order[0]!, rotation: 90 as const }, ...base.order.slice(1)],
    };
    const { result } = renderHook(
      () => {
        const { state } = useSession();
        const viewport = useViewport(turned, state.zoom, state.zoomMode, state.twoPages, state.coverPage);
        return { state, viewport };
      },
      { wrapper: SessionProvider },
    );

    act(() => result.current.viewport.reportSize({ width: 1000, height: 600, gutter: 0 }));
    act(() => result.current.viewport.fit('fit-page'));

    // 1000 x 600 around 595 x 842 fits at 71.3 %; around the same page turned, at 100.8 %.
    expect(result.current.state.zoom).toBe(100.8);
  });
});

/** A canvas that offers 968 x 520 to the pages and keeps 20 px between two of them. */
const ROOM = { width: 968, height: 520, gutter: 20 };

describe('the book view', () => {
  it('AT-Y04 fits a spread: both widths with the gap between them, and the height of the taller page', () => {
    const { result } = renderHook(
      () => {
        const { state } = useSession();
        const viewport = useViewport(makeDocState(), state.zoom, state.zoomMode, state.twoPages, state.coverPage);
        return { state, viewport };
      },
      { wrapper: SessionProvider },
    );
    act(() => result.current.viewport.reportSize(ROOM));
    act(() => result.current.viewport.fit('fit-width'));
    expect(result.current.state.zoom).toBe(162.7);

    act(() => result.current.viewport.toggleTwoPages());
    // The first two pages lie beside each other: 1190 pt, and the 20 px between them stay free.
    expect(result.current.state.twoPages).toBe(true);
    expect(result.current.state.zoom).toBe(79.6);

    act(() => result.current.viewport.fit('fit-page'));
    expect(result.current.state.zoom).toBe(61.7);

    // The cover stands alone, but it is measured as a spread of two of itself:
    // it keeps the zoom of the spreads around it instead of filling the canvas
    // and leaving them wider than the room.
    act(() => result.current.viewport.toggleCoverPage());
    expect(result.current.state.coverPage).toBe(true);
    expect(result.current.state.zoom).toBe(61.7);
    act(() => result.current.viewport.fit('fit-width'));
    expect(result.current.state.zoom).toBe(79.6);
  });

  it('AT-Y04 takes the widest spread of the document, whichever page is active', () => {
    // Two upright pages, then two lying on their side. Fitted by the spread of
    // the active page, the second spread would be 1190 pt at 79.6 % — wider
    // than the canvas, which then scrolls sideways.
    const base = makeDocState();
    const doc = {
      ...base,
      order: makeOrder(4),
      pageSizes: [
        { width: 595, height: 842 },
        { width: 595, height: 842 },
        { width: 842, height: 595 },
        { width: 842, height: 595 },
      ],
    };
    const zooms = [0, 2].map((active) => {
      const { result } = renderHook(
        () => {
          const { state } = useSession();
          const viewport = useViewport({ ...doc, active }, state.zoom, state.zoomMode, state.twoPages, state.coverPage);
          return { state, viewport };
        },
        { wrapper: SessionProvider },
      );
      act(() => result.current.viewport.reportSize(ROOM));
      act(() => result.current.viewport.toggleTwoPages());
      const width = result.current.state.zoom;
      act(() => result.current.viewport.fit('fit-page'));
      return [width, result.current.state.zoom];
    });

    // The widest spread, two pages of 842 pt, fits the room at 56.2 %; the
    // tallest page of the document, 842 pt in 520 px, would allow 61.7 %.
    expect(zooms).toEqual([
      [56.2, 56.2],
      [56.2, 56.2],
    ]);
  });

  it('AT-Y05 sets the way of lying and the zoom that fits it in one step, and leaves a zoom chosen by hand alone', () => {
    // Every state the session goes through is written down: the new way must
    // never be seen with the zoom of the old one.
    const seen: string[] = [];
    function Probe() {
      const { state } = useSession();
      seen.push(`${state.twoPages}:${state.zoom}`);
      return null;
    }
    const { result } = renderHook(
      () => {
        const { state } = useSession();
        const viewport = useViewport(makeDocState(), state.zoom, state.zoomMode, state.twoPages, state.coverPage);
        return { state, viewport };
      },
      {
        wrapper: ({ children }) => (
          <SessionProvider>
            {children}
            <Probe />
          </SessionProvider>
        ),
      },
    );
    act(() => result.current.viewport.reportSize(ROOM));
    act(() => result.current.viewport.fit('fit-width'));

    seen.length = 0;
    act(() => result.current.viewport.toggleTwoPages());
    expect(seen).toEqual(['true:79.6']);

    // A step of the zoom is a level chosen by hand: the way may change, the level stays.
    act(() => result.current.viewport.step(1));
    const chosen = result.current.state.zoom;
    seen.length = 0;
    act(() => result.current.viewport.toggleTwoPages());
    expect(result.current.state.twoPages).toBe(false);
    expect(result.current.state.zoom).toBe(chosen);
    expect(seen).toEqual([`false:${chosen}`]);
  });

  it('AT-Y05 hands out the same callbacks while the session changes elsewhere', () => {
    // The ribbon and the keyboard hold on to what the viewport hands out. A
    // change elsewhere in the session must not build it anew.
    const doc = makeDocState();
    const { result } = renderHook(
      () => {
        const { state, dispatch } = useSession();
        const viewport = useViewport(doc, state.zoom, state.zoomMode, state.twoPages, state.coverPage);
        return { state, dispatch, viewport };
      },
      { wrapper: SessionProvider },
    );
    const toggle = result.current.viewport.toggleTwoPages;
    const fit = result.current.viewport.fit;

    act(() => result.current.dispatch({ type: 'panel/toggle', panel: 'rail' }));
    expect(result.current.state.railOpen).toBe(false);
    expect(result.current.viewport.toggleTwoPages).toBe(toggle);
    expect(result.current.viewport.fit).toBe(fit);
  });
});
