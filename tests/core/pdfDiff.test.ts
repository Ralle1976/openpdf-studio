import { describe, expect, it } from 'vitest';

import {
  comparePdfText,
  DIFF_LCS_CELL_BUDGET,
  lcsMatches,
  MAX_DIFF_LINES_PER_PAGE,
  PdfDiffBudgetError,
} from '../../src/core/pdfDiff';
import type { ComparePageSource } from '../../src/core/pdfDiff';
import { comparePdfWords } from '../../src/core/wordDiff';
import type { TextSpan } from '../../src/core/types';

function makeLines(count: number, prefix: string): TextSpan[] {
  return Array.from({ length: count }, (_, idx) => ({
    str: `${prefix}-${idx}`,
    x: 40,
    y: 100_000 - idx * 14,
    width: 200,
    height: 10,
  }));
}

function page(pageIndex: number, spans: readonly TextSpan[]): ComparePageSource {
  return { pageIndex, spans };
}

describe('Issue #61: pdfDiff LCS budget and line-count guard', () => {
  it('computes exact added, removed, and changed lines for normal pages', () => {
    const left = [
      page(0, [
        { str: 'Header', x: 40, y: 700, width: 100, height: 10 },
        { str: 'Old total: 100 EUR', x: 40, y: 680, width: 140, height: 10 },
        { str: 'Removed line', x: 40, y: 660, width: 100, height: 10 },
        { str: 'Footer', x: 40, y: 640, width: 100, height: 10 },
      ]),
    ];
    const right = [
      page(0, [
        { str: 'Header', x: 40, y: 700, width: 100, height: 10 },
        { str: 'New total: 120 EUR', x: 40, y: 680, width: 140, height: 10 },
        { str: 'Footer', x: 40, y: 640, width: 100, height: 10 },
        { str: 'Added note', x: 40, y: 620, width: 100, height: 10 },
      ]),
    ];

    const report = comparePdfText(left, right);
    expect(report.summary.changed).toBe(1);
    expect(report.summary.removed).toBe(1);
    expect(report.summary.added).toBe(1);
    expect(report.summary.approximate).toBeUndefined();
  });

  it('refuses a page exceeding MAX_DIFF_LINES_PER_PAGE by name in both text and word compare', () => {
    const oversized = makeLines(MAX_DIFF_LINES_PER_PAGE + 1, 'L');
    const other = makeLines(10, 'R');

    expect(() => comparePdfText([page(0, oversized)], [page(0, other)])).toThrow(PdfDiffBudgetError);
    expect(() => comparePdfText([page(0, oversized)], [page(0, other)])).toThrow(/exceeds the comparison line budget/);
    expect(() => comparePdfWords([page(0, oversized)], [page(0, other)])).toThrow(PdfDiffBudgetError);
  });

  it('compares two 5,000-line pages within the workbench time budget using linear fallback', () => {
    const leftSpans = makeLines(5_000, 'left');
    const rightSpans = makeLines(5_000, 'right');
    // Inject shared anchor lines so linear alignment must still find matches.
    leftSpans[1_000]!.str = 'SHARED-ANCHOR-1';
    rightSpans[1_000]!.str = 'SHARED-ANCHOR-1';
    leftSpans[3_500]!.str = 'SHARED-ANCHOR-2';
    rightSpans[3_500]!.str = 'SHARED-ANCHOR-2';

    const start = performance.now();
    const report = comparePdfText([page(0, leftSpans)], [page(0, rightSpans)]);
    const elapsedMs = performance.now() - start;

    expect(elapsedMs).toBeLessThan(500);
    expect(report.summary.approximate).toBe(true);
    expect(report.summary.changed).toBe(4_998);

    const wordStart = performance.now();
    const wordReport = comparePdfWords([page(0, leftSpans)], [page(0, rightSpans)]);
    const wordElapsedMs = performance.now() - wordStart;

    expect(wordElapsedMs).toBeLessThan(1_000);
    expect(wordReport.pages[0]?.matched).toBe(2);
  });

  it('lcsMatches stays linear when cell budget is exceeded', () => {
    const left = Array.from({ length: 1_000 }, (_, i) => ({
      text: i % 100 === 0 ? `anchor-${i}` : `a-${i}`,
      rect: { x: 0, y: 0, width: 10, height: 10 },
    }));
    const right = Array.from({ length: 1_000 }, (_, i) => ({
      text: i % 100 === 0 ? `anchor-${i}` : `b-${i}`,
      rect: { x: 0, y: 0, width: 10, height: 10 },
    }));
    expect(left.length * right.length).toBeGreaterThan(DIFF_LCS_CELL_BUDGET);
    const matches = lcsMatches(left, right);
    expect(matches).toHaveLength(10);
    expect(matches[0]).toEqual({ i: 0, j: 0 });
    expect(matches[9]).toEqual({ i: 900, j: 900 });
  });
});
