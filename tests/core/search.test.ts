import { describe, expect, it } from 'vitest';

import { searchDocument, searchPage } from '../../src/core/search';
import type { TextSpan } from '../../src/core/types';

function span(str: string, x: number, y: number, width: number): TextSpan {
  return { str, x, y, width, height: 12 };
}

describe('the search', () => {
  it('AT-F01 finds a word and reports where it is', () => {
    const matches = searchPage([span('Invoice', 72, 760, 40)], 'invoice');
    expect(matches).toHaveLength(1);
    expect(matches[0]?.text).toBe('Invoice');
    expect(matches[0]?.rect).toEqual({ x: 72, y: 760, width: 40, height: 12 });
  });

  it('AT-F02 finds a word that is split over two runs', () => {
    const matches = searchPage([span('Invoi', 72, 760, 30), span('ce 4711', 102, 760, 40)], 'invoice');
    expect(matches).toHaveLength(1);
    expect(matches[0]?.text).toBe('Invoice');
    // The box stops where the word stops: the whole first run and two of the
    // seven characters of the second.
    expect(matches[0]?.rect.x).toBe(72);
    expect(matches[0]?.rect.y).toBe(760);
    expect(matches[0]?.rect.height).toBe(12);
    expect(matches[0]?.rect.width).toBeCloseTo(30 + (40 * 2) / 7, 5);
  });

  it('AT-U115 marks the word that was found, not the run that carries it', () => {
    // The run of the text layer is a whole line: its box marked 421 px for the
    // word *the*.
    const matches = searchPage([span('the quick brown fox', 72, 760, 200)], 'the');
    expect(matches).toHaveLength(1);
    expect(matches[0]?.rect.x).toBe(72);
    // Nineteen characters, three of them the word.
    expect(matches[0]?.rect.width).toBeCloseTo((200 * 3) / 19, 5);
    expect(matches[0]?.rect.width).toBeLessThan(40);
  });

  it('AT-U115 marks the second occurrence where it stands', () => {
    const matches = searchPage([span('one two one', 72, 760, 110)], 'one');
    expect(matches).toHaveLength(2);
    // Eleven characters of 110 px; the second word begins at the eighth.
    expect(matches[0]?.rect.x).toBeCloseTo(72, 5);
    expect(matches[1]?.rect.x).toBeCloseTo(72 + (110 * 8) / 11, 5);
  });

  it('AT-F03 finds every occurrence of a word', () => {
    const matches = searchPage([span('one two one', 72, 760, 60)], 'one');
    expect(matches).toHaveLength(2);
  });

  it('AT-F04 ignores the case of the needle', () => {
    expect(searchPage([span('TOTAL Amount', 72, 760, 60)], 'total')).toHaveLength(1);
  });

  it('AT-F05 finds nothing for an empty needle', () => {
    expect(searchPage([span('Invoice', 72, 760, 40)], '   ')).toHaveLength(0);
  });

  it('AT-F06 searches every page of a document', () => {
    const matches = searchDocument(
      [[span('first page', 72, 760, 40)], [span('second page', 72, 760, 40)], [span('page three', 72, 760, 40)]],
      'page',
    );

    expect(matches).toHaveLength(3);
    expect(matches.map((match) => match.pageIndex)).toEqual([0, 1, 2]);
  });
});
