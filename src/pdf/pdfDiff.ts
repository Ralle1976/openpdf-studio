import type { PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist';

import { comparePdfText } from '../core/pdfDiff';
import type { PdfDiffReport, PdfTextDiffItem } from '../core/pdfDiff';
import { fitCanvas } from './canvasBudget';
import { pageText } from './textIndex';

export interface RenderedPageDiff {
  width: number;
  height: number;
  leftDataUrl: string | null;
  rightDataUrl: string | null;
  overlayDataUrl: string | null;
  changedPixels: number;
  changedPercent: number;
}

export async function comparePdfDocuments(
  leftViewer: PDFDocumentProxy,
  leftPageCount: number,
  rightViewer: PDFDocumentProxy,
  rightPageCount: number,
): Promise<PdfDiffReport> {
  const [leftText, rightText] = await Promise.all([
    pageText(leftViewer, leftPageCount),
    pageText(rightViewer, rightPageCount),
  ]);
  return comparePdfText(
    leftText.map((spans, pageIndex) => ({ pageIndex, spans })),
    rightText.map((spans, pageIndex) => ({ pageIndex, spans })),
  );
}

async function renderToCanvas(
  page: PDFPageProxy | null,
  scale: number,
): Promise<{ canvas: HTMLCanvasElement; width: number; height: number } | null> {
  if (!page) return null;
  const viewport = page.getViewport({ scale });
  const fit = fitCanvas(viewport.width, viewport.height, 1);
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, fit.width);
  canvas.height = Math.max(1, fit.height);
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  const transform = fit.scale !== 1 ? [fit.scale, 0, 0, fit.scale, 0, 0] : undefined;
  await page.render({ canvas, viewport, transform }).promise;
  return { canvas, width: canvas.width, height: canvas.height };
}

function drawDiffHighlights(
  canvas: HTMLCanvasElement,
  page: PDFPageProxy,
  scale: number,
  items: readonly PdfTextDiffItem[],
  side: 'left' | 'right',
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx || items.length === 0) return;
  const viewport = page.getViewport({ scale });
  const sx = canvas.width / Math.max(1, viewport.width);
  const sy = canvas.height / Math.max(1, viewport.height);

  for (const item of items) {
    const rect = side === 'left' ? item.leftRect : item.rightRect;
    if (!rect) continue;
    const [x0 = 0, y0 = 0] = viewport.convertToViewportPoint(rect.x, rect.y);
    const [x1 = 0, y1 = 0] = viewport.convertToViewportPoint(rect.x + rect.width, rect.y + rect.height);
    const left = Math.min(x0, x1) * sx - 2;
    const top = Math.min(y0, y1) * sy - 1;
    const width = Math.abs(x1 - x0) * sx + 4;
    const height = Math.abs(y1 - y0) * sy + 2;

    const isRemoved = item.kind === 'removed' || (item.kind === 'changed' && side === 'left');
    ctx.fillStyle = isRemoved ? 'rgba(220, 38, 38, 0.22)' : 'rgba(15, 156, 142, 0.24)';
    ctx.strokeStyle = isRemoved ? 'rgba(220, 38, 38, 0.85)' : 'rgba(15, 156, 142, 0.9)';
    ctx.lineWidth = 1.5;
    ctx.fillRect(left, top, width, height);
    ctx.strokeRect(left, top, width, height);
  }
}

/**
 * Renders side-by-side annotated canvases and a pixel-diff overlay highlighting
 * removed pixels in crimson and added pixels in teal/emerald.
 */
export async function renderPageVisualDiff(
  leftViewer: PDFDocumentProxy,
  leftPageCount: number,
  rightViewer: PDFDocumentProxy,
  rightPageCount: number,
  pageIndex: number,
  items: readonly PdfTextDiffItem[],
  scale = 1.15,
): Promise<RenderedPageDiff> {
  const [leftPage, rightPage] = await Promise.all([
    pageIndex < leftPageCount ? leftViewer.getPage(pageIndex + 1) : Promise.resolve(null),
    pageIndex < rightPageCount ? rightViewer.getPage(pageIndex + 1) : Promise.resolve(null),
  ]);

  const [leftRender, rightRender] = await Promise.all([
    renderToCanvas(leftPage, scale),
    renderToCanvas(rightPage, scale),
  ]);

  const width = Math.max(leftRender?.width ?? 0, rightRender?.width ?? 0, 1);
  const height = Math.max(leftRender?.height ?? 0, rightRender?.height ?? 0, 1);

  const overlay = document.createElement('canvas');
  overlay.width = width;
  overlay.height = height;
  const oCtx = overlay.getContext('2d');
  let changedPixels = 0;

  if (oCtx) {
    const empty = new Uint8ClampedArray(width * height * 4).fill(255);
    const lData = leftRender
      ? leftRender.canvas.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, leftRender.width, leftRender.height).data
      : empty;
    const rData = rightRender
      ? rightRender.canvas.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, rightRender.width, rightRender.height).data
      : empty;

    const out = oCtx.createImageData(width, height);
    const lw = leftRender?.width ?? width;
    const lh = leftRender?.height ?? height;
    const rw = rightRender?.width ?? width;
    const rh = rightRender?.height ?? height;

    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const oi = (y * width + x) * 4;
        const lIn = x < lw && y < lh;
        const rIn = x < rw && y < rh;
        const li = (y * lw + x) * 4;
        const ri = (y * rw + x) * 4;
        const lr = lIn ? lData[li]! : 255;
        const lg = lIn ? lData[li + 1]! : 255;
        const lb = lIn ? lData[li + 2]! : 255;
        const rr = rIn ? rData[ri]! : 255;
        const rg = rIn ? rData[ri + 1]! : 255;
        const rb = rIn ? rData[ri + 2]! : 255;

        const delta = Math.abs(lr - rr) + Math.abs(lg - rg) + Math.abs(lb - rb);
        if (delta > 45) {
          changedPixels += 1;
          const leftDarker = lr + lg + lb < rr + rg + rb;
          if (leftDarker) {
            out.data[oi] = 216;
            out.data[oi + 1] = 52;
            out.data[oi + 2] = 58;
            out.data[oi + 3] = 255;
          } else {
            out.data[oi] = 15;
            out.data[oi + 1] = 156;
            out.data[oi + 2] = 142;
            out.data[oi + 3] = 255;
          }
        } else {
          // Neutral softened page ink so diffs jump out clearly.
          const gray = Math.round((lr + lg + lb) / 3);
          const muted = Math.round(255 - (255 - gray) * 0.42);
          out.data[oi] = muted;
          out.data[oi + 1] = muted;
          out.data[oi + 2] = muted;
          out.data[oi + 3] = 255;
        }
      }
    }
    oCtx.putImageData(out, 0, 0);
  }

  const pageItems = items.filter((item) => item.pageIndex === pageIndex);
  if (leftRender && leftPage) drawDiffHighlights(leftRender.canvas, leftPage, scale, pageItems, 'left');
  if (rightRender && rightPage) drawDiffHighlights(rightRender.canvas, rightPage, scale, pageItems, 'right');

  return {
    width,
    height,
    leftDataUrl: leftRender ? leftRender.canvas.toDataURL('image/png') : null,
    rightDataUrl: rightRender ? rightRender.canvas.toDataURL('image/png') : null,
    overlayDataUrl: oCtx ? overlay.toDataURL('image/png') : null,
    changedPixels,
    changedPercent: Math.round((changedPixels / Math.max(1, width * height)) * 1000) / 10,
  };
}
