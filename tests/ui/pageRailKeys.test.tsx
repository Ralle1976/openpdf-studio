// @vitest-environment jsdom
/**
 * The keys of the rail.
 *
 * The list of the pages was a listbox with no stop of the Tab key and no key
 * that walked it: a page could be chosen with the mouse only. It is one stop
 * now, and its keys do what the clicks do.
 */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { App } from '../../src/App';
import type { PageBox } from '../../src/core/frame';
import { railPages } from '../../src/state/selectors';
import type { DocumentState } from '../../src/state/types';
import { PageRail } from '../../src/ui/PageRail';
import { shortcutById, shortcutByKeys } from '../../src/ui/shortcuts';
import { makeDocState, makeOrder } from '../state/fixture';
import { openFive, slotWithFive } from './studioFixture';
import { stubSheetEnvironment } from './sheetFixture';

/** A page of the sample document: A4 portrait. */
const A4: PageBox = { x: 0, y: 0, width: 595, height: 842 };

beforeEach(() => {
  stubSheetEnvironment();
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

/** Opens the workbench on the kept document, and puts the focus on its list. */
async function openRail() {
  render(<App slot={slotWithFive()} open={openFive} />);
  await screen.findByTestId('kept-notice');
  const list = screen.getByRole<HTMLUListElement>('listbox', { name: 'Pages' });
  list.focus();
  return { list, option: (name: string) => screen.getByRole('option', { name }) };
}

/** The option the keys stand on: the one the list names. */
const standingOn = (list: HTMLElement): HTMLElement | null =>
  document.getElementById(list.getAttribute('aria-activedescendant') ?? '');

/** Whether the option carries the attribute as "true". */
const on = (option: HTMLElement, attribute: string): boolean =>
  option.getAttribute(attribute) === 'true';

/** The page the status bar names. */
const shown = (): string => screen.getByTestId('active-page').textContent ?? '';

/** The rail on its own, for what a page says before any key is pressed. */
function rail(doc: DocumentState) {
  const noop = () => undefined;
  return (
    <PageRail
      doc={doc}
      pages={railPages(doc)}
      boxes={doc.order.map(() => A4)}
      onSelect={noop}
      onRotate={noop}
      onDuplicate={noop}
      onRemove={noop}
      onMove={noop}
      onReorder={noop}
    />
  );
}

describe('the keys of the rail', () => {
  it('AT-U137 makes the list of the pages a stop of the Tab key that names the page the keys stand on', async () => {
    const { list, option } = await openRail();

    expect(list.tabIndex).toBe(0);
    expect(document.activeElement).toBe(list);
    // A list that takes several pages says so, or a screen reader never tells
    // that they can be chosen.
    expect(list.getAttribute('aria-multiselectable')).toBe('true');

    // Before any key is pressed the keys stand on the page that is shown.
    expect(standingOn(list)).toBe(option('Page 1'));
  });

  it('AT-U137 walks down and up: a plain key selects the page it comes to and shows it', async () => {
    const { list, option } = await openRail();

    fireEvent.keyDown(list, { key: 'ArrowDown' });

    expect(on(option('Page 2'), 'aria-selected')).toBe(true);
    expect(on(option('Page 2'), 'aria-current')).toBe(true);
    expect(on(option('Page 1'), 'aria-selected')).toBe(false);
    expect(shown()).toContain('Page 2 / 5');
    expect(standingOn(list)).toBe(option('Page 2'));

    fireEvent.keyDown(list, { key: 'End' });
    expect(shown()).toContain('Page 5 / 5');
    expect(standingOn(list)).toBe(option('Page 5'));

    // At the end of the list a key has nowhere to go, and it leaves the selection alone.
    fireEvent.keyDown(list, { key: 'ArrowDown' });
    expect(on(option('Page 5'), 'aria-selected')).toBe(true);
    expect(shown()).toContain('Page 5 / 5');

    fireEvent.keyDown(list, { key: 'Home' });
    expect(shown()).toContain('Page 1 / 5');
    fireEvent.keyDown(list, { key: 'ArrowUp' });
    expect(shown()).toContain('Page 1 / 5');
    fireEvent.keyDown(list, { key: 'ArrowDown' });
    fireEvent.keyDown(list, { key: 'ArrowUp' });
    expect(shown()).toContain('Page 1 / 5');
    expect(standingOn(list)).toBe(option('Page 1'));
  });

  it('AT-U137 extends the selection from the anchor with Shift, and keeps the page on the canvas', async () => {
    const { list, option } = await openRail();
    const listScrolls: ScrollToOptions[] = [];
    list.scrollTo = ((opts?: ScrollToOptions | number) => {
      if (opts && typeof opts === 'object') listScrolls.push(opts);
    }) as typeof list.scrollTo;
    vi.spyOn(list, 'getBoundingClientRect').mockReturnValue({
      top: 0,
      bottom: 100,
      left: 0,
      right: 200,
      width: 200,
      height: 100,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    });
    vi.spyOn(option('Page 2'), 'getBoundingClientRect').mockReturnValue({
      top: 140,
      bottom: 220,
      left: 0,
      right: 200,
      width: 200,
      height: 80,
      x: 0,
      y: 140,
      toJSON: () => ({}),
    });

    fireEvent.keyDown(list, { key: 'ArrowDown' });
    fireEvent.keyDown(list, { key: 'Home' });
    fireEvent.keyDown(list, { key: 'ArrowDown', shiftKey: true });

    // A ranged key works on a group of pages: pulling the canvas away would
    // hide the page the user is still looking at.
    expect(on(option('Page 1'), 'aria-current')).toBe(true);
    expect(on(option('Page 1'), 'aria-selected')).toBe(true);
    expect(on(option('Page 2'), 'aria-selected')).toBe(true);
    expect(on(option('Page 2'), 'aria-current')).toBe(false);
    expect(standingOn(list)).toBe(option('Page 2'));
    // The rail list itself scrolls to keep the walked page in view without
    // calling Element.scrollIntoView on ancestor containers (#31).
    expect(listScrolls.length).toBeGreaterThan(0);
    expect(listScrolls.at(-1)?.top).toBe(120);

    // The anchor stays where the click put it: the second step widens the range.
    fireEvent.keyDown(list, { key: 'ArrowDown', shiftKey: true });
    expect([1, 2, 3].map((page) => on(option(`Page ${page}`), 'aria-selected'))).toEqual([
      true,
      true,
      true,
    ]);
    expect(on(option('Page 4'), 'aria-selected')).toBe(false);
    expect(standingOn(list)).toBe(option('Page 3'));
    expect(on(option('Page 1'), 'aria-current')).toBe(true);

    // Space selects the page the keys stand on, the way a click on it does.
    fireEvent.keyDown(list, { key: ' ' });
    expect(on(option('Page 3'), 'aria-current')).toBe(true);
    expect(on(option('Page 1'), 'aria-selected')).toBe(false);
    expect(shown()).toContain('Page 3 / 5');
  });

  it('AT-U137 toggles the page the keys stand on with Ctrl+Space', async () => {
    const { list, option } = await openRail();

    fireEvent.keyDown(list, { key: 'ArrowDown' });
    fireEvent.keyDown(list, { key: 'ArrowUp', shiftKey: true });

    expect(on(option('Page 1'), 'aria-selected')).toBe(true);
    expect(on(option('Page 2'), 'aria-selected')).toBe(true);

    fireEvent.keyDown(list, { key: ' ', ctrlKey: true });

    // The page the keys stand on leaves the selection; the others stay, and
    // the canvas does not move.
    expect(on(option('Page 1'), 'aria-selected')).toBe(false);
    expect(on(option('Page 2'), 'aria-selected')).toBe(true);
    expect(on(option('Page 2'), 'aria-current')).toBe(true);
    expect(standingOn(list)).toBe(option('Page 1'));

    fireEvent.keyDown(list, { key: ' ', ctrlKey: true });
    expect(on(option('Page 1'), 'aria-selected')).toBe(true);
  });

  it('AT-U137 leaves Ctrl+Down to the workbench, which shows the next page without touching the selection', async () => {
    const { list, option } = await openRail();

    fireEvent.keyDown(list, { key: 'ArrowDown' });
    fireEvent.keyDown(list, { key: 'Home' });

    fireEvent.keyDown(list, { key: 'ArrowDown', ctrlKey: true });

    expect(on(option('Page 1'), 'aria-selected')).toBe(true);
    expect(on(option('Page 2'), 'aria-selected')).toBe(false);
    expect(on(option('Page 2'), 'aria-current')).toBe(true);
    expect(shown()).toContain('Page 2 / 5');
    // The keys follow the canvas: they stand on the page it shows.
    expect(standingOn(list)).toBe(option('Page 2'));

    // Alt moves a page, and is no key of the rail either: the selection moves
    // with the page, and the canvas stays where it was.
    fireEvent.keyDown(list, { key: 'Home' });
    fireEvent.keyDown(list, { key: 'ArrowDown', altKey: true });
    expect(on(option('Page 1'), 'aria-selected')).toBe(false);
    expect(on(option('Page 2'), 'aria-selected')).toBe(true);
    expect(on(option('Page 1'), 'aria-current')).toBe(true);
  });

  it('AT-U137 writes the keys of the rail in the registry, as keys of the rail alone', () => {
    const keys = (id: string) => shortcutById(id).keys;
    expect([keys('rail.next'), keys('rail.previous')]).toEqual(['↓', '↑']);
    expect([keys('rail.first'), keys('rail.last')]).toEqual(['Home', 'End']);
    expect([keys('rail.extendDown'), keys('rail.extendUp')]).toEqual(['Shift+↓', 'Shift+↑']);
    expect([keys('rail.replace'), keys('rail.toggle')]).toEqual(['Space', 'Ctrl+Space']);

    // None of them is a command of the workbench: Down walks the rail where
    // the rail has the focus, and does nothing anywhere else.
    for (const key of ['↓', '↑', 'Shift+↓', 'Shift+↑', 'Home', 'End', 'Space', 'Ctrl+Space']) {
      expect(shortcutByKeys(key), key).toBeUndefined();
    }
  });

  it('AT-U138 says of a deleted page that it is deleted, and draws its frame', () => {
    const doc = makeDocState({
      order: makeOrder(3).map((entry, index) => (index === 1 ? { ...entry, deleted: true } : entry)),
    });
    render(rail(doc));

    // The frame of a deleted page is empty; the words have to say what the eye sees.
    const gone = screen.getByRole('option', { name: 'Page 2, deleted' });
    expect(gone.querySelector('.rail__placeholder svg')).toBeTruthy();
    expect(screen.getByRole('option', { name: 'Page 3' })).toBeTruthy();
  });
});
