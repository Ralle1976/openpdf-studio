/**
 * The word compare over the engine of pdf.js (§11, Wave P6).
 *
 * The compare itself lives in the core (wordDiff.ts) and knows nothing of
 * the engine; this adapter reads the text layer the index holds and draws
 * the words of a passage onto the sheet of its side, in the colour the pixel
 * compare uses: crimson on the left, teal on the right.
 */
import type { PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist';

import { comparePdfWords as compareWordPages } from '../core/wordDiff';
import type { WordDiffReport, WordPassage } from '../core/wordDiff';
import { fitCanvas } from './canvasBudget';
import { pageText } from './textIndex';

export async function comparePdfWords(
  leftViewer: PDFDocumentProxy,
  leftPageCount: number,
  rightViewer: PDFDocumentProxy,
  rightPageCount: number,
): Promise<WordDiffReport> {
  const [leftText, rightText] = await Promise.all([
    pageText(leftViewer, leftPageCount),
    pageText(rightViewer, rightPageCount),
  ]);
  return compareWordPages(
    leftText.map((spans, pageIndex) => ({ pageIndex, spans })),
    rightText.map((spans, pageIndex) => ({ pageIndex, spans })),
  );
}

/** One side of a page with the words of its passages marked; no page, no sheet. */
export interface RenderedPageWordDiff {
  width: number;
  height: number;
  dataUrl: string | null;
}

const CRIMSON_FILL = 'rgba(220, 38, 38, 0.28)';
const CRIMSON_STROKE = 'rgb(220, 38, 38)';
const TEAL_FILL = 'rgba(15, 156, 142, 0.30)';
const TEAL_STROKE = 'rgb(15, 156, 142)';

/**
 * Draws the boxes of the words a passage covers onto the drawn page.
 *
 * The left sheet marks what was removed or changed, the right sheet what was
 * added or changed, each box filled in the wash of its colour and outlined
 * one pixel wide in the solid colour; the chosen passage gets the thicker
 * outline so it stands out among its neighbours.
 */
function markWords(
  canvas: HTMLCanvasElement,
  page: PDFPageProxy,
  scale: number,
  passages: readonly WordPassage[],
  side: 'left' | 'right',
  selected: WordPassage | null,
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx || passages.length === 0) return;
  const viewport = page.getViewport({ scale });
  const sx = canvas.width / Math.max(1, viewport.width);
  const sy = canvas.height / Math.max(1, viewport.height);

  for (const passage of passages) {
    if (side === 'left' && passage.kind === 'added') continue;
    if (side === 'right' && passage.kind === 'removed') continue;
    const rects = side === 'left' ? passage.leftRects : passage.rightRects;
    ctx.fillStyle = side === 'left' ? CRIMSON_FILL : TEAL_FILL;
    ctx.strokeStyle = side === 'left' ? CRIMSON_STROKE : TEAL_STROKE;
    ctx.lineWidth = passage === selected ? 3 : 1;
    for (const rect of rects) {
      const [x0 = 0, y0 = 0] = viewport.convertToViewportPoint(rect.x, rect.y);
      const [x1 = 0, y1 = 0] = viewport.convertToViewportPoint(rect.x + rect.width, rect.y + rect.height);
      const left = Math.min(x0, x1) * sx - 1;
      const top = Math.min(y0, y1) * sy - 1;
      const width = Math.abs(x1 - x0) * sx + 2;
      const height = Math.abs(y1 - y0) * sy + 2;
      ctx.fillRect(left, top, width, height);
      ctx.strokeRect(left, top, width, height);
    }
  }
}

export async function renderPageWordDiff(
  viewer: PDFDocumentProxy,
  pageIndex: number,
  passages: readonly WordPassage[],
  side: 'left' | 'right',
  scale = 1.15,
  selected: WordPassage | null = null,
): Promise<RenderedPageWordDiff> {
  if (pageIndex >= viewer.numPages) return { width: 0, height: 0, dataUrl: null };

  const page: PDFPageProxy = await viewer.getPage(pageIndex + 1);
  const viewport = page.getViewport({ scale });
  const fit = fitCanvas(viewport.width, viewport.height, 1);
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, fit.width);
  canvas.height = Math.max(1, fit.height);
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return { width: canvas.width, height: canvas.height, dataUrl: null };
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  const transform = fit.scale !== 1 ? [fit.scale, 0, 0, fit.scale, 0, 0] : undefined;
  await page.render({ canvas, viewport, transform }).promise;
  markWords(canvas, page, scale, passages, side, selected);
  return { width: canvas.width, height: canvas.height, dataUrl: canvas.toDataURL('image/png') };
}
