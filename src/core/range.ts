/**
 * Page-range expressions (§4.5).
 *
 * An expression lists 1-based page numbers of one document: `3`, `3-7`, `-3`, `3-`
 * or `all`, separated by commas. Whitespace around items is ignored, empty items
 * are ignored, out-of-range numbers are dropped, and a number too large to
 * count pages is no number at all. A reversed range or an unknown token
 * invalidates the whole expression.
 */
import type { RangeErrorCode, RangeParseResult } from './types';

/** `12`, `12-`, `-12`; both ends may be empty, but not at the same time. */
const RANGE_ITEM = /^(\d*)-(\d*)$/;
/** A single page number. */
const NUMBER_ITEM = /^\d+$/;

/**
 * A stretch of pages an expression names: 1-based, inclusive on both ends.
 *
 * An interval that lies outside the document is dropped, so every interval
 * that survives the parser names at least one real page.
 */
export interface RangeInterval {
  from: number;
  to: number;
}

interface ParsedItems {
  /** Page numbers in the order the expression listed them; duplicates kept. */
  pages: number[];
  /** The stretches of pages the expression named, in the written order. */
  intervals: RangeInterval[];
  /**
   * The stretches of pages the expression named that the document does not
   * have, in the written order.
   *
   * A stretch keeps its two ends and not a number for every page it lacks:
   * `2-125000` names more pages than the engine passes on in one call, and
   * more than anybody reads.
   */
  missing: RangeInterval[];
  error: RangeErrorCode | null;
}

function collect(pages: number[], from: number, to: number): void {
  for (let page = from; page <= to; page += 1) pages.push(page);
}

/**
 * The number the digits of an item name, or `null` when they name none.
 *
 * Digits past what a number holds exactly are no number of a page, and a
 * range that runs to them has no end a loop could reach.
 */
function pageNumber(digits: string): number | null {
  const value = Number(digits);
  return Number.isSafeInteger(value) ? value : null;
}

/**
 * Parses every item of an expression, keeping the written order.
 *
 * This is the raw pass shared by {@link parseRange}, {@link parseIntervals} and
 * the split planner; the planner needs the original order to reject a
 * descending separator.
 */
function parseItems(expr: string, pageCount: number): ParsedItems {
  const intervals: RangeInterval[] = [];
  const missing: RangeInterval[] = [];

  const invalid = (error: RangeErrorCode): ParsedItems => ({
    pages: [],
    intervals: [],
    missing: [],
    error,
  });

  const push = (interval: RangeInterval): void => {
    // A range that lies beyond the document names no page at all.
    if (interval.from > interval.to) return;
    intervals.push(interval);
  };

  // The part of a stretch that lies beyond the document.
  const beyond = (from: number, to: number): void => {
    const first = Math.max(from, pageCount + 1);
    if (first <= to) missing.push({ from: first, to });
  };

  for (const rawItem of expr.split(',')) {
    const item = rawItem.replace(/\s+/g, '');
    if (item === '') continue;

    if (item.toLowerCase() === 'all') {
      push({ from: 1, to: pageCount });
      continue;
    }

    const match = RANGE_ITEM.exec(item);
    if (match) {
      const [, startText = '', endText = ''] = match;

      if (startText === '' && endText === '') return invalid('range-not-a-number');

      if (startText === '') {
        const end = pageNumber(endText);
        if (end === null) return invalid('range-not-a-number');
        beyond(1, end);
        push({ from: 1, to: Math.min(end, pageCount) });
      } else if (endText === '') {
        const start = pageNumber(startText);
        if (start === null) return invalid('range-not-a-number');
        // The stretch ends at the last page, so it lacks none.
        push({ from: Math.max(start, 1), to: pageCount });
      } else {
        const start = pageNumber(startText);
        const end = pageNumber(endText);
        if (start === null || end === null) return invalid('range-not-a-number');
        if (start > end) return invalid('range-reversed');
        beyond(start, end);
        push({ from: Math.max(start, 1), to: Math.min(end, pageCount) });
      }
      continue;
    }

    if (NUMBER_ITEM.test(item)) {
      const page = pageNumber(item);
      if (page === null) return invalid('range-not-a-number');
      if (page >= 1 && page <= pageCount) push({ from: page, to: page });
      else missing.push({ from: page, to: page });
      continue;
    }

    return invalid('range-not-a-number');
  }

  const pages: number[] = [];
  for (const interval of intervals) collect(pages, interval.from, interval.to);

  return { pages, intervals, missing, error: null };
}

/**
 * Resolves a page-range expression into 1-based page numbers.
 *
 * The result is ascending and free of duplicates. When the expression is
 * invalid the page list is empty and `error` names the reason.
 */
export function parseRange(expr: string, pageCount: number): RangeParseResult {
  const { pages, error } = parseItems(expr, pageCount);
  if (error) return { pages: [], error };

  return { pages: [...new Set(pages)].sort((a, b) => a - b), error: null };
}

/**
 * The stretches of pages an expression names that the document does not have.
 *
 * The grammar drops them, but a person who names a page that is not there
 * should be told, and not find it out from the count of the result.
 */
export function missingStretches(expr: string, pageCount: number): RangeInterval[] {
  const { missing, error } = parseItems(expr, pageCount);
  return error ? [] : missing;
}

/**
 * Same grammar as {@link parseRange}, but the pages keep the order the
 * expression listed them (duplicates included) instead of being sorted.
 */
export function parseRangeOrdered(
  expr: string,
  pageCount: number,
): { pages: number[]; error: RangeErrorCode | null } {
  const { pages, error } = parseItems(expr, pageCount);
  return { pages, error };
}

/**
 * The stretches of pages an expression names, in the order they were written.
 *
 * The pages of the expression itself are not sorted or de-duplicated here: a
 * range of the expression is one interval, so `1-3, 5` is two intervals and
 * not five pages.
 */
export function parseIntervals(
  expr: string,
  pageCount: number,
): { intervals: RangeInterval[]; error: RangeErrorCode | null } {
  const { intervals, error } = parseItems(expr, pageCount);
  if (error) return { intervals: [], error };
  return { intervals, error: null };
}
