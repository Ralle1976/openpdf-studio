/**
 * Extracting and splitting pages (§4.17, v0.4).
 *
 * A range expression names pages of a document. Two things can be done with
 * the pages it names: they can be pulled out into one file, or every range
 * can become a file of its own. The pages that an expression does not name
 * stay out of the result.
 */
import { parseIntervals, parseRange } from './range';
import type { RangeInterval } from './range';
import type { RangeErrorCode } from './types';

/** The outcome of a plan: the pages or the files it produces. */
export interface ExtractPlan {
  /** The 1-based page numbers the plan takes, ascending and unique. */
  pages: number[];
  /** `null` when the expression is valid. */
  error: RangeErrorCode | null;
}

/** The outcome of a split: the files it produces. */
export interface SplitPlan {
  /** One interval per file, in the order the expression listed them. */
  parts: RangeInterval[];
  /** `null` when the expression is valid. */
  error: RangeErrorCode | null;
}

/**
 * The pages an extraction writes into one file.
 *
 * The pages are ascending and unique, so `3, 1` extracts the first and the
 * third page in that order.
 */
export function extractPlan(expression: string, pageCount: number): ExtractPlan {
  const parsed = parseRange(expression, pageCount);
  return { pages: parsed.pages, error: parsed.error };
}

/**
 * The files a split writes: one per range of the expression.
 *
 * `1-3, 5, 8-10` on a ten page document plans three files: the pages 1 to 3,
 * the page 5 and the pages 8 to 10. The pages the expression does not name are
 * not part of any file.
 */
export function splitByRanges(expression: string, pageCount: number): SplitPlan {
  const parsed = parseIntervals(expression, pageCount);
  if (parsed.error) return { parts: [], error: parsed.error };
  return { parts: parsed.intervals, error: null };
}

/**
 * The number of pages a set of intervals holds.
 */
export function intervalPageCount(intervals: readonly RangeInterval[]): number {
  return intervals.reduce((total, interval) => total + (interval.to - interval.from + 1), 0);
}

/**
 * The pages of an expression that are still in the document.
 *
 * A page the user deleted is left out of every file, so the pages that are
 * written are the named ones minus the deleted ones. The numbers of the
 * deleted pages are the ones the expression counts.
 */
export function livePages(pages: readonly number[], deleted: readonly number[]): number[] {
  const gone = new Set(deleted);
  return pages.filter((page) => !gone.has(page));
}

/**
 * The number of pages of an interval that are still in the document.
 *
 * An interval whose pages are all deleted holds nothing to write, so it
 * produces no file at all.
 */
export function intervalLiveCount(interval: RangeInterval, deleted: readonly number[]): number {
  const gone = new Set(deleted);
  let count = 0;
  for (let page = interval.from; page <= interval.to; page += 1) {
    if (!gone.has(page)) count += 1;
  }
  return count;
}

/**
 * A short name of an interval, as the preview shows it: `page 5` or
 * `pages 8-10`.
 */
export function formatPageRange(pages: readonly number[]): string {
  const unique = [...new Set(pages.filter((page) => Number.isInteger(page) && page >= 1))].sort(
    (a, b) => a - b,
  );
  if (unique.length === 0) return '';

  const parts: string[] = [];
  let start = unique[0]!;
  let end = unique[0]!;

  for (let index = 1; index < unique.length; index++) {
    const current = unique[index]!;
    if (current === end + 1) {
      end = current;
    } else {
      parts.push(start === end ? String(start) : `${start}-${end}`);
      start = current;
      end = current;
    }
  }
  parts.push(start === end ? String(start) : `${start}-${end}`);
  return parts.join(', ');
}

export function intervalLabel(interval: RangeInterval): string {
  return interval.from === interval.to
    ? `page ${interval.from}`
    : `pages ${interval.from}-${interval.to}`;
}
