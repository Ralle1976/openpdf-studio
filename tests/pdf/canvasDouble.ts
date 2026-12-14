/**
 * The canvas of the tests, and the pen it draws with.
 *
 * The canvas of the tests is a double with a real buffer of pixels behind it.
 * The pen blends by coverage, the way the pen of a browser does: a box painted
 * at the fraction of a pixel covers that pixel in part, and the page shows
 * through the rest of the pixel — exactly the browser rule the gate measures
 * the box of the redaction against.
 */
import type { PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist';

import type { Rect } from '../../src/core/types';
import { openDocument } from '../engine';
import { pngFromPixels } from './support';

/** The sheet of the pages of the fixture, in points. */
export const PAGE = { width: 595, height: 842 };

/** The dark of the words of the page. */
export const INK = [25, 25, 25];

/** A canvas that holds the pixels it is handed. */
export class PixelCanvas {
  width = 0;
  height = 0;
  buffer = Buffer.alloc(0); // RGB, row-major, opaque
  #context: ContextDouble | null = null;

  getContext(): ContextDouble {
    if (!this.#context) {
      this.buffer = Buffer.alloc(this.width * this.height * 3);
      this.#context = new ContextDouble(this);
    }
    return this.#context;
  }

  toBlob(done: (blob: Blob | null) => void): void {
    // The typings of the browser keep the parts of a blob apart from the
    // bytes of Node, although both speak the same buffer.
    const png = pngFromPixels(this.width, this.height, this.buffer) as unknown as BlobPart;
    done(new Blob([png]));
  }
}

/**
 * The pen of the canvas, with the rule of the browser in it: a pixel counts
 * what the rectangle covers of it, so a pixel half under the rectangle is
 * half the ink of the rectangle over the page. That rule is what the box is
 * measured against.
 */
class ContextDouble {
  fillStyle = '#000000';

  constructor(readonly canvas: PixelCanvas) {}

  fillRect(x: number, y: number, width: number, height: number): void {
    const [red, green, blue] = parseColor(this.fillStyle);
    for (let py = Math.floor(y); py < Math.ceil(y + height); py += 1) {
      for (let px = Math.floor(x); px < Math.ceil(x + width); px += 1) {
        const across = Math.max(0, Math.min(x + width, px + 1) - Math.max(x, px));
        const down = Math.max(0, Math.min(y + height, py + 1) - Math.max(y, py));
        const coverage = Math.min(across, 1) * Math.min(down, 1);
        if (coverage <= 0) continue;
        if (px < 0 || py < 0 || px >= this.canvas.width || py >= this.canvas.height) continue;
        this.blend(px, py, red, green, blue, coverage);
      }
    }
  }

  private blend(
    px: number,
    py: number,
    red: number,
    green: number,
    blue: number,
    coverage: number,
  ): void {
    const at = (py * this.canvas.width + px) * 3;
    const buffer = this.canvas.buffer;
    buffer[at] = Math.round(red * coverage + buffer[at]! * (1 - coverage));
    buffer[at + 1] = Math.round(green * coverage + buffer[at + 1]! * (1 - coverage));
    buffer[at + 2] = Math.round(blue * coverage + buffer[at + 2]! * (1 - coverage));
  }
}

/** The three colours a fill style of the canvas names. */
function parseColor(hex: string): [number, number, number] {
  const body = hex.replace('#', '');
  return [
    parseInt(body.slice(0, 2), 16),
    parseInt(body.slice(2, 4), 16),
    parseInt(body.slice(4, 6), 16),
  ];
}

/** The fill style that speaks a tone of the page as the canvas speaks it. */
export function hexOf(tone: readonly number[]): string {
  return `#${tone.map((part) => part.toString(16).padStart(2, '0')).join('')}`;
}

/**
 * The paper of the page and its ink, painted on the canvas at whole pixels:
 * the paper white, the words dark. The words stand where the page shows them,
 * so the ink of a line is painted outwards to the whole pixels it covers —
 * a line of the page is never pale at its own edge.
 */
export function paintPaperAndInk(
  canvas: PixelCanvas,
  viewport: { convertToViewportPoint: (x: number, y: number) => number[] },
  rects: readonly { rect: Rect; tone: readonly number[] }[],
): void {
  const context = canvas.getContext();
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  for (const { rect, tone } of rects) {
    context.fillStyle = hexOf(tone);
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
    context.fillRect(left, top, Math.ceil(Math.max(...xs)) - left, Math.ceil(Math.max(...ys)) - top);
  }
}

/**
 * A viewer that hands out the page with the geometry of the real engine, and
 * a render that paints the paper and the ink of the page onto the canvas the
 * export hands it. The boxes are not painted here: painting them is the work
 * the gate measures.
 */
export async function viewerOf(
  bytes: Uint8Array,
  rects: readonly { rect: Rect; tone: readonly number[] }[],
): Promise<PDFDocumentProxy> {
  const real = await openDocument(bytes);
  return {
    getPage: async (number: number) => {
      const source = await real.getPage(number);
      return {
        getViewport: (params: { scale: number; rotation: number }) => source.getViewport(params),
        render: ({
          canvas,
          viewport,
        }: {
          canvas: PixelCanvas;
          viewport: { convertToViewportPoint: (x: number, y: number) => number[] };
        }) => {
          paintPaperAndInk(canvas, viewport, rects);
          return { promise: Promise.resolve() };
        },
      } as unknown as PDFPageProxy;
    },
  } as unknown as PDFDocumentProxy;
}

/**
 * The viewport of the second page of the fixture, as the real engine hands it
 * over: the turns of the gate are measured with the matrix of the reader.
 *
 * The scale is the one the raster renders at — `RASTER_SCALE` of
 * src/pdf/raster.ts — so a sample names the pixel the picture carries.
 */
export async function viewportOf(
  bytes: Uint8Array,
  rotation: number,
): Promise<{ convertToViewportPoint: (x: number, y: number) => number[] }> {
  const real = await openDocument(bytes);
  const page = await real.getPage(2);
  return page.getViewport({ scale: 2, rotation });
}
