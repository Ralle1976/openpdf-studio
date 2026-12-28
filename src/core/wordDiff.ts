/**
 * The word compare of two documents (§11, Wave P6).
 *
 * The pixel compare of the toolbar sees the ink; this one reads the words the
 * engine extracted. The spans of a page are cut into words that carry their
 * boxes, lines of equal text anchor the two pages, and between two anchors
 * the words are aligned by their longest common subsequence over their keys
 * (§11.4). A stretch that differs is one passage — added, removed or changed
 * — with the words of both sides, so each sheet can mark it in its colour.
 */
import type { Rect, TextSpan } from './types';
import { lcsMatches, MAX_DIFF_LINES_PER_PAGE, PdfDiffBudgetError } from './pdfDiff';
import type { ComparePageSource, DiffLine } from './pdfDiff';

export interface DiffWord {
  text: string;
  /** The word as it is compared: the key of §11.4. */
  key: string;
  rect: Rect;
}

export type WordPassageKind = 'added' | 'removed' | 'changed';

export interface WordPassage {
  kind: WordPassageKind;
  leftText: string;
  rightText: string;
  leftRects: Rect[];
  rightRects: Rect[];
}

export interface PageWordDiff {
  pageIndex: number;
  leftWords: number;
  rightWords: number;
  matched: number;
  /** Twice the matched words over the words of both pages, at most 1. */
  similarity: number;
  passages: WordPassage[];
}

export interface WordDiffReport {
  pages: PageWordDiff[];
  similarity: number;
  added: number;
  removed: number;
  changed: number;
}

/**
 * How many cells a table of alignment may hold (§11.4). A block that asks
 * for more has its lines paired in their order instead.
 */
const CELL_BUDGET = 250_000;

/** The ligatures of the Latin alphabet: two letters to the key (§11.4). */
const LIGATURES: Record<string, string> = {
  '\uFB00': 'ff', '\uFB01': 'fi', '\uFB02': 'fl', '\uFB03': 'ffi',
  '\uFB04': 'ffl', '\uFB05': 'st', '\uFB06': 'st',
};

/** The signs of punctuation the key takes off both ends of a word. */
const EDGE_SIGNS = new Set([
  '.', ',', ';', ':', '!', '?', '(', ')', '[', ']', '{', '}', '<', '>', '"', "'",
  '\u00AB', '\u00BB', '\u201E', '\u201C', '\u201D', '\u2018', '\u2019', '\u2026',
]);

const isEdge = (sign: string): boolean => EDGE_SIGNS.has(sign) || /\s/.test(sign);

/** Takes the punctuation and the air off both ends of a text. */
function trimEdges(text: string): string {
  let start = 0;
  let end = text.length;
  while (start < end && isEdge(text[start]!)) start += 1;
  while (end > start && isEdge(text[end - 1]!)) end -= 1;
  return text.slice(start, end);
}

export function wordKey(text: string): string {
  let wide = '';
  for (const sign of text) {
    if (sign === '\u00AD') continue;
    wide += sign === '\u00A0' ? ' ' : LIGATURES[sign] ?? sign;
  }
  const key = trimEdges(wide).replace(/\s+/g, ' ');
  // A word of punctuation alone compares as what it is written as.
  return key.length > 0 ? key : text.trim();
}

/** A line of the page as the word compare reads it. */
interface WordLine {
  /** The text with the air collapsed; equal text anchors the pages (§11.4). */
  text: string;
  words: DiffWord[];
}

/**
 * The spans of a page in lines, by the rule of `groupSpansIntoLines` in
 * pdfDiff.ts: baselines within the threshold share a line, x orders it.
 */
function spanLines(spans: readonly TextSpan[]): TextSpan[][] {
  const sorted = spans
    .filter((span) => span.str.trim().length > 0 && Number.isFinite(span.x) && Number.isFinite(span.y))
    .slice()
    .sort((a, b) => b.y - a.y || a.x - b.x);

  const groups: TextSpan[][] = [];
  for (const span of sorted) {
    const prev = groups[groups.length - 1];
    if (prev) {
      const tail = prev[prev.length - 1]!;
      const threshold = Math.max(2.5, Math.min(tail.height || 10, span.height || 10) * 0.45);
      if (Math.abs(tail.y - span.y) <= threshold) {
        prev.push(span);
        continue;
      }
    }
    groups.push([span]);
  }
  for (const group of groups) group.sort((a, b) => a.x - b.x);
  return groups;
}

/**
 * The words of one span, each with the x-range its signs take of the span,
 * and the y-box the lines are built with.
 */
function wordsOfSpan(span: TextSpan): DiffWord[] {
  const signs = Array.from(span.str);
  const total = Math.max(1, signs.length);
  const height = Math.max(8, span.height || 10);
  const words: DiffWord[] = [];
  let start = -1;

  const cut = (from: number, to: number): void => {
    const text = signs.slice(from, to + 1).join('');
    words.push({
      text,
      key: wordKey(text),
      rect: {
        x: span.x + span.width * (from / total),
        y: span.y - height * 0.25,
        width: Math.max(2, span.width * ((to - from + 1) / total)),
        height: height * 1.2,
      },
    });
  };

  for (const [index, sign] of signs.entries()) {
    if (!/\s/.test(sign)) {
      if (start < 0) start = index;
    } else if (start >= 0) {
      cut(start, index - 1);
      start = -1;
    }
  }
  if (start >= 0) cut(start, signs.length - 1);
  return words;
}

/** The lines of a page as word lines; a line without a word is no line. */
function wordLines(spans: readonly TextSpan[]): WordLine[] {
  return spanLines(spans)
    .map((group) => ({
      text: group.map((s) => s.str.trim()).filter(Boolean).join(' ').replace(/\s+/g, ' ').trim(),
      words: group.flatMap((s) => wordsOfSpan(s)),
    }))
    .filter((line) => line.words.length > 0);
}

export function wordsOfPage(spans: readonly TextSpan[]): DiffWord[] {
  return wordLines(spans).flatMap((line) => line.words);
}

/** The pairs of words that match by their key, in their order — the table of §11.4. */
function wordMatches(left: readonly DiffWord[], right: readonly DiffWord[]): { i: number; j: number }[] {
  const m = left.length;
  const n = right.length;
  if (m === 0 || n === 0 || m * n > CELL_BUDGET) return [];
  const cols = n + 1;
  const dp = new Uint32Array((m + 1) * cols);
  for (let i = m - 1; i >= 0; i -= 1) {
    const leftKey = left[i]!.key;
    const row = i * cols;
    const nextRow = (i + 1) * cols;
    for (let j = n - 1; j >= 0; j -= 1) {
      dp[row + j] =
        leftKey === right[j]!.key
          ? 1 + dp[nextRow + j + 1]!
          : Math.max(dp[nextRow + j]!, dp[row + j + 1]!);
    }
  }
  const pairs: { i: number; j: number }[] = [];
  let i = 0;
  let j = 0;
  while (i < m && j < n) {
    if (left[i]!.key === right[j]!.key) {
      pairs.push({ i, j });
      i += 1;
      j += 1;
    } else if (dp[(i + 1) * cols + j]! >= dp[i * cols + (j + 1)]!) {
      i += 1;
    } else {
      j += 1;
    }
  }
  return pairs;
}

/** One passage over the words of both sides, with their boxes; a paired block passes the texts of its lines. */
function passageOf(
  kind: WordPassageKind,
  leftWords: readonly DiffWord[],
  rightWords: readonly DiffWord[],
  leftText?: string,
  rightText?: string,
): WordPassage {
  return {
    kind,
    leftText: leftText ?? leftWords.map((word) => word.text).join(' '),
    rightText: rightText ?? rightWords.map((word) => word.text).join(' '),
    leftRects: leftWords.map((word) => word.rect),
    rightRects: rightWords.map((word) => word.rect),
  };
}

/**
 * Aligns the words of one block between anchors and appends its passages.
 * Returns the words the block matched.
 */
function alignBlock(
  leftBlock: readonly WordLine[],
  rightBlock: readonly WordLine[],
  passages: WordPassage[],
): number {
  const leftWords = leftBlock.flatMap((line) => line.words);
  const rightWords = rightBlock.flatMap((line) => line.words);
  if (leftWords.length === 0 && rightWords.length === 0) return 0;

  if (leftWords.length * rightWords.length > CELL_BUDGET) {
    const paired = Math.min(leftBlock.length, rightBlock.length);
    let matched = 0;
    for (let k = 0; k < paired; k += 1) {
      const l = leftBlock[k]!;
      const r = rightBlock[k]!;
      if (l.text === r.text) {
        matched += l.words.length;
        continue;
      }
      passages.push(passageOf('changed', l.words, r.words, l.text, r.text));
    }
    for (let k = paired; k < leftBlock.length; k += 1) {
      passages.push(passageOf('removed', leftBlock[k]!.words, []));
    }
    for (let k = paired; k < rightBlock.length; k += 1) {
      passages.push(passageOf('added', [], rightBlock[k]!.words));
    }
    return matched;
  }

  const pairs = wordMatches(leftWords, rightWords);
  let li = 0;
  let rj = 0;
  for (const pair of [...pairs, { i: leftWords.length, j: rightWords.length }]) {
    const lSlice = leftWords.slice(li, pair.i);
    const rSlice = rightWords.slice(rj, pair.j);
    if (lSlice.length > 0 && rSlice.length > 0) passages.push(passageOf('changed', lSlice, rSlice));
    else if (lSlice.length > 0) passages.push(passageOf('removed', lSlice, []));
    else if (rSlice.length > 0) passages.push(passageOf('added', [], rSlice));
    li = pair.i + 1;
    rj = pair.j + 1;
  }
  return pairs.length;
}

/**
 * Twice the matches over the words of both sides. Two pages without words
 * compare as equal: two documents that differ in nothing but their pictures
 * hold nothing against each other (§11).
 */
function similarityOf(matched: number, leftWords: number, rightWords: number): number {
  if (leftWords + rightWords === 0) return 1;
  return Math.min(1, Math.round(((2 * matched) / (leftWords + rightWords)) * 10000) / 10000);
}

/** A line as the anchor walk reads it: the text alone places the anchor. */
const ZERO_RECT: Rect = { x: 0, y: 0, width: 0, height: 0 };
const anchorLine = (line: WordLine): DiffLine => ({ text: line.text, rect: ZERO_RECT });
const wordCount = (lines: readonly WordLine[]): number =>
  lines.reduce((count, line) => count + line.words.length, 0);

export function comparePdfWords(
  leftPages: readonly ComparePageSource[],
  rightPages: readonly ComparePageSource[],
): WordDiffReport {
  const leftByIndex = new Map(leftPages.map((page) => [page.pageIndex, page]));
  const rightByIndex = new Map(rightPages.map((page) => [page.pageIndex, page]));
  const totalPages = Math.max(leftPages.length, rightPages.length);

  const pages: PageWordDiff[] = [];
  let added = 0;
  let removed = 0;
  let changed = 0;

  for (let pageIndex = 0; pageIndex < totalPages; pageIndex += 1) {
    const leftLines = wordLines(leftByIndex.get(pageIndex)?.spans ?? []);
    const rightLines = wordLines(rightByIndex.get(pageIndex)?.spans ?? []);
    if (leftLines.length > MAX_DIFF_LINES_PER_PAGE || rightLines.length > MAX_DIFF_LINES_PER_PAGE) {
      throw new PdfDiffBudgetError(pageIndex, leftLines.length, rightLines.length, MAX_DIFF_LINES_PER_PAGE);
    }

    // Equal lines anchor the pages; the walk between the anchors aligns words.
    const anchors = lcsMatches(leftLines.map(anchorLine), rightLines.map(anchorLine));
    anchors.push({ i: leftLines.length, j: rightLines.length });

    const passages: WordPassage[] = [];
    let matched = 0;
    let li = 0;
    let rj = 0;
    for (const anchor of anchors) {
      matched += alignBlock(leftLines.slice(li, anchor.i), rightLines.slice(rj, anchor.j), passages);
      // The words of an anchor are equal by their text, so they all match.
      if (anchor.i < leftLines.length) matched += leftLines[anchor.i]!.words.length;
      li = anchor.i + 1;
      rj = anchor.j + 1;
    }

    const leftCount = wordCount(leftLines);
    const rightCount = wordCount(rightLines);
    for (const passage of passages) {
      if (passage.kind === 'added') added += 1;
      else if (passage.kind === 'removed') removed += 1;
      else changed += 1;
    }
    pages.push({
      pageIndex,
      leftWords: leftCount,
      rightWords: rightCount,
      matched,
      similarity: similarityOf(matched, leftCount, rightCount),
      passages,
    });
  }

  // The document counts the same way a page does: over all its words.
  const totalLeft = pages.reduce((count, page) => count + page.leftWords, 0);
  const totalRight = pages.reduce((count, page) => count + page.rightWords, 0);
  const totalMatched = pages.reduce((count, page) => count + page.matched, 0);
  return {
    pages,
    similarity: similarityOf(totalMatched, totalLeft, totalRight),
    added,
    removed,
    changed,
  };
}
