import { describe, expect, it } from 'vitest';
import { splitPlan } from '../../src/core/split';

describe('splitPlan', () => {
  it('AT-P01 splits at every separator page', () => {
    expect(splitPlan('1,4', 6)).toEqual({
      parts: [
        { from: 1, to: 3 },
        { from: 4, to: 6 },
      ],
      error: null,
    });
  });

  it('AT-P02 treats a single separator as the second part start', () => {
    expect(splitPlan('4', 6)).toEqual({
      parts: [
        { from: 1, to: 3 },
        { from: 4, to: 6 },
      ],
      error: null,
    });
  });

  it('AT-P03 keeps a single part when the separator is the first page', () => {
    expect(splitPlan('1', 6)).toEqual({ parts: [{ from: 1, to: 6 }], error: null });
  });

  it('AT-P04 splits into one part per separator page', () => {
    expect(splitPlan('1,2,3', 6)).toEqual({
      parts: [
        { from: 1, to: 1 },
        { from: 2, to: 2 },
        { from: 3, to: 6 },
      ],
      error: null,
    });
  });

  it('AT-P05 keeps the pages before the first separator in the first part', () => {
    expect(splitPlan('2,5', 6)).toEqual({
      parts: [
        { from: 1, to: 1 },
        { from: 2, to: 4 },
        { from: 5, to: 6 },
      ],
      error: null,
    });
  });

  it('AT-P06 plans the whole document for an empty separator', () => {
    expect(splitPlan('', 6)).toEqual({ parts: [{ from: 1, to: 6 }], error: null });
  });

  it('AT-P07 ignores separator pages outside the document', () => {
    expect(splitPlan('1,99', 6)).toEqual({ parts: [{ from: 1, to: 6 }], error: null });
  });

  it('AT-P08 rejects a separator that is not strictly ascending', () => {
    expect(splitPlan('4,2', 6)).toEqual({ parts: [], error: 'range-reversed' });
  });

  it('reports an invalid separator without a plan', () => {
    expect(splitPlan('abc', 6)).toEqual({ parts: [], error: 'range-not-a-number' });
    expect(splitPlan('7-3', 6)).toEqual({ parts: [], error: 'range-reversed' });
  });

  it('plans nothing for a document without pages', () => {
    expect(splitPlan('1,2', 0)).toEqual({ parts: [], error: null });
  });

  it('covers every page exactly once', () => {
    const { parts } = splitPlan('2,4', 7);
    const covered = parts.flatMap((part) =>
      Array.from({ length: part.to - part.from + 1 }, (_unused, offset) => part.from + offset),
    );
    expect(covered).toEqual([1, 2, 3, 4, 5, 6, 7]);
  });
});
