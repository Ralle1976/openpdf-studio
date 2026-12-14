/**
 * Text search (§4.9, v0.2).
 *
 * The text layer of a page arrives as a list of runs. A word can be split
 * across two runs, so the runs are joined into one string first and the
 * matches are mapped back onto the runs afterwards.
 */
import type { Rect, TextSpan } from './types';

export interface SearchMatch {
  /** Index of the page inside the source document. */
  pageIndex: number;
  /** The rectangle the match covers, in user space. */
  rect: Rect;
  /** The matched text. */
  text: string;
}

interface Run {
  item: number;
  start: number;
  end: number;
}

/** The characters of one run that a match covers. */
interface Part {
  index: number;
  /** The first character of the run the match covers. */
  from: number;
  /** The character after the last one the match covers. */
  to: number;
}

/**
 * Searches one page for a needle.
 *
 * The comparison ignores case. The offsets are taken from the lower-cased
 * string, which is the same length as the original for every script the text
 * layer of a PDF uses in practice.
 */
export function searchPage(items: readonly TextSpan[], needle: string): Omit<SearchMatch, 'pageIndex'>[] {
  const trimmed = needle.trim();
  if (trimmed.length === 0) return [];

  let text = '';
  const runs: Run[] = [];
  items.forEach((item, index) => {
    runs.push({ item: index, start: text.length, end: text.length + item.str.length });
    text += item.str;
  });

  const haystack = text.toLowerCase();
  const query = trimmed.toLowerCase();

  const matches: Omit<SearchMatch, 'pageIndex'>[] = [];
  let from = 0;
  for (;;) {
    const at = haystack.indexOf(query, from);
    if (at < 0) break;
    from = at + query.length;

    const covered = runs.filter((run) => run.end > at && run.start < at + query.length);
    if (covered.length === 0) continue;

    const parts = covered.map((run) => ({
      index: run.item,
      from: Math.max(0, at - run.start),
      to: Math.min(run.end - run.start, at + query.length - run.start),
    }));
    const rect = boundsOf(items, parts);
    matches.push({ rect, text: text.slice(at, at + query.length) });
  }

  return matches;
}

/**
 * Searches every page of a document, in page order.
 */
export function searchDocument(
  pages: readonly (readonly TextSpan[])[],
  needle: string,
): SearchMatch[] {
  const matches: SearchMatch[] = [];
  pages.forEach((items, pageIndex) => {
    for (const match of searchPage(items, needle)) {
      matches.push({ ...match, pageIndex });
    }
  });
  return matches;
}

/**
 * The rectangle that covers the characters a match takes out of its runs.
 *
 * A run of the text layer can be a whole line: the box of the runs alone marks
 * 421 px for the word *the*. The characters of a run are laid out one after the
 * other, so the part of the run the match covers is its share of the width.
 */
function boundsOf(items: readonly TextSpan[], parts: readonly Part[]): Rect {
  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;

  for (const part of parts) {
    const item = items[part.index];
    if (!item) continue;
    const length = item.str.length;
    if (length === 0) continue;
    const start = Math.min(1, Math.max(0, part.from / length));
    const end = Math.min(1, Math.max(0, part.to / length));
    minX = Math.min(minX, item.x + item.width * start);
    maxX = Math.max(maxX, item.x + item.width * end);
    minY = Math.min(minY, item.y);
    maxY = Math.max(maxY, item.y + item.height);
  }

  if (!Number.isFinite(minX)) return { x: 0, y: 0, width: 0, height: 0 };

  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
}
