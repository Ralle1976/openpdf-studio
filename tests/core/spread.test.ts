import { describe, expect, it } from 'vitest';

import { spreadLines, spreadPlace, spreadStatus } from '../../src/core/spread';

/** The places of `count` pages in a row, as letters: a = alone, l = left, r = right. */
function places(count: number, cover: boolean): string {
  return Array.from({ length: count }, (_, page) => spreadPlace(page, count, cover)[0]).join('');
}

describe('the spreads of the book view', () => {
  it('AT-Y01 pairs the pages from the first, with the cover alone', () => {
    expect(places(6, false)).toBe('lrlrlr');
    // Six pages with a cover: the cover and five pages, two pairs and one left over.
    expect(places(6, true)).toBe('alrlra');
  });

  it('AT-Y01 leaves a page without a partner alone', () => {
    expect(places(5, false)).toBe('lrlra');
    // Five pages with a cover: the cover and two full pairs.
    expect(places(5, true)).toBe('alrlr');
    expect(places(1, false)).toBe('a');
    expect(places(1, true)).toBe('a');
    expect(places(0, true)).toBe('');
  });

  it('AT-Y01 counts only the pages that are shown', () => {
    // The third of six pages is marked deleted: the page after it moves up
    // into its pair, and the last page is no longer left over with a cover.
    const shown = [0, 1, 3, 4, 5];
    expect(shown.map((_, at) => spreadPlace(at, shown.length, false))).toEqual([
      'left',
      'right',
      'left',
      'right',
      'alone',
    ]);
    expect(shown.map((_, at) => spreadPlace(at, shown.length, true))).toEqual([
      'alone',
      'left',
      'right',
      'left',
      'right',
    ]);
  });

  it('AT-Y01 names the pages of every spread', () => {
    expect(spreadLines(6, false)).toEqual([[0, 1], [2, 3], [4, 5]]);
    // With the cover the first page and the last one stand alone.
    expect(spreadLines(6, true)).toEqual([[0], [1, 2], [3, 4], [5]]);
    expect(spreadLines(5, false)).toEqual([[0, 1], [2, 3], [4]]);
    expect(spreadLines(1, true)).toEqual([[0]]);
    expect(spreadLines(0, true)).toEqual([]);
  });

  it('AT-Y12 reports the spread range, index and total for a visible page', () => {
    expect(spreadStatus(0, 6, false)).toEqual({ pages: [1, 2], index: 1, total: 3 });
    expect(spreadStatus(1, 6, false)).toEqual({ pages: [1, 2], index: 1, total: 3 });
    expect(spreadStatus(3, 6, false)).toEqual({ pages: [3, 4], index: 2, total: 3 });
    expect(spreadStatus(0, 6, true)).toEqual({ pages: [1], index: 1, total: 4 });
    expect(spreadStatus(1, 6, true)).toEqual({ pages: [2, 3], index: 2, total: 4 });
    expect(spreadStatus(5, 6, true)).toEqual({ pages: [6], index: 4, total: 4 });
    expect(spreadStatus(-1, 6, false)).toBeNull();
    expect(spreadStatus(6, 6, false)).toBeNull();
    expect(spreadStatus(0, 0, false)).toBeNull();
  });
});
