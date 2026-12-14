import { describe, expect, it } from 'vitest';

import {
  extractPlan,
  intervalLabel,
  intervalLiveCount,
  intervalPageCount,
  livePages,
  splitByRanges,
} from '../../src/core/extract';

describe('the extraction of pages', () => {
  it('AT-K01 takes the pages of an expression', () => {
    expect(extractPlan('1-3, 5, 8-10', 10)).toEqual({ pages: [1, 2, 3, 5, 8, 9, 10], error: null });
  });

  it('AT-K02 leaves the pages that are not named out', () => {
    expect(extractPlan('2', 5).pages).toEqual([2]);
  });

  it('AT-K03 sorts the pages and drops a duplicate', () => {
    expect(extractPlan('3, 1, 3', 5).pages).toEqual([1, 3]);
  });

  it('AT-K04 reports an expression that names no page', () => {
    expect(extractPlan('99', 5)).toEqual({ pages: [], error: null });
  });

  it('AT-K05 reports an invalid expression', () => {
    expect(extractPlan('abc', 5).error).toBe('range-not-a-number');
    expect(extractPlan('7-3', 5).error).toBe('range-reversed');
  });
});

describe('the split into ranges', () => {
  it('AT-K06 plans one file per range', () => {
    expect(splitByRanges('1-3, 5, 8-10', 10)).toEqual({
      parts: [
        { from: 1, to: 3 },
        { from: 5, to: 5 },
        { from: 8, to: 10 },
      ],
      error: null,
    });
  });

  it('AT-K07 keeps the written order of the ranges', () => {
    expect(splitByRanges('5, 1-2', 10).parts).toEqual([
      { from: 5, to: 5 },
      { from: 1, to: 2 },
    ]);
  });

  it('AT-K08 leaves the pages between the ranges out of every file', () => {
    const { parts } = splitByRanges('1-2, 6-7', 10);
    const covered = parts.flatMap((part) =>
      Array.from({ length: part.to - part.from + 1 }, (_unused, offset) => part.from + offset),
    );
    expect(covered).toEqual([1, 2, 6, 7]);
  });

  it('AT-K09 plans nothing for an expression that names no page', () => {
    expect(splitByRanges('99', 10)).toEqual({ parts: [], error: null });
  });

  it('AT-K10 reports an invalid expression', () => {
    expect(splitByRanges('abc', 10).error).toBe('range-not-a-number');
  });

  it('AT-K11 counts the pages of the ranges', () => {
    expect(intervalPageCount([{ from: 1, to: 3 }, { from: 5, to: 5 }])).toBe(4);
  });

  it('AT-K12 names a single page and a stretch of pages', () => {
    expect(intervalLabel({ from: 5, to: 5 })).toBe('page 5');
    expect(intervalLabel({ from: 8, to: 10 })).toBe('pages 8-10');
  });
});

describe('the pages that are still in the document', () => {
  it('AT-K13 leaves the deleted pages out of the named ones', () => {
    expect(livePages([1, 2, 3, 5], [2])).toEqual([1, 3, 5]);
  });

  it('AT-K14 keeps every named page when none was deleted', () => {
    expect(livePages([1, 2, 3], [])).toEqual([1, 2, 3]);
  });

  it('AT-K15 counts the pages of a range that are still there', () => {
    expect(intervalLiveCount({ from: 1, to: 3 }, [2])).toBe(2);
    expect(intervalLiveCount({ from: 1, to: 3 }, [])).toBe(3);
  });

  it('AT-K16 counts nothing when every page of a range was deleted', () => {
    expect(intervalLiveCount({ from: 1, to: 3 }, [1, 2, 3])).toBe(0);
  });
});
