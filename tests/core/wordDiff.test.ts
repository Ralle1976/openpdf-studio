/**
 * The alignment of the words (§11.4).
 *
 * The compare anchors equal lines and aligns the words between the anchors
 * by their longest common subsequence; a passage is added, removed or
 * changed, and the similarity of a pair of pages is twice the matched words
 * over the words of both pages. A page of thousands of unknown words stays
 * inside its cell budget by pairing the lines of the block in their order,
 * and no word is dropped on the way.
 */
import { describe, expect, it } from 'vitest';

import type { ComparePageSource } from '../../src/core/pdfDiff';
import { comparePdfWords, wordKey, wordsOfPage } from '../../src/core/wordDiff';
import type { TextSpan } from '../../src/core/types';

/** One line of text as the engine reports it: one span on its baseline. */
function line(str: string, y: number, x = 40, width = 500, height = 10): TextSpan {
  return { str, x, y, width, height };
}

function source(pageIndex: number, spans: readonly TextSpan[]): ComparePageSource {
  return { pageIndex, spans };
}

describe('the key of a word', () => {
  it('keeps the case and takes the air and the punctuation off both ends', () => {
    expect(wordKey('Word')).toBe('Word');
    expect(wordKey('Word.')).toBe('Word');
    expect(wordKey('(Word);')).toBe('Word');
    expect(wordKey('„Word“')).toBe('Word');
    expect(wordKey('  a  b  ')).toBe('a b');
  });

  it('expands ligatures, turns a no-break space into a space and drops a soft hyphen', () => {
    expect(wordKey('ﬁle')).toBe('file');
    expect(wordKey('a\u00A0b')).toBe('a b');
    expect(wordKey('Zah\u00ADlung')).toBe('Zahlung');
  });

  it('compares a word of punctuation alone as what it is written as', () => {
    expect(wordKey('...')).toBe('...');
    expect(wordKey('«')).toBe('«');
  });

  it('cuts the words out of a span with the x-range of their characters', () => {
    const words = wordsOfPage([line('one two', 700, 100, 60, 10)]);
    expect(words.map((word) => word.text)).toEqual(['one', 'two']);
    // Three of seven signs: the first word takes a bit less than half of the span.
    expect(words[0]!.rect.x).toBeCloseTo(100, 5);
    expect(words[0]!.rect.width).toBeCloseTo(60 * (3 / 7), 5);
    expect(words[1]!.rect.x).toBeCloseTo(100 + 60 * (4 / 7), 5);
    // The y-box of the line: a quarter above the baseline, a fifth below.
    expect(words[0]!.rect.y).toBeCloseTo(700 - 10 * 0.25, 5);
    expect(words[0]!.rect.height).toBeCloseTo(10 * 1.2, 5);
  });
});

describe('the alignment of the words', () => {
  it('AT-Z01 aligns an insertion, a deletion and a change between equal lines, and names the pages only one side has', () => {
    const left = [
      source(0, [
        line('first anchor line', 700),
        line('the middle stays put', 660),
        line('last anchor line', 620),
        line('obsolete words remain', 580),
      ]),
      source(1, [line('only on the left', 700)]),
    ];
    const right = [
      source(0, [
        line('first anchor line', 700),
        line('an inserted line stands here', 680),
        line('the middle moved on', 660),
        line('last anchor line', 620),
      ]),
    ];

    const report = comparePdfWords(left, right);

    // Page 0: the anchors hold, the inserted line is added, the trailing
    // words are removed and the middle differs as one changed passage.
    const page0 = report.pages[0]!;
    expect(page0.passages.map((passage) => passage.kind).sort()).toEqual(['added', 'changed', 'removed']);
    const added = page0.passages.find((passage) => passage.kind === 'added')!;
    expect(added.rightText).toBe('an inserted line stands here');
    expect(added.leftRects).toHaveLength(0);
    expect(added.rightRects).toHaveLength(5);
    const removed = page0.passages.find((passage) => passage.kind === 'removed')!;
    expect(removed.leftText).toBe('obsolete words remain');
    expect(removed.rightText).toBe('');
    expect(removed.leftRects).toHaveLength(3);
    const changed = page0.passages.find((passage) => passage.kind === 'changed')!;
    expect(changed.leftText).toBe('stays put');
    expect(changed.rightText).toBe('moved on');

    // An equal line is never called a passage, on one line or across them.
    const passageText = page0.passages
      .map((passage) => `${passage.leftText} ${passage.rightText}`)
      .join(' ');
    expect(passageText).not.toContain('first anchor line');
    expect(passageText).not.toContain('last anchor line');

    // The similarity is twice the matches over the words of both pages, and
    // never stands above 1.
    expect(page0.leftWords).toBe(13);
    expect(page0.rightWords).toBe(15);
    expect(page0.matched).toBe(8);
    expect(page0.similarity).toBeCloseTo((2 * 8) / (13 + 15), 3);
    expect(page0.similarity).toBeLessThanOrEqual(1);

    // Page 1 stands only on the left: it is a passage of its own.
    const page1 = report.pages[1]!;
    expect(page1.leftWords).toBe(4);
    expect(page1.rightWords).toBe(0);
    expect(page1.matched).toBe(0);
    expect(page1.similarity).toBe(0);
    expect(page1.passages.map((passage) => passage.kind)).toEqual(['removed']);
    expect(page1.passages[0]!.leftText).toBe('only on the left');

    expect(report).toMatchObject({ added: 1, removed: 2, changed: 1 });
    expect(report.similarity).toBeCloseTo((2 * 8) / (13 + 4 + 15), 3);
  });

  it('AT-Z01 compares two pages without words as equal', () => {
    const report = comparePdfWords([source(0, [])], [source(0, [])]);
    expect(report.pages[0]!.similarity).toBe(1);
    expect(report.pages[0]!.passages).toEqual([]);
  });

  it('AT-Z02 pairs the lines of a block in their order where the table would grow past its bound', () => {
    // Three thousand words a side, thirty to a line, that share nothing: the
    // table of the alignment would hold nine million cells, more than the
    // bound allows, so the hundred lines of each side are paired in order.
    const wordsOf = (prefix: string, count: number): TextSpan[] =>
      Array.from({ length: Math.ceil(count / 30) }, (_row, row) =>
        line(
          Array.from({ length: Math.min(30, count - row * 30) }, (_v, k) => `${prefix}${row * 30 + k}`).join(' '),
          700 - row * 14,
        ),
      );

    const report = comparePdfWords([source(0, wordsOf('w', 3000))], [source(0, wordsOf('v', 3000))]);

    const page = report.pages[0]!;
    expect(page.leftWords).toBe(3000);
    expect(page.rightWords).toBe(3000);
    expect(page.matched).toBe(0);
    expect(page.similarity).toBe(0);

    // Every word is named by a passage: none is dropped for the budget.
    const leftNamed = page.passages.map((passage) => passage.leftText).join(' ').split(' ');
    const rightNamed = page.passages.map((passage) => passage.rightText).join(' ').split(' ');
    expect(leftNamed).toHaveLength(3000);
    expect(rightNamed).toHaveLength(3000);
    expect(leftNamed.slice(0, 3)).toEqual(['w0', 'w1', 'w2']);
    expect(leftNamed.at(-1)).toBe('w2999');
    expect(rightNamed.at(-1)).toBe('v2999');
    expect(page.passages).toHaveLength(100);
    expect(page.passages.every((passage) => passage.kind === 'changed')).toBe(true);
    expect(report.changed).toBe(100);
  });
});
