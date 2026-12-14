import { describe, expect, it } from 'vitest';

import { fieldTextLayout } from '../../src/core/fieldLines';

/**
 * The measure of the tests: every character half its size wide, the width the
 * canvas of the browser hands over when no face is there to measure with.
 */
const measure = (text: string, size: number): number => text.length * size * 0.5;

/** A box of a widget on the page, in the points of the page. */
const RECT = { x: 0, y: 0, width: 200, height: 60 };

describe('the lines a typed value takes in the box of its widget', () => {
  it('AT-X75 wraps a value of more lines than one at the width of the box', () => {
    // The box gives 193 pt of width at a size of 10, and a character is 5 pt
    // wide: seven words of four letters and their spaces fill a line.
    const field = { multiline: true, fontSize: 10 };
    const value = Array.from({ length: 20 }, () => 'abcd').join(' ');
    const layout = fieldTextLayout(value, field, RECT, measure);
    expect(layout.lines.map((line) => line.split(' ').length)).toEqual([7, 7, 6]);
    expect(layout.lines.join(' ')).toBe(value);
  });

  it('AT-X75 breaks a word wider than the box inside itself', () => {
    const field = { multiline: true, fontSize: 10 };
    const layout = fieldTextLayout('a'.repeat(100), field, RECT, measure);
    expect(layout.lines.map((line) => line.length)).toEqual([38, 38, 24]);
  });

  it('AT-X75 breaks a word inside a box no letter fits, and comes back', () => {
    // A box of one point leaves no letter room: every letter of the word
    // stands as a line of its own, and the layout comes back instead of
    // standing in the break forever.
    const layout = fieldTextLayout(
      'abc',
      { multiline: true, fontSize: 10 },
      { x: 0, y: 0, width: 1, height: 60 },
      measure,
    );
    expect(layout.lines).toEqual(['a', 'b', 'c']);
  });

  it('AT-X75 keeps a field of one line at one line', () => {
    const layout = fieldTextLayout('ab\ncd', { multiline: false, fontSize: 10 }, RECT, measure);
    expect(layout.lines).toEqual(['ab cd']);
  });

  it('AT-X75 folds a run of spaces into the break', () => {
    const layout = fieldTextLayout('a   b', { multiline: true, fontSize: 10 }, RECT, measure);
    expect(layout.lines).toEqual(['a b']);
  });

  it('AT-X76 sinks an unasked size until the block fits the box', () => {
    // The size starts at what the height asks of nobody: 55 at a box of 100.
    // The span of a block counts the ascent of its first line, the descent of
    // its last and the steps between them, so the block of a sixty-letter
    // word fits first at 19.5 — four lines of 19, 19, 19 and 3 letters.
    const layout = fieldTextLayout(
      'a'.repeat(60),
      { multiline: true, fontSize: null },
      { x: 0, y: 0, width: 200, height: 100 },
      measure,
    );
    expect(layout.size).toBe(19.5);
    expect(layout.lines.map((line) => line.length)).toEqual([19, 19, 19, 3]);
  });

  it('AT-X76 keeps the size a field names and lets the box cut what does not fit', () => {
    const layout = fieldTextLayout(
      'a'.repeat(100),
      { multiline: true, fontSize: 10 },
      { x: 0, y: 0, width: 200, height: 20 },
      measure,
    );
    expect(layout.size).toBe(10);
    expect(layout.lines.length).toBe(3);
  });

  it('the geometry of the box stays the geometry of the drawing', () => {
    const layout = fieldTextLayout('Globex', { multiline: false, fontSize: 10 }, { x: 0, y: 0, width: 200, height: 20 }, measure);
    expect(layout.size).toBe(10);
    expect(layout.lineHeight).toBe(12);
    expect(layout.inset).toBe(3.5);
    expect(layout.first).toBe(8.5);
  });
});
