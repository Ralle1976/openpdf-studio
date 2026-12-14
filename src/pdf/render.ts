/**
 * render.ts — the pdf.js side of the workbench.
 *
 * Everything in here is an adapter: it turns a PDF into pixels and into text
 * geometry. It knows nothing about the document model, and the document model
 * knows nothing about canvases.
 */
import { GlobalWorkerOptions, getDocument, PasswordResponses } from 'pdfjs-dist';
import type { PDFDocumentProxy, PDFPageProxy, PageViewport, RenderTask } from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

import { PdfError } from './document';
import type { TextSpan } from '../core/types';
import { fitCanvas } from './canvasBudget';

GlobalWorkerOptions.workerSrc = workerUrl;

/**
 * The metrics of the 14 standard fonts.
 *
 * pdf.js reads them from a directory next to the application; the dev server
 * and the build both put them there.
 */
const STANDARD_FONT_DATA_URL = `${import.meta.env.BASE_URL}standard_fonts/`;

/** Device pixel ratio is capped so a 4K display cannot blow up the memory budget. */
const MAX_DPR = 2;

export async function openViewer(bytes: Uint8Array, password?: string): Promise<PDFDocumentProxy> {
  // pdf.js takes ownership of the buffer, so hand it a private copy. A sealed
  // file is opened with the password the user gave; one that asks and gets
  // none answers with the reasons of its library, and those are turned into
  // the words of the workbench here.
  const task = getDocument({
    data: bytes.slice(),
    password,
    standardFontDataUrl: STANDARD_FONT_DATA_URL,
  });
  try {
    return await task.promise;
  } catch (error) {
    if (error instanceof Error && error.name === 'PasswordException') {
      const code = (error as { code?: number }).code;
      if (code === PasswordResponses.INCORRECT_PASSWORD) {
        throw new PdfError('password-wrong', 'This password does not open the PDF.');
      }
      if (code === PasswordResponses.NEED_PASSWORD) {
        throw new PdfError(
          'password-required',
          'This PDF is encrypted and needs a password before it can be opened.',
        );
      }
    }
    throw error;
  }
}

export function pageViewport(page: PDFPageProxy, scale: number, rotation: number): PageViewport {
  return page.getViewport({ scale, rotation });
}

/**
 * Paints one page onto a canvas. The canvas is resized to the viewport size
 * multiplied by the device pixel ratio (capped at 2x).
 *
 * A page too large for a canvas gets fewer pixels, in its own proportions,
 * and is stretched to its frame: a browser draws nothing at all once a canvas
 * is beyond what it can hold.
 *
 * A page may only be painted once at a time, so a render that is still running
 * is cancelled before the next one starts. The task is returned, because the
 * caller has to cancel it when the page changes.
 */
export function paintPage(
  page: PDFPageProxy,
  canvas: HTMLCanvasElement,
  viewport: PageViewport,
  previous?: RenderTask | null,
): RenderTask | null {
  previous?.cancel();

  const dpr = Math.min(window.devicePixelRatio || 1, MAX_DPR);
  const context = canvas.getContext('2d');
  if (!context) return null;

  // A page too large for a canvas is painted smaller and stretched to its frame.
  const pixels = fitCanvas(viewport.width, viewport.height, dpr);
  canvas.width = pixels.width;
  canvas.height = pixels.height;
  canvas.style.width = `${viewport.width}px`;
  canvas.style.height = `${viewport.height}px`;

  const transform = pixels.scale !== 1 ? [pixels.scale, 0, 0, pixels.scale, 0, 0] : undefined;
  return page.render({ canvas, viewport, transform });
}

/**
 * The scale that brings a page down to `width` CSS pixels, as it stands turned.
 *
 * Thumbnails use it to fit a page into the rail without hard-coding a scale;
 * a page turned by a reader is measured in its turned shape, or its paint
 * would be smaller than its frame.
 */
export function thumbnailScale(page: PDFPageProxy, width: number, rotation: number): number {
  const base = page.getViewport({ scale: 1, rotation });
  return base.width > 0 ? width / base.width : 1;
}

/**
 * Reads the text layer of a page and returns its runs in PDF user space
 * (points, origin bottom-left). pdf.js reports the text matrix in user space,
 * so no viewport round-trip is needed here.
 */
export async function readTextSpans(page: PDFPageProxy): Promise<TextSpan[]> {
  const content = await page.getTextContent();
  const spans: TextSpan[] = [];
  for (const item of content.items) {
    if (!('str' in item)) continue;
    if (!item.str) continue;
    const x = item.transform[4] ?? 0;
    const y = item.transform[5] ?? 0;
    // A run without a place is no hit. Pinned to a corner it would be found
    // by every selection there, and a run of endless width would take the
    // whole line it lies on with it.
    if (![x, y, item.width, item.height].every(Number.isFinite)) continue;

    spans.push({ str: item.str, x, y, width: item.width, height: item.height });
  }
  return spans;
}

/** Converts a point in PDF user space into the viewport's screen space. */
export function toViewportPoint(viewport: PageViewport, x: number, y: number): { x: number; y: number } {
  const point = viewport.convertToViewportPoint(x, y);
  return { x: point[0], y: point[1] };
}

