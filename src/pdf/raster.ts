/**
 * Rendering a page into pixels.
 *
 * A redaction that only paints a black box over the text is a hiding place,
 * not a redaction: the text is still in the file and can be read again. So a
 * redacted page is rendered to an image with the boxes painted into it, and
 * the image replaces the page content in the exported file. What is left is a
 * picture — there is no text underneath it any more.
 *
 * The same rendering writes the pages of a compressed export: a page that is
 * written as a picture at a lower resolution weighs less than the words it
 * carries.
 */
import type { PDFDocumentProxy } from 'pdfjs-dist';

import type { PageRaster, PixelRect, Rect } from '../core/types';
import { fitCanvas } from './canvasBudget';

/** The resolution of a rendered page, in pixels per point. */
const RASTER_SCALE = 2;

/** How a rendered page is written. */
export interface RasterOptions {
  /** The resolution of the page, in dots per inch. */
  dpi?: number;
  /** How the picture is encoded. */
  format?: 'png' | 'jpeg';
  /** The quality of a JPEG, 0..1. */
  quality?: number;
  /** Cancels the PDF.js render task as well as the proof that asked for it. */
  signal?: AbortSignal;
}

/**
 * Renders one page and paints the redaction boxes over it.
 *
 * The rotation of the page is baked into the image, so the image carries the
 * sheet as a reader sees it. The size handed back is that sheet in points,
 * whatever the pixels are: a page too large for a canvas is rendered with
 * fewer pixels, in the same proportions.
 */
export async function rasterizePage(
  viewer: PDFDocumentProxy,
  sourceIndex: number,
  rotation: number,
  redactions: readonly Rect[],
  options?: RasterOptions,
): Promise<PageRaster> {
  const page = await viewer.getPage(sourceIndex + 1);
  const sheet = page.getViewport({ scale: 1, rotation });
  const format = options?.format ?? 'png';
  const scale = options?.dpi ? options.dpi / 72 : RASTER_SCALE;
  const pixels = fitCanvas(sheet.width, sheet.height, scale);
  const viewport = page.getViewport({ scale: pixels.scale, rotation });
  const canvas = document.createElement('canvas');
  canvas.width = pixels.width;
  canvas.height = pixels.height;

  // A JPEG has no transparent pixels: what is not painted becomes black. The
  // paper of the page is white, so the sheet is painted white before it is
  // rendered onto it.
  const context = canvas.getContext('2d');
  if (context && format === 'jpeg') {
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, canvas.width, canvas.height);
  }

  const render = page.render({ canvas, viewport });
  const pulled = () => render.cancel();
  options?.signal?.addEventListener('abort', pulled, { once: true });
  try {
    await render.promise;
  } catch (error) {
    if (options?.signal?.aborted) throw new DOMException('The export was cancelled.', 'AbortError');
    throw error;
  } finally {
    options?.signal?.removeEventListener('abort', pulled);
  }
  if (options?.signal?.aborted) throw new DOMException('The export was cancelled.', 'AbortError');

  const painted = context ? paintRedactions(context, viewport, redactions) : [];

  const blob = await new Promise<Blob | null>((resolve) => {
    canvas.toBlob(resolve, format === 'jpeg' ? 'image/jpeg' : 'image/png', options?.quality);
  });
  if (!blob) throw new Error('The page could not be rendered.');

  const bytes = new Uint8Array(await blob.arrayBuffer());

  return {
    bytes,
    format,
    width: sheet.width,
    height: sheet.height,
    pixelWidth: canvas.width,
    pixelHeight: canvas.height,
    scale: pixels.scale,
    painted,
  };
}

/**
 * The boxes of a redaction, painted into the picture of a page.
 *
 * A rectangle painted at the fraction of a pixel covers its edges only in
 * part — the pen of the canvas blends the ink of the box with the page it
 * stands over — and the page shows through the rest of the pixel, readable
 * again under contrast. The sides of the box step out to the pixels they
 * touch: the ink of the box is the ink of whole pixels, and nothing under it
 * shows through.
 *
 * The rectangles that were painted, in the pixels of the picture, are handed
 * back — the proof of the pixels reads exactly the places the pen painted,
 * not the places it was asked for.
 */
export function paintRedactions(
  context: CanvasRenderingContext2D,
  viewport: { convertToViewportPoint: (x: number, y: number) => number[] },
  redactions: readonly Rect[],
): PixelRect[] {
  const painted: PixelRect[] = [];
  context.fillStyle = '#000000';
  for (const rect of redactions) {
    const corners = [
      { x: rect.x, y: rect.y },
      { x: rect.x + rect.width, y: rect.y },
      { x: rect.x + rect.width, y: rect.y + rect.height },
      { x: rect.x, y: rect.y + rect.height },
    ].map((corner) => viewport.convertToViewportPoint(corner.x, corner.y));

    const xs = corners.map((corner) => corner[0]!);
    const ys = corners.map((corner) => corner[1]!);
    const left = Math.floor(Math.min(...xs));
    const top = Math.floor(Math.min(...ys));
    const width = Math.ceil(Math.max(...xs)) - left;
    const height = Math.ceil(Math.max(...ys)) - top;
    context.fillRect(left, top, width, height);
    painted.push({ x: left, y: top, width, height });
  }
  return painted;
}
