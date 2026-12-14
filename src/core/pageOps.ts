/**
 * Pure page organization helpers for OpenPDF Studio (Wave P4).
 */
import type { PageEntry, SplitPart } from './types';

export type PageSizePreset = 'a4' | 'letter' | 'match';

export const PAGE_DIMENSIONS: Record<'a4' | 'letter', { width: number; height: number }> = {
  a4: { width: 595.28, height: 841.89 },
  letter: { width: 612, height: 792 },
};

/**
 * Resolves the target page dimensions in PDF points for inserting a page.
 */
export function resolveInsertPageSize(
  preset: PageSizePreset,
  activeSize?: { width: number; height: number } | null,
): { width: number; height: number } {
  if (preset === 'match' && activeSize && activeSize.width > 0 && activeSize.height > 0) {
    return { width: activeSize.width, height: activeSize.height };
  }
  return preset === 'letter' ? { ...PAGE_DIMENSIONS.letter } : { ...PAGE_DIMENSIONS.a4 };
}

/**
 * Fits an image of given pixel size into a page box while preserving aspect ratio.
 */
export function fitImageToPage(
  imageWidth: number,
  imageHeight: number,
  pageWidth: number,
  pageHeight: number,
  margin = 24,
): { x: number; y: number; width: number; height: number } {
  const safeW = Math.max(1, imageWidth);
  const safeH = Math.max(1, imageHeight);
  const availW = Math.max(1, pageWidth - margin * 2);
  const availH = Math.max(1, pageHeight - margin * 2);
  const scale = Math.min(availW / safeW, availH / safeH);
  const width = safeW * scale;
  const height = safeH * scale;
  return {
    x: (pageWidth - width) / 2,
    y: (pageHeight - height) / 2,
    width,
    height,
  };
}

/**
 * Reverses visible (non-deleted) page positions while keeping deleted slots
 * at the trailing edge or stable in-place, returning the new page order and active position.
 */
export function reversePageOrder(
  order: readonly PageEntry[],
  activePosition: number,
): { order: PageEntry[]; active: number; selection: number[] } {
  if (order.length <= 1) {
    return {
      order: [...order],
      active: Math.min(Math.max(0, activePosition), Math.max(0, order.length - 1)),
      selection: [],
    };
  }
  const activeEntry = order[activePosition] ?? null;
  const visible = order.filter((entry) => !entry.deleted).reverse();
  let cursor = 0;
  const nextOrder = order.map((entry) => (entry.deleted ? entry : visible[cursor++]!));
  const nextActive = activeEntry ? Math.max(0, nextOrder.indexOf(activeEntry)) : 0;
  return {
    order: nextOrder,
    active: nextActive,
    selection: [],
  };
}

/**
 * Plans splitting a document into equal N-page chunks (1-based SplitPart intervals).
 */
export function equalChunkParts(
  totalPages: number,
  pagesPerChunk: number,
): { parts: SplitPart[]; error: 'invalid-chunk' | null } {
  if (!Number.isInteger(pagesPerChunk) || pagesPerChunk < 1) {
    return { parts: [], error: 'invalid-chunk' };
  }
  if (totalPages <= 0) return { parts: [], error: null };
  const parts: SplitPart[] = [];
  for (let start = 1; start <= totalPages; start += pagesPerChunk) {
    parts.push({ from: start, to: Math.min(totalPages, start + pagesPerChunk - 1) });
  }
  return { parts, error: null };
}
