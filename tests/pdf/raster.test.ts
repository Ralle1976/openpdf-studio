/**
 * The pixels a page is rendered to.
 *
 * A canvas costs four bytes per pixel, and a browser draws nothing at all
 * when a canvas is larger than it can hold: the page stays blank. A page of
 * the usual sizes gets every pixel it asks for; a giant one gets as many as
 * fit, in its own proportions.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist';

import { fitCanvas } from '../../src/pdf/canvasBudget';
import { paintPage } from '../../src/pdf/render';
import { rasterizePage } from '../../src/pdf/raster';

/** 4096 x 4096 pixels: 64 MiB as RGBA. */
const BUDGET = 4096 * 4096;

/** The longest side a canvas has in any browser in use. */
const LONGEST_SIDE = 32767;

/** A canvas that only knows its size. Nothing is drawn on it. */
interface FakeCanvas {
  width: number;
  height: number;
  style: { width: string; height: string };
  getContext: () => unknown;
  toBlob: (done: (blob: Blob | null) => void) => void;
}

function fakeCanvas(): FakeCanvas {
  return {
    width: 0,
    height: 0,
    style: { width: '', height: '' },
    getContext: () => ({}),
    toBlob: (done) => done(new Blob(['png'])),
  };
}

/** What a page was asked to paint: the canvas it was handed and the rest. */
interface Painting {
  canvas: FakeCanvas;
  transform: number[] | undefined;
  paintedAt: number;
}

/**
 * A page of `width` x `height` points that remembers what it was asked to
 * paint. Nothing is drawn.
 */
function fakePage(
  width: number,
  height: number,
): { page: PDFPageProxy; painting: Partial<Painting> } {
  const painting: Partial<Painting> = {};
  const page = {
    getViewport: ({ scale }: { scale: number }) => ({
      width: width * scale,
      height: height * scale,
      convertToViewportPoint: (x: number, y: number): number[] => [x * scale, (height - y) * scale],
    }),
    render: ({
      canvas,
      viewport,
      transform,
    }: {
      canvas: FakeCanvas;
      viewport: { width: number };
      transform?: number[];
    }) => {
      painting.canvas = canvas;
      painting.transform = transform;
      painting.paintedAt = viewport.width / width;
      return { promise: Promise.resolve() };
    },
  };
  return { page: page as unknown as PDFPageProxy, painting };
}

describe('the pixels a page is rendered to', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('AT-B09 gives a page of the usual sizes every pixel it asks for', () => {
    // A4 and Letter at the resolution a redaction is rendered at.
    expect(fitCanvas(595.28, 841.89, 2)).toEqual({ width: 1190, height: 1683, scale: 2 });
    expect(fitCanvas(612, 792, 2)).toEqual({ width: 1224, height: 1584, scale: 2 });

    // Twice that, for a page zoomed in far.
    expect(fitCanvas(595.28, 841.89, 4).scale).toBe(4);
  });

  it('AT-B09 shrinks a page that is too large into the budget and keeps its proportions', () => {
    // 200000 x 100000 pixels are asked for.
    const wide = fitCanvas(100000, 50000, 2);
    expect(wide.width * wide.height).toBeLessThanOrEqual(BUDGET);
    expect(wide.width / wide.height).toBeCloseTo(2, 2);
    expect(wide.scale).toBeGreaterThan(0);
    expect(wide.scale).toBeLessThan(2);

    // The widest page the format allows.
    const poster = fitCanvas(14400, 14400, 2);
    expect(poster.width * poster.height).toBeLessThanOrEqual(BUDGET);
    expect(poster.width / poster.height).toBeCloseTo(1, 3);

    // A strip is bound by the longest side alone.
    const strip = fitCanvas(100000, 10, 2);
    expect(strip.width).toBeLessThanOrEqual(LONGEST_SIDE);
    expect(strip.width * strip.height).toBeLessThanOrEqual(BUDGET);
  });

  it('AT-B09 never hands out a canvas without pixels', () => {
    // A page without a size, one smaller than a pixel, sizes that are no number.
    const sizes: (readonly [number, number])[] = [
      [0, 0],
      [0.4, 0.4],
      [Number.NaN, 842],
      [Number.POSITIVE_INFINITY, 842],
    ];
    for (const [width, height] of sizes) {
      const size = fitCanvas(width, height, 2);
      expect(size.width).toBeGreaterThanOrEqual(1);
      expect(size.height).toBeGreaterThanOrEqual(1);
      expect(Number.isFinite(size.width) && Number.isFinite(size.height)).toBe(true);
    }
  });

  it('AT-B09 renders a page of the usual size at the resolution of a redaction', async () => {
    vi.stubGlobal('document', { createElement: fakeCanvas });
    const { page, painting } = fakePage(595.28, 841.89);

    const raster = await rasterizePage({ getPage: async () => page } as unknown as PDFDocumentProxy, 0, 0, []);

    expect(painting.canvas).toMatchObject({ width: 1190, height: 1683 });
    expect(painting.paintedAt).toBe(2);
    // The size handed on is the page in points.
    expect(raster).toMatchObject({ width: 595.28, height: 841.89 });
  });

  it('AT-B09 renders a giant page into a canvas the browser can hold', async () => {
    vi.stubGlobal('document', { createElement: fakeCanvas });
    const { page, painting } = fakePage(100000, 50000);

    const raster = await rasterizePage({ getPage: async () => page } as unknown as PDFDocumentProxy, 0, 90, []);

    const canvas = painting.canvas!;
    expect(canvas.width * canvas.height).toBeLessThanOrEqual(BUDGET);
    expect(canvas.width / canvas.height).toBeCloseTo(2, 2);
    expect(painting.paintedAt).toBeLessThan(2);
    // The page keeps its size whatever the pixels are.
    expect(raster).toMatchObject({ width: 100000, height: 50000 });
  });

  it('AT-B09 paints a page of the usual size as sharp as the display', () => {
    vi.stubGlobal('window', { devicePixelRatio: 2 });
    const canvas = fakeCanvas();
    const { page, painting } = fakePage(612, 792);

    paintPage(page, canvas as unknown as HTMLCanvasElement, page.getViewport({ scale: 1 }), null);

    expect(canvas).toMatchObject({ width: 1224, height: 1584, style: { width: '612px', height: '792px' } });
    expect(painting.transform).toEqual([2, 0, 0, 2, 0, 0]);
  });

  it('AT-B09 paints a giant page into a canvas the browser can hold', () => {
    vi.stubGlobal('window', { devicePixelRatio: 2 });
    const canvas = fakeCanvas();
    const { page, painting } = fakePage(100000, 100000);

    paintPage(page, canvas as unknown as HTMLCanvasElement, page.getViewport({ scale: 1 }), null);

    expect(canvas.width * canvas.height).toBeLessThanOrEqual(BUDGET);
    // The canvas is stretched to the frame the page lies in.
    expect(canvas.style).toEqual({ width: '100000px', height: '100000px' });
    const scale = painting.transform?.[0];
    // Whole pixels, so the canvas is a fraction of a pixel narrower.
    expect(scale).toBeCloseTo(canvas.width / 100000, 3);
  });
});
