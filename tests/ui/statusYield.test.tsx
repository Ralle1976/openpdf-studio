// @vitest-environment jsdom
/**
 * The readings of the status bar give way in a fixed order.
 *
 * A bar too narrow for everything it has to say hides its readings one after
 * the other — the hint of the tool first, the reading that the work is kept
 * last, and the warning that nothing is kept never (§12, AT-Y13). The tree of
 * the suite lays nothing out, so the page is laid out here by hand: every
 * reading is given a width, the bar a room, and the test asks which readings
 * carry the attribute of the yield.
 */
import { act, cleanup, render } from '@testing-library/react';
import type { ComponentProps } from 'react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { StatusBar } from '../../src/ui/StatusBar';
import { makeDocState, makeOrder } from '../state/fixture';

/** The widths the readings take, in px. */
const WIDTHS: Record<string, number> = {
  status__document: 60,
  status__privacy: 140,
  status__kept: 120,
  status__warning: 160,
  status__hint: 145,
  status__export: 240,
  'status__spread-sep': 22,
  status__spread: 86,
  status__geometry: 100,
  status__weight: 55,
  status__zoom: 47,
};

/** The page range the strip begins with, in px. */
const PAGE_RANGE = 122;

/** The readings in the order in which they give way. */
const ORDER = ['status__hint', 'status__privacy', 'status__spread-sep', 'status__spread', 'status__geometry', 'status__weight', 'status__zoom', 'status__kept'];

/** The room the bar offers its readings, in px; the test sets it. */
let room = 2000;

/** Whether a reading is drawn: the attribute of the yield and the style of a narrow screen hide it. */
const drawn = (node: Element) => !node.hasAttribute('hidden') && getComputedStyle(node).display !== 'none';

/** The width of a node: its own, or — for the strip — the sum of its parts. */
function widthOf(node: Element): number {
  const own = [...node.classList].find((name) => name in WIDTHS);
  if (own) return WIDTHS[own]!;
  if (node.getAttribute('data-testid') === 'active-page') return PAGE_RANGE;
  return [...node.children].filter(drawn).reduce((sum, child) => sum + widthOf(child), 0);
}

/**
 * Lays the bar out the way the browser would: the readings stand in a row,
 * each after the one before it with the gap of the bar, and the live region
 * is as wide as the room.
 */
function layOutThePage(): void {
  HTMLElement.prototype.getBoundingClientRect = function (this: HTMLElement) {
    let left = 0;
    let width = 0;
    if (this.classList.contains('status__live')) {
      width = room;
    } else if (this.parentElement?.classList.contains('status__live')) {
      for (const sibling of this.parentElement.children) {
        if (sibling === this) break;
        if (drawn(sibling)) left += widthOf(sibling) + 14;
      }
      width = drawn(this) ? widthOf(this) : 0;
    } else if (drawn(this)) {
      width = widthOf(this);
    }
    return { left, right: left + width, top: 0, bottom: 18, width, height: 18, x: left, y: 0, toJSON: () => ({}) };
  };
  // The text of the strip is never cut in the page of the test: the strip
  // takes the width of its parts.
  Range.prototype.getBoundingClientRect = function (this: Range) {
    const strip = this.startContainer.parentElement?.closest('.status__measure');
    const width = strip ? strip.getBoundingClientRect().width : 0;
    return { left: 0, right: width, top: 0, bottom: 18, width, height: 18, x: 0, y: 0, toJSON: () => ({}) };
  };
}

/** The readings that carry the attribute of the yield, in the order in which they give way. */
const yielded = () =>
  [...document.querySelectorAll('.status__live [hidden]')]
    .map((node) => node.className)
    .sort((one, other) => ORDER.indexOf(one) - ORDER.indexOf(other));

/** The first `count` readings of the order. */
const first = (count: number) => ORDER.slice(0, count);

function order() {
  const order = makeOrder(6);
  const base = makeDocState();
  return {
    ...base,
    pageCount: 6,
    pageSizes: Array.from({ length: 6 }, () => ({ width: 595, height: 842 })),
    order,
    initial: { ...base.initial, order },
  };
}

/** The bar with everything it can say at once, beside the warning or beside the kept reading. */
const bar = (props: Partial<ComponentProps<typeof StatusBar>> = {}) => (
  <StatusBar
    doc={order()}
    activePosition={0}
    totalPages={6}
    dirty={false}
    twoPages
    coverPage
    zoom={60}
    hint="Drag on the page to mark"
    exportRunning
    exportProgress={{ current: 3, total: 6, label: 'PDF' }}
    onCancelExport={() => undefined}
    {...props}
  />
);

/** What gave way after the page was given a room. */
async function inARoom(width: number): Promise<string[]> {
  await act(async () => {
    room = width;
    window.dispatchEvent(new Event('resize'));
  });
  return yielded();
}

describe('the readings of the status bar', () => {
  beforeEach(() => {
    room = 2000;
    layOutThePage();
  });

  afterEach(cleanup);

  it('AT-Y13 keeps every reading while the bar has room for it', async () => {
    render(bar({ kept: true, exportRunning: false }));
    expect(yielded()).toEqual([]);
    expect(await inARoom(1000)).toEqual([]);
  });

  it('AT-Y13 gives way in a fixed order, the hint first and the kept reading last', async () => {
    render(bar({ kept: true, exportRunning: false }));
    // The strip takes the room that is left and ends with ellipsis. Readings
    // before it give way one by one as the room shrinks — never one before the
    // one before it.
    expect(await inARoom(2000)).toEqual([]);
    expect(await inARoom(400)).toEqual(first(1));
    expect(await inARoom(300)).toEqual(first(2));
    // The page range stays to the end: nothing of the strip is cut.
    expect(document.querySelector('[data-testid="active-page"]')?.hasAttribute('hidden')).toBe(false);
  });

  it('AT-Y13 never hides the warning that nothing is kept, and brings every reading back with the room', async () => {
    const { rerender } = render(bar({ warning: { text: 'Not kept — export to save', reason: 'The keeping is off' }, exportRunning: false }));
    // The warning never gives way; other readings give way before it.
    expect(await inARoom(2000)).toEqual([]);
    expect(await inARoom(400)).toEqual(first(2));
    expect(document.querySelector('.status__warning')?.hasAttribute('hidden')).toBe(false);

    // The readings come back when the window grows, and give way again when the
    // bar has more to say — an export of 240 px among it.
    expect(await inARoom(2000)).toEqual([]);
    rerender(bar({ kept: true }));
    expect(await inARoom(1000)).toEqual([]);
  });
});
