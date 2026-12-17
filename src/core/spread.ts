/**
 * The spreads of the book view (§12).
 *
 * Pages are counted as they are shown: a page marked deleted is left out of
 * the count before a place is asked for, so it shifts no pair.
 */

/** Where a page stands when the pages lie two beside each other. */
export type SpreadPlace = 'alone' | 'left' | 'right';

/**
 * The place of a page among `count` pages. With the cover on, the first page
 * stands alone and the pages after it lie in pairs; without it, the pages lie
 * in pairs from the first. A page without a page beside it stands alone.
 */
export function spreadPlace(page: number, count: number, cover: boolean): SpreadPlace {
  if (page === 0 && cover) return 'alone';
  const at = cover ? page - 1 : page;
  if (at % 2 === 1) return 'right';
  return page + 1 < count ? 'left' : 'alone';
}

/**
 * The lines of the stack while two pages are shown: the pages of every spread,
 * in their order.
 */
export function spreadLines(count: number, cover: boolean): number[][] {
  const lines: number[][] = [];
  for (let page = 0; page < count; page += 1) {
    // A page on the right belongs to the line before it; any other starts one.
    if (spreadPlace(page, count, cover) === 'right') lines[lines.length - 1]!.push(page);
    else lines.push([page]);
  }
  return lines;
}

/** What the status bar reports for a visible page in two-page book view (§12). */
export interface SpreadStatus {
  /** 1-based visible page numbers in the spread (one when alone, two in a pair). */
  pages: [number] | [number, number];
  /** 1-based index of the active spread across the shown pages. */
  index: number;
  /** Total number of spreads across the shown pages. */
  total: number;
}

/**
 * The spread containing the 0-based visible `page` among `count` shown pages,
 * or `null` when out of range.
 */
export function spreadStatus(page: number, count: number, cover: boolean): SpreadStatus | null {
  if (count <= 0 || page < 0 || page >= count) return null;
  const lines = spreadLines(count, cover);
  const at = lines.findIndex((line) => line.includes(page));
  if (at < 0) return null;
  const line = lines[at]!;
  const pages: [number] | [number, number] =
    line.length === 2 ? [line[0]! + 1, line[1]! + 1] : [line[0]! + 1];
  return { pages, index: at + 1, total: lines.length };
}
