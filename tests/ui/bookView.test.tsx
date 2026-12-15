// @vitest-environment jsdom
/**
 * The book view (§12): the pages two beside each other on the canvas, and
 * the group of the ribbon that says how they lie.
 */
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ComponentProps } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { railPages } from '../../src/state/selectors';
import { Canvas } from '../../src/ui/Canvas';
import { LocaleProvider } from '../../src/ui/locale';
import { ToolbarLayoutGroup } from '../../src/ui/ToolbarLayoutGroup';
import { makeDocState, makeOrder } from '../state/fixture';
import { FROM, TO, drag, stubSheetEnvironment } from './sheetFixture';

const noop = (): void => undefined;

type CanvasSetup = Partial<ComponentProps<typeof Canvas>>;
type GroupProps = ComponentProps<typeof ToolbarLayoutGroup>;

/** A document of six blank pages. */
function sixPages() {
  const doc = makeDocState();
  const order = makeOrder(6);
  return {
    ...doc,
    pageCount: 6,
    pageSizes: Array.from({ length: 6 }, () => ({ width: 595, height: 842 })),
    order,
    initial: { ...doc.initial, order },
  };
}

/** A canvas of six pages, laid out as `setup` says; the way can be changed afterwards. */
function mountCanvas(setup: CanvasSetup = {}, activePosition = 0) {
  stubSheetEnvironment();
  const doc = sixPages();
  const onAddMarkup = vi.fn();
  const onSize = vi.fn();
  const props = {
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
    activePosition,
    onAddMarkup,
    onAddBurn: noop,
    onAddField: noop,
    onCrop: noop,
    onActivate: noop,
    onGoToPage: noop,
    onSize,
    ...setup,
  } satisfies ComponentProps<typeof Canvas>;
  const view = render(<Canvas {...props} />);
  return {
    ...view,
    onAddMarkup,
    onSize,
    relayout: (next: CanvasSetup) => view.rerender(<Canvas {...props} {...next} />),
  };
}

/** Where each page stands: its place in the book view, or in the column. */
function places(container: HTMLElement): string[] {
  const prefix = 'canvas__slot--';
  return [...container.querySelectorAll('.canvas__slot')].map(
    (slot) => [...slot.classList].find((name) => name.startsWith(prefix))?.slice(prefix.length) ?? 'column',
  );
}

/** After which pages a line of the stack ends; none where the pages lie one under the other. */
function breaks(container: HTMLElement): string[] {
  const after: string[] = [];
  for (const node of container.querySelector('.canvas__pages')?.children ?? []) {
    if (node.classList.contains('canvas__break')) after.push(node.previousElementSibling?.getAttribute('data-position') ?? '');
  }
  return after;
}

describe('the pages on the canvas', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('AT-Y02 names the place of every page when two pages are shown, and builds no sheet anew', () => {
    const { container, relayout } = mountCanvas();
    const sheets = [...container.querySelectorAll('.canvas__slot > *')];
    expect(container.querySelector('.canvas__pages--two')).toBeNull();
    expect(places(container)).toEqual(['column', 'column', 'column', 'column', 'column', 'column']);
    expect(breaks(container)).toEqual([]);

    relayout({ twoPages: true });
    expect(container.querySelector('.canvas__pages--two')).not.toBeNull();
    expect(places(container)).toEqual(['left', 'right', 'left', 'right', 'left', 'right']);
    // A spread is one line of the stack: it ends after its right page, and the last one is no line's end.
    expect(breaks(container)).toEqual(['1', '3']);

    relayout({ twoPages: true, coverPage: true });
    // The cover, two pairs, and the last page left over.
    expect(places(container)).toEqual(['alone', 'left', 'right', 'left', 'right', 'alone']);
    expect(breaks(container)).toEqual(['0', '2', '4']);

    // The cover alone is a way of the book view: one page under the other shows no place.
    relayout({ twoPages: false, coverPage: true });
    expect(container.querySelector('.canvas__pages--two')).toBeNull();
    expect(places(container)).toEqual(['column', 'column', 'column', 'column', 'column', 'column']);
    expect(breaks(container)).toEqual([]);

    // No sheet was built anew on the way: what was put on a page is still on it.
    [...container.querySelectorAll('.canvas__slot > *')].forEach((sheet, at) => expect(sheet).toBe(sheets[at]));
  });

  it('AT-Y03 reports the gap of the stack beside its room, whichever way the pages lie', () => {
    const computed = window.getComputedStyle.bind(window);
    const sizes: Record<string, [number, number]> = { canvas: [1000, 600] };
    vi.spyOn(Element.prototype, 'clientWidth', 'get').mockImplementation(function (this: Element) {
      return sizes[this.className]?.[0] ?? 0;
    });
    vi.spyOn(Element.prototype, 'clientHeight', 'get').mockImplementation(function (this: Element) {
      return sizes[this.className]?.[1] ?? 0;
    });
    vi.spyOn(window, 'getComputedStyle').mockImplementation(
      (element) =>
        (element.classList.contains('canvas__pages')
          ? {
              paddingTop: '16px',
              paddingRight: '16px',
              paddingBottom: '64px',
              paddingLeft: '16px',
              columnGap: '20px',
            }
          : computed(element)) as unknown as CSSStyleDeclaration,
    );
    const { onSize, relayout } = mountCanvas();
    expect(onSize).toHaveBeenLastCalledWith({ width: 968, height: 520, gutter: 20 });

    // jsdom has no ResizeObserver, so the canvas listens to the window.
    relayout({ twoPages: true });
    fireEvent(window, new Event('resize'));
    expect(onSize).toHaveBeenCalledTimes(2);
    expect(onSize).toHaveBeenLastCalledWith({ width: 968, height: 520, gutter: 20 });
  });

  it('AT-Y06 brings the active page back under the middle when the way of lying changes, and scrolls nothing on opening', () => {
    // jsdom scrolls nothing into view; the page that is asked for is what matters here.
    const sent: string[] = [];
    Object.defineProperty(Element.prototype, 'scrollIntoView', {
      configurable: true,
      value(this: Element) {
        sent.push(this.closest('.canvas__slot')?.getAttribute('data-position') ?? '');
      },
    });
    const { relayout } = mountCanvas({}, 3);
    expect(sent).toEqual([]);

    relayout({ twoPages: true });
    expect(sent).toEqual(['3']);

    // The same way again moves nothing.
    relayout({ twoPages: true });
    expect(sent).toEqual(['3']);

    relayout({ twoPages: true, coverPage: true });
    expect(sent).toEqual(['3', '3']);
  });

  it('AT-Y06 lets a page take the size of the new zoom the moment the zoom changes, and not the size of a paint that is over', async () => {
    const { container, relayout } = mountCanvas();
    const canvas = container.querySelector('.canvas__slot canvas') as HTMLCanvasElement;
    await waitFor(() => expect(canvas.style.width).toBe('595px'));

    // The page is seated by where it lies: a sheet that kept the size of the
    // old paint until the new one is made would stand at the wrong place.
    relayout({ zoom: 50 });
    expect(canvas.style.width).toBe('0px');
    expect(canvas.parentElement?.style.minWidth).toBe('298px');

    // The paint of this zoom has a size again.
    await waitFor(() => expect(canvas.style.width).toBe('595px'));
  });

  it('AT-Y09 puts a box drawn on the right page of a spread on that page alone', async () => {
    const { container, onAddMarkup } = mountCanvas({ twoPages: true, coverPage: true, tool: 'box' });
    await waitFor(() =>
      expect(
        container.querySelector('.canvas__slot--right .sheet__overlay:not(.sheet__overlay--pending)')?.getAttribute('width'),
      ).toBe('595'),
    );

    const sheetOf = (place: string) =>
      container.querySelector(`.canvas__slot--${place} canvas`) as HTMLCanvasElement;
    drag(sheetOf('right'), FROM, TO);
    drag(sheetOf('alone'), FROM, TO);

    // The words under the box are read before the markup is laid down.
    await waitFor(() => expect(onAddMarkup).toHaveBeenCalledTimes(2));
    // The first page stands alone; the second lies on the left of the third.
    expect(onAddMarkup.mock.calls.map(([pageId, kind]) => [pageId, kind])).toEqual([
      ['page-2', 'box'],
      ['page-0', 'box'],
    ]);
  });
});

describe('the group of the ribbon that says how the pages lie', () => {
  afterEach(cleanup);

  const onToggleTwoPages = vi.fn();
  const onToggleCoverPage = vi.fn();
  const group = (setup: Partial<GroupProps> = {}, locale: 'en' | 'de' = 'en') => (
    <LocaleProvider storage={{ getItem: () => locale, setItem: () => undefined }} languages={[]}>
      <ToolbarLayoutGroup
        ready
        zoomMode="fit-width"
        twoPages={false}
        coverPage={false}
        onFitWidth={noop}
        onFitPage={noop}
        onToggleTwoPages={onToggleTwoPages}
        onToggleCoverPage={onToggleCoverPage}
        {...setup}
      />
    </LocaleProvider>
  );
  const button = (name: string): HTMLButtonElement => screen.getByRole('button', { name }) as HTMLButtonElement;

  it('AT-Y07 shows what is on as pressed and offers the cover only while two pages are shown', () => {
    vi.clearAllMocks();
    const view = render(group());
    expect(button('Two pages').getAttribute('aria-pressed')).toBe('false');
    expect(screen.queryByRole('button', { name: 'Cover page' })).toBeNull();

    fireEvent.click(button('Two pages'));
    expect(onToggleTwoPages).toHaveBeenCalledOnce();

    view.rerender(group({ twoPages: true }));
    expect(button('Two pages').getAttribute('aria-pressed')).toBe('true');
    expect(button('Cover page').getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(button('Cover page'));
    expect(onToggleCoverPage).toHaveBeenCalledOnce();

    view.rerender(group({ twoPages: true, coverPage: true }));
    expect(button('Cover page').getAttribute('aria-pressed')).toBe('true');

    // The narrow window wraps the operations into rows. The two are one item
    // of their row, so the rows never part them.
    expect(button('Cover page').parentElement).toBe(button('Two pages').parentElement);
  });

  it('AT-Y07 offers the way the pages lie from the first document on', () => {
    // Without pages there is nothing to lay out, and the ribbon of the first
    // screen keeps the line it had.
    render(group({ ready: false }));
    expect(screen.queryByRole('button', { name: 'Two pages' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Cover page' })).toBeNull();
  });

  it('AT-Y07 speaks German', () => {
    render(group({ twoPages: true }, 'de'));
    expect(button('Zwei Seiten')).toBeTruthy();
    expect(button('Deckblatt')).toBeTruthy();
  });
});
