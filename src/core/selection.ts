/**
 * Page selection (§2.4, §4.2).
 *
 * A selection is a sorted, duplicate-free list of 0-based page indexes. Every
 * operation returns a new list and never mutates its input.
 */
import type { PageEntry } from './types';

/**
 * Replaces the selection with a single page.
 */
export function selectOne(_selection: readonly number[], index: number): number[] {
  // The current selection is replaced, not extended.
  return [index];
}

/**
 * Adds a page to the selection or removes it when it is already selected.
 */
export function toggleSelection(selection: readonly number[], index: number): number[] {
  const next = new Set(selection);
  if (next.has(index)) next.delete(index);
  else next.add(index);

  return [...next].sort((a, b) => a - b);
}

/**
 * Replaces the selection with the pages between anchor and target.
 *
 * The direction does not matter: the anchor may sit above or below the target.
 */
export function selectRange(_selection: readonly number[], anchor: number, target: number): number[] {
  // The current selection is replaced, not extended.
  const from = Math.min(anchor, target);
  const to = Math.max(anchor, target);

  const pages: number[] = [];
  for (let index = from; index <= to; index += 1) pages.push(index);
  return pages;
}

/**
 * Selects every page of the document.
 */
export function selectAll(pageCount: number): number[] {
  const pages: number[] = [];
  for (let index = 0; index < pageCount; index += 1) pages.push(index);
  return pages;
}

/**
 * Selects every page that is not selected yet.
 */
export function invertSelection(selection: readonly number[], pageCount: number): number[] {
  const selected = new Set(selection);

  const pages: number[] = [];
  for (let index = 0; index < pageCount; index += 1) {
    if (!selected.has(index)) pages.push(index);
  }
  return pages;
}

/**
 * Moves the selected pages one slot up or down inside the page order.
 *
 * `order` holds the pages in their current order, `selection` holds indexes
 * into that order. Pages that sit next to each other move as one block; a
 * selection with gaps moves where each block of it can — the gaps are not
 * closed, and a block that stands against the document edge stays where it
 * is while the rest of the selection still moves.
 */
export function movePages<T>(
  order: readonly T[],
  selection: readonly number[],
  direction: 'up' | 'down',
): T[] {
  const selected = new Set(selection);
  if (selected.size === 0) return [...order];

  const next = [...order];

  // The blocks of the selection, in the order they stand in. A move swaps a
  // block with the pages right outside it, so the pages keep their order
  // among themselves and nothing is compacted.
  const blocks: [number, number][] = [];
  let start: number | null = null;
  for (let index = 0; index <= order.length; index += 1) {
    if (selected.has(index) && start === null) start = index;
    if (!selected.has(index) && start !== null) {
      blocks.push([start, index - 1]);
      start = null;
    }
  }

  if (direction === 'up') {
    for (const [from, to] of blocks) {
      if (from === 0) continue;
      // The page above the block steps behind it; the block keeps its order.
      const [outside] = next.splice(from - 1, 1);
      next.splice(to, 0, outside!);
    }
  } else {
    for (const [from, to] of blocks) {
      if (to === order.length - 1) continue;
      // The page below the block steps before it.
      const [outside] = next.splice(to + 1, 1);
      next.splice(from, 0, outside!);
    }
  }
  return next;
}

/**
 * Moves a page from one position to another.
 *
 * This is the operation behind a drag in the thumbnail rail: the page that was
 * dropped takes the place of the page it was dropped on.
 *
 * The target is a place in the order the user sees — the drop line stands
 * before or after a page of the rail. A page dragged downwards takes its place
 * with it, so the target lies one slot higher in the order without it.
 */
export function movePagesTo(
  order: readonly PageEntry[],
  positions: readonly number[],
  to: number,
): PageEntry[] {
  const valid = [...new Set(positions)]
    .filter((index) => index >= 0 && index < order.length)
    .sort((a, b) => a - b);
  if (valid.length === 0) return [...order];

  const clamped = Math.max(0, Math.min(to, order.length));
  const selectedSet = new Set(valid);
  const moving = valid.map((index) => order[index]!);
  const remaining: PageEntry[] = [];
  let insertAt = 0;

  for (let index = 0; index < order.length; index++) {
    if (index === clamped) insertAt = remaining.length;
    if (!selectedSet.has(index)) remaining.push(order[index]!);
  }
  if (clamped >= order.length) insertAt = remaining.length;

  remaining.splice(insertAt, 0, ...moving);
  return remaining;
}

export function movePageTo(order: readonly PageEntry[], from: number, to: number): PageEntry[] {
  if (from === to || from < 0 || from >= order.length) return [...order];
  return movePagesTo(order, [from], to);
}

/**
 * Puts a copy of every selected page right behind the page it came from.
 *
 * The copy is a page slot of its own, so it can be rotated and marked up
 * without touching its original. The result carries the positions of the
 * copies, which is where the selection lands.
 */
export function duplicatePages(
  order: readonly PageEntry[],
  positions: readonly number[],
  copy: (entry: PageEntry) => PageEntry,
): { order: PageEntry[]; selection: number[] } {
  const wanted = new Set(positions);
  const next: PageEntry[] = [];
  const selection: number[] = [];

  order.forEach((entry, position) => {
    next.push(entry);
    if (!wanted.has(position)) return;
    next.push(copy(entry));
    selection.push(next.length - 1);
  });

  return { order: next, selection };
}
