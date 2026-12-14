import { describe, expect, it } from 'vitest';
import { missingStretches, parseIntervals, parseRange } from '../../src/core/range';

describe('parseRange', () => {
  it('AT-R01 parses a comma separated list', () => {
    expect(parseRange('1,3,5', 10)).toEqual({ pages: [1, 3, 5], error: null });
  });

  it('AT-R02 parses an inclusive range', () => {
    expect(parseRange('3-7', 10)).toEqual({ pages: [3, 4, 5, 6, 7], error: null });
  });

  it('AT-R03 parses an open start', () => {
    expect(parseRange('-3', 10)).toEqual({ pages: [1, 2, 3], error: null });
  });

  it('AT-R04 parses an open end', () => {
    expect(parseRange('3-', 10)).toEqual({ pages: [3, 4, 5, 6, 7, 8, 9, 10], error: null });
  });

  it('AT-R05 parses "all" as every page of the document', () => {
    expect(parseRange('all', 4)).toEqual({ pages: [1, 2, 3, 4], error: null });
  });

  it('AT-R06 ignores whitespace around items and inside a range', () => {
    expect(parseRange(' 2 , 4 - 5 ', 10)).toEqual({ pages: [2, 4, 5], error: null });
  });

  it('AT-R07 accepts an empty expression', () => {
    expect(parseRange('', 10)).toEqual({ pages: [], error: null });
  });

  it('AT-R08 rejects a reversed range', () => {
    expect(parseRange('7-3', 10)).toEqual({ pages: [], error: 'range-reversed' });
  });

  it('AT-R09 clamps an open end to the last page', () => {
    expect(parseRange('2-', 4)).toEqual({ pages: [2, 3, 4], error: null });
  });

  it('AT-R10 drops a single number outside the document', () => {
    expect(parseRange('99', 4)).toEqual({ pages: [], error: null });
  });

  it('AT-R11 rejects a token that is not a number', () => {
    expect(parseRange('abc', 10)).toEqual({ pages: [], error: 'range-not-a-number' });
  });

  it('AT-R12 ignores empty items', () => {
    expect(parseRange('1,,2', 10)).toEqual({ pages: [1, 2], error: null });
  });

  it('AT-R13 drops a range that lies beyond the document', () => {
    expect(parseRange('3-', 2)).toEqual({ pages: [], error: null });
  });

  it('AT-R14 clamps the end of a range to the last page', () => {
    expect(parseRange('2-9', 4)).toEqual({ pages: [2, 3, 4], error: null });
  });

  it('raises the start of a range to the first page', () => {
    expect(parseRange('0-2', 4)).toEqual({ pages: [1, 2], error: null });
  });

  it('accepts "all" in any casing', () => {
    expect(parseRange('ALL', 3)).toEqual({ pages: [1, 2, 3], error: null });
  });

  it('sorts the pages and removes duplicates', () => {
    expect(parseRange('5,1,3,1', 10)).toEqual({ pages: [1, 3, 5], error: null });
  });

  it('resolves nothing for a document without pages', () => {
    expect(parseRange('all', 0)).toEqual({ pages: [], error: null });
    expect(parseRange('1-3', 0)).toEqual({ pages: [], error: null });
  });

  it('reports the first invalid item of an expression', () => {
    expect(parseRange('1,abc,3', 10)).toEqual({ pages: [], error: 'range-not-a-number' });
    expect(parseRange('7-3,abc', 10)).toEqual({ pages: [], error: 'range-reversed' });
  });
});

describe('parseIntervals', () => {
  it('AT-R15 names one interval per item of the expression', () => {
    expect(parseIntervals('1-3, 5, 8-10', 10)).toEqual({
      intervals: [
        { from: 1, to: 3 },
        { from: 5, to: 5 },
        { from: 8, to: 10 },
      ],
      error: null,
    });
  });

  it('AT-R16 keeps the written order of the intervals', () => {
    expect(parseIntervals('5, 1-2', 10).intervals).toEqual([
      { from: 5, to: 5 },
      { from: 1, to: 2 },
    ]);
  });

  it('AT-R17 reads "all" as one interval', () => {
    expect(parseIntervals('all', 4).intervals).toEqual([{ from: 1, to: 4 }]);
  });

  it('AT-R18 clamps an interval to the document', () => {
    expect(parseIntervals('2-99', 4).intervals).toEqual([{ from: 2, to: 4 }]);
  });

  it('AT-R19 drops an interval that lies beyond the document', () => {
    expect(parseIntervals('99', 4).intervals).toEqual([]);
    expect(parseIntervals('5-', 4).intervals).toEqual([]);
  });

  it('AT-R20 reports an invalid expression', () => {
    expect(parseIntervals('abc', 10)).toEqual({ intervals: [], error: 'range-not-a-number' });
    expect(parseIntervals('7-3', 10)).toEqual({ intervals: [], error: 'range-reversed' });
  });
});

describe('missingStretches', () => {
  it('AT-R21 names the pages the document does not have', () => {
    // The grammar drops them, but a person who names a page that is not there
    // has to be told.
    expect(missingStretches('1-3, 5, 8-10', 6)).toEqual([{ from: 8, to: 10 }]);
    expect(missingStretches('99', 4)).toEqual([{ from: 99, to: 99 }]);
    expect(missingStretches('2-9', 4)).toEqual([{ from: 5, to: 9 }]);
    expect(missingStretches('-8', 6)).toEqual([{ from: 7, to: 8 }]);
  });

  it('AT-R21 names no page that the document does have', () => {
    expect(missingStretches('1-3, 5', 10)).toEqual([]);
    expect(missingStretches('all', 4)).toEqual([]);
    expect(missingStretches('2-9', 10)).toEqual([]);
    // An invalid expression names nothing.
    expect(missingStretches('abc', 10)).toEqual([]);
  });

  it('AT-R22 takes a stretch of any length without failing', () => {
    // 125000 pages were named for a document of four. The three that exist are
    // taken; the rest is one stretch. The parser used to keep a number for
    // every page it lacked and hand them over in one call, and the engine
    // refused the call: RangeError, the dialog was gone.
    expect(parseRange('2-125000', 4)).toEqual({ pages: [2, 3, 4], error: null });
    expect(missingStretches('2-125000', 4)).toEqual([{ from: 5, to: 125000 }]);
    expect(missingStretches('-3000000000', 4)).toEqual([{ from: 5, to: 3000000000 }]);
  });

  it('AT-R23 refuses a number too large to count pages', () => {
    // Digits past what a number can hold exactly mean no number of a page, and
    // a range that runs to them has no end to walk to.
    expect(parseRange('2-99999999999999999999', 4)).toEqual({
      pages: [],
      error: 'range-not-a-number',
    });
    expect(missingStretches(`2-${'9'.repeat(400)}`, 4)).toEqual([]);
  });
});
