// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { SessionProvider, useSession } from '../../src/state/context';
import { Canvas } from '../../src/ui/Canvas';
import { useViewport } from '../../src/ui/useViewport';
import { makeDocState } from '../state/fixture';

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

    expect(onSize).toHaveBeenCalledWith({ width: 968, height: 520 });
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
    expect(onSize).toHaveBeenLastCalledWith({ width: 1000, height: 600 });

    // jsdom has no ResizeObserver, so the canvas listens to the window.
    fireEvent(window, new Event('resize'));
    expect(onSize).toHaveBeenCalledTimes(2);
  });

  it('AT-U55 leaves the zoom alone while no document is open', () => {
    const { result } = renderHook(
      () => {
        const { state } = useSession();
        const viewport = useViewport(null, state.zoom, state.zoomMode);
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
        const viewport = useViewport(turned, state.zoom, state.zoomMode);
        return { state, viewport };
      },
      { wrapper: SessionProvider },
    );

    act(() => result.current.viewport.reportSize({ width: 1000, height: 600 }));
    act(() => result.current.viewport.fit('fit-page'));

    // 1000 x 600 around 595 x 842 fits at 71.3 %; around the same page turned, at 100.8 %.
    expect(result.current.state.zoom).toBe(100.8);
  });
});
