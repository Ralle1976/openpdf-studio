/**
 * Split planning (§4.6).
 *
 * A separator expression uses the grammar of §4.5. Every page it resolves to is
 * the *start* of a new part; the previous part ends one page before it.
 */
import type { RangeErrorCode, SplitPart } from './types';
import { parseRange, parseRangeOrdered } from './range';

/**
 * Turns a separator expression into the contiguous page groups of a split.
 *
 * `splitPlan('1,4', 6)` plans the parts `[1,3]` and `[4,6]`. A separator that
 * resolves to nothing plans a single part covering the whole document.
 */
export function splitPlan(
  separator: string,
  pageCount: number,
): { parts: SplitPart[]; error: RangeErrorCode | null } {
  if (pageCount <= 0) return { parts: [], error: null };

  const parsed = parseRange(separator, pageCount);
  if (parsed.error) return { parts: [], error: parsed.error };

  // `parseRange` sorts and de-duplicates; the split needs the written order to
  // reject a descending separator such as "4,2".
  const starts = parseRangeOrdered(separator, pageCount).pages;
  for (let i = 1; i < starts.length; i += 1) {
    if (starts[i]! <= starts[i - 1]!) return { parts: [], error: 'range-reversed' };
  }

  if (starts.length === 0) return { parts: [{ from: 1, to: pageCount }], error: null };

  const parts: SplitPart[] = [];

  // The pages before the first separator form the leading part.
  if (starts[0]! > 1) parts.push({ from: 1, to: starts[0]! - 1 });

  for (let i = 0; i < starts.length; i += 1) {
    const from = starts[i]!;
    const to = i + 1 < starts.length ? starts[i + 1]! - 1 : pageCount;
    parts.push({ from, to });
  }

  return { parts, error: null };
}
