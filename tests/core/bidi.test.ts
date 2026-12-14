/**
 * The order of the ink of a line.
 *
 * A line of the Arabic alphabet reads from the right, and a line that mixes it
 * with the Latin alphabet or with numbers is read in both directions at once.
 * The export draws sign by sign and has to know which sign stands where before
 * it draws: the rule lives in the core, so that the drawing and the width of a
 * line cannot disagree about it.
 *
 * A line in these tests is written the way it is typed. The pieces of a line
 * are named from the left, and the signs inside a piece stay in the order they
 * were typed — a bracket that opens a piece on the page therefore stands at
 * its end here when the piece reads from the right.
 */
import { describe, expect, it } from 'vitest';

import { baseDirection, orderLine } from '../../src/core/bidi';

/** The pieces of a line as a reader sees them, from the left. */
function seen(line: string): string[] {
  return orderLine(line).pieces.map((piece) => `${piece.display}:${piece.signs}`);
}

describe('the direction a line is read in', () => {
  it('reads a line of the Arabic alphabet from the right', () => {
    expect(baseDirection('مرحبا')).toBe('rtl');
  });

  it('reads a line of the Latin alphabet from the left', () => {
    expect(baseDirection('Hello')).toBe('ltr');
    expect(baseDirection('')).toBe('ltr');
  });

  it('takes the direction from the first letter', () => {
    expect(baseDirection('123 مرحبا')).toBe('rtl');
    expect(baseDirection('123 hello')).toBe('ltr');
    expect(baseDirection('(123)')).toBe('ltr');
  });
});

describe('the order of the signs of a line', () => {
  it('leaves a line of one direction as it was typed', () => {
    expect(orderLine('Hello')).toEqual({ base: 'ltr', pieces: [{ display: 'ltr', signs: 'Hello' }] });
    expect(orderLine('مرحبا')).toEqual({ base: 'rtl', pieces: [{ display: 'rtl', signs: 'مرحبا' }] });
  });

  it('keeps a sign that steers the joining inside the word it belongs to', () => {
    expect(orderLine('كلمة\u200cكبيرة')).toEqual({
      base: 'rtl',
      pieces: [{ display: 'rtl', signs: 'كلمة\u200cكبيرة' }],
    });
  });

  it('sets an Arabic word inside a Latin line where a reader looks for it', () => {
    expect(orderLine('abc نسخة def')).toEqual({
      base: 'ltr',
      pieces: [
        { display: 'ltr', signs: 'abc ' },
        { display: 'rtl', signs: 'نسخة' },
        { display: 'ltr', signs: ' def' },
      ],
    });
  });

  it('draws a line of both directions as a reader sees it', () => {
    expect(seen('Page 1 من 3')).toEqual(['ltr:Page 1 ', 'ltr:3', 'rtl:من ']);
    expect(seen('نسخة 2026 من 3')).toEqual(['ltr:3', 'rtl: من ', 'ltr:2026', 'rtl:نسخة ']);
    expect(seen('صفحة 12 من 30')).toEqual(['ltr:30', 'rtl: من ', 'ltr:12', 'rtl:صفحة ']);
  });

  it('keeps a number in the order of its digits', () => {
    expect(seen('عدد ١٢٣')).toEqual(['ltr:١٢٣', 'rtl:عدد ']);
    expect(seen('Page ١٢')).toEqual(['ltr:Page ', 'ltr:١٢']);
    expect(seen('من 50%')).toEqual(['ltr:50%', 'rtl:من ']);
    expect(seen('نسخة 12-2026')).toEqual(['ltr:12-2026', 'rtl:نسخة ']);
  });

  it('mirrors a bracket so that it still opens towards what it holds', () => {
    expect(orderLine('مرحبا (a)')).toEqual({
      base: 'rtl',
      pieces: [
        { display: 'rtl', signs: '(' },
        { display: 'ltr', signs: 'a' },
        { display: 'rtl', signs: 'مرحبا )' },
      ],
    });
    expect(seen('نسخة (2026)')).toEqual(['rtl:(', 'ltr:2026', 'rtl:نسخة )']);
  });
});
