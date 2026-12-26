import type { PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist';
import { PDFDocument, StandardFonts, degrees, rgb } from '@cantoo/pdf-lib';

import { fitCanvas } from '../canvasBudget';
import { displayedRectToUser } from '../../core/frame';
import type { PageBox } from '../../core/frame';
import { textFrameOf } from '../../core/textFrame';
import type { OcrEngine, OcrEngineFactory, OcrWord } from './engine';
import { tesseractEngineFactory } from './tesseract';

export interface OcrPageResult {
  pageIndex: number;
  /** The size of the picture the page was read from: the page as a reader sees it. */
  width: number;
  height: number;
  text: string;
  /** Words in the frame of the page (`left`, `top` from bottom, `width`, `height`). */
  words: OcrWord[];
  averageConfidence: number;
}

export interface RecognizeOptions {
  signal?: AbortSignal;
  onProgress?: (pageIndex: number, total: number) => void;
  engineFactory?: OcrEngineFactory;
}

function meanConfidence(words: readonly OcrWord[]): number {
  if (words.length === 0) return 0;
  const total = words.reduce((sum, word) => sum + (Number.isFinite(word.confidence) ? word.confidence : 0), 0);
  return Math.round(total / words.length);
}

async function canvasToPngBytes(canvas: HTMLCanvasElement): Promise<Uint8Array> {
  if (typeof canvas.toBlob === 'function') {
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
    if (blob) return new Uint8Array(await blob.arrayBuffer());
  }
  return new Uint8Array(0);
}

/**
 * Renders one PDF page to a capped canvas and runs local same-origin OCR,
 * releasing canvas memory immediately afterwards.
 */
export async function recognizePdfPage(
  page: PDFPageProxy,
  pageIndex: number,
  engine: OcrEngine,
  signal?: AbortSignal,
): Promise<OcrPageResult> {
  if (signal?.aborted) throw new DOMException('OCR cancelled', 'AbortError');
  const baseViewport = page.getViewport({ scale: 1 });
  const viewport = page.getViewport({ scale: 2 });
  const fit = fitCanvas(viewport.width, viewport.height, 1);

  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, fit.width);
  canvas.height = Math.max(1, fit.height);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable for OCR.');

  try {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    const transform = fit.scale !== 1 ? [fit.scale, 0, 0, fit.scale, 0, 0] : undefined;
    await page.render({ canvas, viewport, transform }).promise;
    if (signal?.aborted) throw new DOMException('OCR cancelled', 'AbortError');

    const bytes = await canvasToPngBytes(canvas);
    const words = await engine.recognize(
      { bytes, width: canvas.width, height: canvas.height },
      signal,
    );
    const sx = baseViewport.width / Math.max(1, canvas.width);
    const sy = baseViewport.height / Math.max(1, canvas.height);

    // The picture is the page as a reader sees it; the page itself is written
    // in its own frame. The words are carried over, so a page that stands
    // turned or cut keeps its words where they belong.
    const [x0 = 0, y0 = 0, x1 = 0, y1 = 0] = page.view;
    const box: PageBox = { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
    const rotation = page.rotate;

    // Convert pixel bbox into PDF bottom-left coordinates while matching OcrWord shape.
    const mappedWords: OcrWord[] = words.map((word) => {
      const left = word.left * sx;
      const width = Math.max(2, word.width * sx);
      const top = baseViewport.height - word.top * sy;
      const height = Math.max(4, word.height * sy);
      const user = displayedRectToUser(box, rotation, {
        x: left,
        y: top - height,
        width,
        height,
      });
      return {
        text: word.text,
        confidence: word.confidence,
        left: user.x,
        top: user.y + user.height,
        width: user.width,
        height: user.height,
      };
    });

    return {
      pageIndex,
      width: baseViewport.width,
      height: baseViewport.height,
      text: words.map((w) => w.text).join(' ').trim(),
      words: mappedWords,
      averageConfidence: meanConfidence(mappedWords),
    };
  } finally {
    canvas.width = 0;
    canvas.height = 0;
  }
}

/**
 * Runs local client-side OCR across one or more PDF pages using the same-origin
 * Tesseract worker bundle (`/ocr/engine/` + `/ocr/lang/`).
 */
export async function recognizeDocumentPages(
  viewer: PDFDocumentProxy,
  pageIndexes: readonly number[],
  options: RecognizeOptions = {},
): Promise<OcrPageResult[]> {
  const factory = options.engineFactory ?? tesseractEngineFactory;
  const engine = await factory(options.signal);
  const results: OcrPageResult[] = [];

  try {
    for (let i = 0; i < pageIndexes.length; i += 1) {
      if (options.signal?.aborted) throw new DOMException('OCR cancelled', 'AbortError');
      const pageIndex = pageIndexes[i]!;
      options.onProgress?.(i, pageIndexes.length);
      const page = await viewer.getPage(pageIndex + 1);
      results.push(await recognizePdfPage(page, pageIndex, engine, options.signal));
    }
    options.onProgress?.(pageIndexes.length, pageIndexes.length);
  } finally {
    await engine.terminate().catch(() => undefined);
  }

  return results;
}

function winAnsiSafe(input: string): string {
  // Replace unsupported control chars or obscure symbols so StandardFonts never throws.
  return input.replace(/[^\x20-\x7E\xA0-\xFF]/g, '?');
}

/**
 * Produces a searchable PDF copy by embedding an invisible OCR text layer
 * over the scanned pages without altering their visible raster pixels.
 */
export async function createSearchablePdfFromOcr(
  sourceBytes: Uint8Array,
  ocrPages: readonly OcrPageResult[],
): Promise<Uint8Array> {
  const doc = await PDFDocument.load(sourceBytes, { updateMetadata: false });
  const font = await doc.embedFont(StandardFonts.Helvetica);

  for (const ocr of ocrPages) {
    if (ocr.pageIndex < 0 || ocr.pageIndex >= doc.getPageCount()) continue;
    const page = doc.getPage(ocr.pageIndex);
    // A page may stand turned: its words run the way the turn carries them.
    const rotation = page.getRotation().angle;
    for (const word of ocr.words) {
      const text = winAnsiSafe(word.text.trim());
      if (!text) continue;
      const frame = textFrameOf(
        { x: word.left, y: word.top - word.height, width: word.width, height: word.height },
        rotation,
      );
      const size = Math.min(36, Math.max(6, frame.size * 0.85));
      const measured = font.widthOfTextAtSize(text, size);
      const scale = measured > 0 ? Math.min(size, size * (frame.length / measured)) : size;
      page.drawText(text, {
        x: frame.x,
        y: frame.y,
        size: Math.max(5, Math.min(size, scale * 1.15)),
        font,
        color: rgb(0, 0, 0),
        opacity: 0,
        rotate: degrees(frame.angle),
      });
    }
  }

  return doc.save();
}
