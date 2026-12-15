import { describe, expect, it } from 'vitest';

import { spreadLines, spreadPlace } from '../../src/core/spread';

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
});
