import { describe, expect, it } from 'vitest';
import {
  invertSelection,
  movePages,
  movePageTo,
  selectAll,
  selectOne,
  selectRange,
  toggleSelection,
} from '../../src/core/selection';
import type { PageEntry } from '../../src/core/types';

/** Blank pages of a document, in the order they stand in. */
function pages(count: number): PageEntry[] {
  return Array.from({ length: count }, (_value, index) => ({
    id: `page-${index}`,
    sourceIndex: index,
    rotation: 0,
    deleted: false,
    markups: [],
    burns: [],
  }));
}

/** The pages of an order, as the numbers the reader knows them by. */
function indexes(order: readonly PageEntry[]): number[] {
  return order.map((entry) => entry.sourceIndex);
}

describe('page selection', () => {
  it('AT-S01 selects a single page', () => {
    expect(selectOne([], 0)).toEqual([0]);
  });

  it('AT-S02 adds a page to the selection', () => {
    expect(toggleSelection([0], 2)).toEqual([0, 2]);
  });

  it('AT-S03 removes a page from the selection', () => {
    expect(toggleSelection([0], 0)).toEqual([]);
  });

  it('AT-S04 selects the range between anchor and target', () => {
    expect(selectRange([], 0, 2)).toEqual([0, 1, 2]);
  });

  it('AT-S05 selects the range independently of the direction', () => {
    expect(selectRange([], 2, 0)).toEqual([0, 1, 2]);
  });

  it('AT-S06 selects every page of the document', () => {
    expect(selectAll(5)).toEqual([0, 1, 2, 3, 4]);
  });

  it('AT-S07 inverts a selection', () => {
    expect(invertSelection([0, 2], 4)).toEqual([1, 3]);
  });

  it('AT-S08 inverts a selection that holds every page', () => {
    expect(invertSelection([0, 1, 2, 3], 4)).toEqual([]);
  });

  it('AT-S09 leaves the order untouched when the block cannot move up', () => {
    expect(movePages([0, 1, 2], [0], 'up')).toEqual([0, 1, 2]);
  });

  it('AT-S10 moves a page up by one slot', () => {
    expect(movePages([0, 1, 2], [1], 'up')).toEqual([1, 0, 2]);
  });

  it('AT-S11 puts a dragged page where the drop line stands', () => {
    // The rail drops a page on the line before or after the page it was let go
    // over, so the target is a place in the order the user sees.
    expect(indexes(movePageTo(pages(4), 0, 2))).toEqual([1, 0, 2, 3]);
    expect(indexes(movePageTo(pages(4), 0, 3))).toEqual([1, 2, 0, 3]);
    expect(indexes(movePageTo(pages(4), 1, 2))).toEqual([0, 1, 2, 3]);
    expect(indexes(movePageTo(pages(4), 3, 1))).toEqual([0, 3, 1, 2]);
  });

  it('replaces the selection when a single page is selected', () => {
    expect(selectOne([1, 2], 4)).toEqual([4]);
  });

  it('replaces the selection when a range is selected', () => {
    expect(selectRange([0, 1, 2], 3, 4)).toEqual([3, 4]);
  });

  it('keeps the selection sorted when a page is toggled', () => {
    expect(toggleSelection([2, 4], 1)).toEqual([1, 2, 4]);
  });

  it('selects nothing in an empty document', () => {
    expect(selectAll(0)).toEqual([]);
    expect(invertSelection([], 0)).toEqual([]);
  });

  it('moves a page down by one slot', () => {
    expect(movePages([0, 1, 2], [1], 'down')).toEqual([0, 2, 1]);
  });

  it('leaves the order untouched when the block cannot move down', () => {
    expect(movePages([0, 1, 2], [2], 'down')).toEqual([0, 1, 2]);
  });

  it('moves a block of pages as one unit', () => {
    expect(movePages([0, 1, 2, 3, 4], [1, 2], 'up')).toEqual([1, 2, 0, 3, 4]);
    expect(movePages([0, 1, 2, 3, 4], [1, 2], 'down')).toEqual([0, 3, 1, 2, 4]);
  });

  it('keeps the order untouched when nothing is selected', () => {
    expect(movePages([0, 1, 2], [], 'up')).toEqual([0, 1, 2]);
    expect(movePages([0, 1, 2], [], 'down')).toEqual([0, 1, 2]);
  });

  it('keeps the page order of a reordered document', () => {
    expect(movePages([2, 0, 1], [1], 'up')).toEqual([0, 2, 1]);
    expect(movePages([2, 0, 1], [0], 'down')).toEqual([0, 2, 1]);
  });

  it('AT-S12 moves a selection that is not contiguous without compacting it', () => {
    // Two blocks that sit apart move where each of them can: the pages of one
    // selection do not pull each other into a block, and the gaps stay open.
    expect(movePages([0, 1, 2, 3, 4], [0, 3], 'up')).toEqual([0, 1, 3, 2, 4]);
    expect(movePages([0, 1, 2, 3, 4], [1, 3], 'up')).toEqual([1, 0, 3, 2, 4]);
  });

  it('AT-S13 leaves the page at the edge of the document where it stands', () => {
    // The page that stands against the edge cannot move, the rest of the same
    // selection still does: one blocked page does not block the others.
    expect(movePages([0, 1, 2, 3, 4], [0, 3], 'down')).toEqual([1, 0, 2, 4, 3]);
    expect(movePages([0, 1, 2], [0, 2], 'down')).toEqual([1, 0, 2]);
    expect(movePages([0, 1, 2], [0, 2], 'up')).toEqual([0, 2, 1]);
  });

  it('does not mutate the order it was given', () => {
    const order = [0, 1, 2];
    movePages(order, [1], 'up');
    expect(order).toEqual([0, 1, 2]);
  });
});
