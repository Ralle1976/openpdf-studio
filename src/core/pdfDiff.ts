import type { Rect, TextSpan } from './types';

export interface DiffLine {
  text: string;
  rect: Rect;
}

export type TextDiffKind = 'added' | 'removed' | 'changed';

export interface PdfTextDiffItem {
  id: string;
  pageIndex: number;
  kind: TextDiffKind;
  leftText: string;
  rightText: string;
  leftRect?: Rect;
  rightRect?: Rect;
}

export interface PdfDiffSummary {
  totalPages: number;
  leftPages: number;
  rightPages: number;
  added: number;
  removed: number;
  changed: number;
  changedPages: number[];
}

export interface PdfDiffReport {
  items: PdfTextDiffItem[];
  summary: PdfDiffSummary;
}

export interface ComparePageSource {
  pageIndex: number;
  spans: readonly TextSpan[];
}

function unionRects(rects: readonly Rect[]): Rect {
  const minX = Math.min(...rects.map((r) => r.x));
  const minY = Math.min(...rects.map((r) => r.y));
  const maxX = Math.max(...rects.map((r) => r.x + r.width));
  const maxY = Math.max(...rects.map((r) => r.y + r.height));
  return {
    x: minX,
    y: minY,
    width: Math.max(4, maxX - minX),
    height: Math.max(8, maxY - minY),
  };
}

/**
 * Reconstructs readable baseline lines with bounding rectangles from pdf.js spans.
 */
export function groupSpansIntoLines(spans: readonly TextSpan[]): DiffLine[] {
  const sorted = spans
    .filter((span) => span.str.trim().length > 0 && Number.isFinite(span.x) && Number.isFinite(span.y))
    .slice()
    .sort((a, b) => b.y - a.y || a.x - b.x);

  const groups: TextSpan[][] = [];
  for (const span of sorted) {
    const prevGroup = groups[groups.length - 1];
    if (prevGroup) {
      const tail = prevGroup[prevGroup.length - 1]!;
      const threshold = Math.max(2.5, Math.min(tail.height || 10, span.height || 10) * 0.45);
      if (Math.abs(tail.y - span.y) <= threshold) {
        prevGroup.push(span);
        continue;
      }
    }
    groups.push([span]);
  }

  return groups
    .map((group) => {
      group.sort((a, b) => a.x - b.x);
      let text = '';
      for (const span of group) {
        const piece = span.str.trim();
        if (!piece) continue;
        text = text.length > 0 ? `${text} ${piece}` : piece;
      }
      const rects = group.map((span) => {
        const h = Math.max(8, span.height || 10);
        return {
          x: span.x,
          y: span.y - h * 0.25,
          width: Math.max(2, span.width),
          height: h * 1.2,
        };
      });
      return { text: text.trim(), rect: unionRects(rects) };
    })
    .filter((line) => line.text.length > 0);
}

export function lcsMatches(left: readonly DiffLine[], right: readonly DiffLine[]): { i: number; j: number }[] {
  const m = left.length;
  const n = right.length;
  const dp: number[][] = Array.from({ length: m + 1 }, () => new Array<number>(n + 1).fill(0));
  for (let i = m - 1; i >= 0; i -= 1) {
    for (let j = n - 1; j >= 0; j -= 1) {
      dp[i]![j] =
        left[i]!.text === right[j]!.text
          ? 1 + dp[i + 1]![j + 1]!
          : Math.max(dp[i + 1]![j]!, dp[i]![j + 1]!);
    }
  }
  const pairs: { i: number; j: number }[] = [];
  let i = 0;
  let j = 0;
  while (i < m && j < n) {
    if (left[i]!.text === right[j]!.text) {
      pairs.push({ i, j });
      i += 1;
      j += 1;
    } else if (dp[i + 1]![j]! >= dp[i]![j + 1]!) {
      i += 1;
    } else {
      j += 1;
    }
  }
  return pairs;
}

/**
 * Computes line-level text differences per page between two PDF documents.
 */
export function comparePdfText(
  leftPages: readonly ComparePageSource[],
  rightPages: readonly ComparePageSource[],
): PdfDiffReport {
  const leftByIndex = new Map(leftPages.map((p) => [p.pageIndex, p]));
  const rightByIndex = new Map(rightPages.map((p) => [p.pageIndex, p]));
  const totalPages = Math.max(leftPages.length, rightPages.length);

  const items: PdfTextDiffItem[] = [];
  const changedPagesSet = new Set<number>();
  let added = 0;
  let removed = 0;
  let changed = 0;

  for (let pageIndex = 0; pageIndex < totalPages; pageIndex += 1) {
    const leftLines = groupSpansIntoLines(leftByIndex.get(pageIndex)?.spans ?? []);
    const rightLines = groupSpansIntoLines(rightByIndex.get(pageIndex)?.spans ?? []);
    const anchors = lcsMatches(leftLines, rightLines);
    anchors.push({ i: leftLines.length, j: rightLines.length });

    let li = 0;
    let rj = 0;
    for (const anchor of anchors) {
      const remSlice = leftLines.slice(li, anchor.i);
      const addSlice = rightLines.slice(rj, anchor.j);
      const paired = Math.min(remSlice.length, addSlice.length);

      for (let k = 0; k < paired; k += 1) {
        const l = remSlice[k]!;
        const r = addSlice[k]!;
        changed += 1;
        changedPagesSet.add(pageIndex);
        items.push({
          id: `diff-${pageIndex}-c-${items.length}`,
          pageIndex,
          kind: 'changed',
          leftText: l.text,
          rightText: r.text,
          leftRect: l.rect,
          rightRect: r.rect,
        });
      }
      for (let k = paired; k < remSlice.length; k += 1) {
        const l = remSlice[k]!;
        removed += 1;
        changedPagesSet.add(pageIndex);
        items.push({
          id: `diff-${pageIndex}-r-${items.length}`,
          pageIndex,
          kind: 'removed',
          leftText: l.text,
          rightText: '',
          leftRect: l.rect,
        });
      }
      for (let k = paired; k < addSlice.length; k += 1) {
        const r = addSlice[k]!;
        added += 1;
        changedPagesSet.add(pageIndex);
        items.push({
          id: `diff-${pageIndex}-a-${items.length}`,
          pageIndex,
          kind: 'added',
          leftText: '',
          rightText: r.text,
          rightRect: r.rect,
        });
      }

      li = anchor.i + 1;
      rj = anchor.j + 1;
    }
  }

  return {
    items,
    summary: {
      totalPages,
      leftPages: leftPages.length,
      rightPages: rightPages.length,
      added,
      removed,
      changed,
      changedPages: [...changedPagesSet].sort((a, b) => a - b),
    },
  };
}
