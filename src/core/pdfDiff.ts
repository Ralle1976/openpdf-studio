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
  /** True when at least one page exceeded the exact-LCS cell budget and used linear alignment. */
  approximate?: boolean;
}

/** Maximum number of DP cells allocated by `lcsMatches` before falling back to O(m + n) alignment. */
export const DIFF_LCS_CELL_BUDGET = 250_000;

/** Hard ceiling on lines per page during comparison to prevent main-thread exhaustion. */
export const MAX_DIFF_LINES_PER_PAGE = 10_000;

/** Refusal thrown when a page carries more lines than the comparison budget allows. */
export class PdfDiffBudgetError extends Error {
  readonly pageIndex: number;
  readonly leftLines: number;
  readonly rightLines: number;
  readonly maxLines: number;

  constructor(pageIndex: number, leftLines: number, rightLines: number, maxLines: number) {
    super(
      `Page ${pageIndex + 1} exceeds the comparison line budget (${Math.max(leftLines, rightLines)} lines; limit ${maxLines}).`,
    );
    this.name = 'PdfDiffBudgetError';
    this.pageIndex = pageIndex;
    this.leftLines = leftLines;
    this.rightLines = rightLines;
    this.maxLines = maxLines;
  }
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

/**
 * Linear-time O(m + n) greedy forward anchor alignment used when the trimmed
 * middle slice exceeds `DIFF_LCS_CELL_BUDGET`.
 */
function linearLineMatches(
  left: readonly DiffLine[],
  right: readonly DiffLine[],
  leftStart: number,
  leftEnd: number,
  rightStart: number,
  rightEnd: number,
): { i: number; j: number }[] {
  const rightPositions = new Map<string, number[]>();
  for (let j = rightStart; j < rightEnd; j += 1) {
    const key = right[j]!.text;
    const list = rightPositions.get(key);
    if (list) list.push(j);
    else rightPositions.set(key, [j]);
  }
  const cursors = new Map<string, number>();
  const pairs: { i: number; j: number }[] = [];
  let minRight = rightStart;

  for (let i = leftStart; i < leftEnd; i += 1) {
    const key = left[i]!.text;
    const list = rightPositions.get(key);
    if (!list) continue;
    let cursor = cursors.get(key) ?? 0;
    while (cursor < list.length && list[cursor]! < minRight) cursor += 1;
    cursors.set(key, cursor);
    if (cursor < list.length) {
      const matchedRight = list[cursor]!;
      pairs.push({ i, j: matchedRight });
      cursors.set(key, cursor + 1);
      minRight = matchedRight + 1;
    }
  }
  return pairs;
}

export function lcsMatches(
  left: readonly DiffLine[],
  right: readonly DiffLine[],
  cellBudget = DIFF_LCS_CELL_BUDGET,
): { i: number; j: number }[] {
  const m = left.length;
  const n = right.length;
  if (m === 0 || n === 0) return [];

  // Trim identical prefix and suffix in O(min(m, n)) before allocating any table.
  let prefix = 0;
  while (prefix < m && prefix < n && left[prefix]!.text === right[prefix]!.text) {
    prefix += 1;
  }
  let suffix = 0;
  while (
    suffix < m - prefix &&
    suffix < n - prefix &&
    left[m - 1 - suffix]!.text === right[n - 1 - suffix]!.text
  ) {
    suffix += 1;
  }

  const pairs: { i: number; j: number }[] = [];
  for (let k = 0; k < prefix; k += 1) pairs.push({ i: k, j: k });

  const midM = m - prefix - suffix;
  const midN = n - prefix - suffix;
  if (midM > 0 && midN > 0) {
    if (midM * midN > cellBudget) {
      pairs.push(...linearLineMatches(left, right, prefix, m - suffix, prefix, n - suffix));
    } else {
      const cols = midN + 1;
      const dp = new Uint32Array((midM + 1) * cols);
      for (let i = midM - 1; i >= 0; i -= 1) {
        const leftText = left[prefix + i]!.text;
        const row = i * cols;
        const nextRow = (i + 1) * cols;
        for (let j = midN - 1; j >= 0; j -= 1) {
          dp[row + j] =
            leftText === right[prefix + j]!.text
              ? 1 + dp[nextRow + j + 1]!
              : Math.max(dp[nextRow + j]!, dp[row + j + 1]!);
        }
      }
      let i = 0;
      let j = 0;
      while (i < midM && j < midN) {
        if (left[prefix + i]!.text === right[prefix + j]!.text) {
          pairs.push({ i: prefix + i, j: prefix + j });
          i += 1;
          j += 1;
        } else if (dp[(i + 1) * cols + j]! >= dp[i * cols + (j + 1)]!) {
          i += 1;
        } else {
          j += 1;
        }
      }
    }
  }

  for (let k = suffix - 1; k >= 0; k -= 1) {
    pairs.push({ i: m - 1 - k, j: n - 1 - k });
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
  let approximate = false;

  for (let pageIndex = 0; pageIndex < totalPages; pageIndex += 1) {
    const leftLines = groupSpansIntoLines(leftByIndex.get(pageIndex)?.spans ?? []);
    const rightLines = groupSpansIntoLines(rightByIndex.get(pageIndex)?.spans ?? []);
    if (leftLines.length > MAX_DIFF_LINES_PER_PAGE || rightLines.length > MAX_DIFF_LINES_PER_PAGE) {
      throw new PdfDiffBudgetError(pageIndex, leftLines.length, rightLines.length, MAX_DIFF_LINES_PER_PAGE);
    }
    if (leftLines.length * rightLines.length > DIFF_LCS_CELL_BUDGET) {
      approximate = true;
    }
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
      ...(approximate ? { approximate: true } : {}),
    },
  };
}
