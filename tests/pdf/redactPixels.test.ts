/**
 * The pixels of a picture page, read back with a machine.
 *
 * A page the cut cannot follow is written as the picture of the page: the
 * export renders the sheet and paints the boxes into it. The words under the
 * box are proven gone on every path (AT-X70); what no gate read back so far
 * are the pixels under the box of that picture — a box painted at the
 * fraction of a pixel covers its edges only in part, and the page shows
 * through the rest. The gate paints a page of ink, renders it the way the
 * export renders it, and reads the pixels back: every pixel under the box is
 * the ink of the box, and the ink beside the box is the page still.
 */
import {
  PDFDict,
  PDFDocument,
  PDFName,
  PDFNumber,
  PDFRawStream,
  PDFStream,
  StandardFonts,
  decodePDFRawStream,
  rgb,
} from '@cantoo/pdf-lib';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { PageRaster, PixelRect, Rect } from '../../src/core/types';
import { rasterizePage } from '../../src/pdf/raster';
import { exportPages } from '../../src/state/delivery';
import { openDocument } from '../engine';
import { makeDocState, makeOrder } from '../state/fixture';
import { engineReading, pictureOfCrop } from './proofDouble';
import { makeBurn, makePng } from './support';
import { INK, PAGE, PixelCanvas, viewerOf, viewportOf } from './canvasDouble';

// The proof runs over a machine that reads pictures: a box alone reads nothing
// and what surrounds it a control word, so the export is proven without a real
// engine (`proofDouble.ts`).
vi.mock('../../src/pdf/ocr/tesseract', () => ({
  tesseractEngineFactory: () => Promise.resolve(engineReading()),
}));

vi.mock('../../src/pdf/ocr/crop', () => ({
  readPictureOf:
    (raster: PageRaster) =>
    (rect: PixelRect) =>
      Promise.resolve(pictureOfCrop(rect, raster.painted ?? [])),
}));

/**
 * The box that stands over the line of the second page — at the fraction of
 * a point, the way a hand drags it, not on the grid of the pixels.
 */
const BOX = { x: 60.4, y: 745.6, width: 260.2, height: 36.3 };

/** The line beside the box, which has to stay as ink. */
const BESIDE = { x: 365, y: 753, width: 130, height: 14 };

/** The line under the box, which has to be gone as ink. */
const UNDER = { x: 70, y: 752, width: 240, height: 20 };

/** The document the export finds under `document.createElement`. */
function documentOf(canvas: PixelCanvas): { createElement: () => PixelCanvas } {
  return { createElement: () => canvas };
}

/** The pixel of the canvas a point of the page stands on. */
function pixelOf(
  viewport: { convertToViewportPoint: (x: number, y: number) => number[] },
  point: { x: number; y: number },
): { px: number; py: number } {
  const [vx, vy] = viewport.convertToViewportPoint(point.x, point.y);
  return { px: Math.floor(vx!), py: Math.floor(vy!) };
}

/**
 * The places of the box a gate has to answer for: its corners, the middle of
 * its edges, and the ground it covers. The corners and the middle of the
 * edges stand on the border of the box — the pixels a fraction of a point
 * leaves half painted.
 */
function samplesOf(box: Rect): { x: number; y: number }[] {
  return [
    { x: box.x, y: box.y },
    { x: box.x + box.width, y: box.y },
    { x: box.x + box.width, y: box.y + box.height },
    { x: box.x, y: box.y + box.height },
    { x: box.x + box.width / 2, y: box.y },
    { x: box.x + box.width / 2, y: box.y + box.height },
    { x: box.x, y: box.y + box.height / 2 },
    { x: box.x + box.width, y: box.y + box.height / 2 },
    { x: box.x + box.width / 3, y: box.y + box.height / 3 },
    { x: box.x + (2 * box.width) / 3, y: box.y + (2 * box.height) / 3 },
  ];
}

/** A place of the page a step of the box outside it. */
function outsideOf(box: Rect): { x: number; y: number } {
  return { x: box.x - 5, y: box.y + box.height + 5 };
}

/** The colour the canvas holds at a pixel, as the gate reads it. */
function pixelAt(canvas: PixelCanvas, px: number, py: number): number[] {
  const at = (py * canvas.width + px) * 3;
  return [canvas.buffer[at]!, canvas.buffer[at + 1]!, canvas.buffer[at + 2]!];
}

/** The colour a picture of a written file holds at a pixel of its own. */
function imagePixelAt(samples: Uint8Array, width: number, px: number, py: number): number[] {
  const at = (py * width + px) * 3;
  return [samples[at]!, samples[at + 1]!, samples[at + 2]!];
}

/**
 * The samples of the picture a page of a written file carries.
 *
 * The picture of a page is written into the file as an image of plain
 * samples: three colours per pixel, row by row, the top row first — the rows
 * the canvas held when the picture was taken. A page without a picture has
 * no pixels a gate could read, which is an error, not an empty answer.
 */
function pageImagePixels(
  doc: PDFDocument,
  pageIndex: number,
): { width: number; height: number; samples: Uint8Array } {
  const page = doc.getPages()[pageIndex];
  const xobjects = page?.node.Resources()?.lookupMaybe(PDFName.of('XObject'), PDFDict);
  if (!xobjects) throw new Error('the page carries no picture');
  for (const key of xobjects.keys()) {
    // pdf-lib's typings only allow one expected type per lookup, while the
    // picture of a page is a raw stream among the XObjects of the page.
    const stream = xobjects.lookupMaybe(key, PDFStream);
    if (!(stream instanceof PDFRawStream)) continue;
    const subtype = stream.dict.lookupMaybe(PDFName.of('Subtype'), PDFName)?.asString();
    if (subtype !== '/Image') continue;
    return {
      width: stream.dict.lookup(PDFName.of('Width'), PDFNumber).asNumber(),
      height: stream.dict.lookup(PDFName.of('Height'), PDFNumber).asNumber(),
      samples: decodePDFRawStream(stream).decode(),
    };
  }
  throw new Error('the page carries no picture');
}

/**
 * Three pages whose second one carries a line under the box, a line beside
 * it, and a picture drawn over the line — a page the cut cannot follow, so
 * the export writes the picture of it.
 */
async function pagesOf(): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (const label of ['PAGE ONE', 'PAGE TWO', 'PAGE THREE']) {
    const page = doc.addPage([PAGE.width, PAGE.height]);
    page.drawText(label, { x: 72, y: 760, size: 24, font, color: rgb(0.1, 0.1, 0.1) });
    if (label !== 'PAGE TWO') continue;
    page.drawText('KEEP THIS LINE', { x: 365, y: 760, size: 12, font, color: rgb(0.1, 0.1, 0.1) });
    // The picture lies over the line the box stands on: the cut refuses the
    // page, and the export writes the picture of it instead.
    const image = await doc.embedPng(makePng(8, 8));
    page.drawImage(image, { x: 60, y: 745, width: 260, height: 36 });
  }
  return doc.save();
}

describe('the pixels of a picture page', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('AT-X92 measures the ink that stands under the box', async () => {
    const bytes = await pagesOf();
    const canvas = new PixelCanvas();
    vi.stubGlobal('document', documentOf(canvas));
    const viewer = await viewerOf(bytes, [
      { rect: UNDER, tone: INK },
      { rect: BESIDE, tone: INK },
    ]);

    // The control: without a box the ink of the page stands where the box
    // will stand, and the paper stands beside it. A walk that finds ink under
    // the box has found ink, not an empty measure.
    await rasterizePage(viewer, 1, 0, []);
    const viewport = await viewportOf(bytes, 0);
    const under = pixelOf(viewport, { x: UNDER.x + UNDER.width / 2, y: UNDER.y + UNDER.height / 2 });
    expect(pixelAt(canvas, under.px, under.py)).toEqual([...INK]);
    const beside = pixelOf(viewport, { x: BESIDE.x + 30, y: BESIDE.y + 7 });
    expect(pixelAt(canvas, beside.px, beside.py)).toEqual([...INK]);
    const paper = pixelOf(viewport, { x: 30, y: 400 });
    expect(pixelAt(canvas, paper.px, paper.py)).toEqual([255, 255, 255]);
  });

  it('AT-X92 paints the box to its last pixel, at the fraction of a point too', async () => {
    const bytes = await pagesOf();
    const canvas = new PixelCanvas();
    vi.stubGlobal('document', documentOf(canvas));
    const viewer = await viewerOf(bytes, [
      { rect: UNDER, tone: INK },
      { rect: BESIDE, tone: INK },
    ]);

    await rasterizePage(viewer, 1, 0, [BOX]);
    const viewport = await viewportOf(bytes, 0);
    for (const point of samplesOf(BOX)) {
      const { px, py } = pixelOf(viewport, point);
      expect(pixelAt(canvas, px, py)).toEqual([0, 0, 0]);
    }
    const outside = pixelOf(viewport, outsideOf(BOX));
    expect(pixelAt(canvas, outside.px, outside.py)).toEqual([255, 255, 255]);
  });

  it.each([90, 180, 270])('AT-X92 paints the box to its last pixel, in the turn of %s degrees too', async (rotation) => {
    const bytes = await pagesOf();
    const canvas = new PixelCanvas();
    vi.stubGlobal('document', documentOf(canvas));
    const viewer = await viewerOf(bytes, [
      { rect: UNDER, tone: INK },
      { rect: BESIDE, tone: INK },
    ]);

    await rasterizePage(viewer, 1, rotation, [BOX]);
    const viewport = await viewportOf(bytes, rotation);
    for (const point of samplesOf(BOX)) {
      const { px, py } = pixelOf(viewport, point);
      expect(pixelAt(canvas, px, py)).toEqual([0, 0, 0]);
    }
    const outside = pixelOf(viewport, outsideOf(BOX));
    expect(pixelAt(canvas, outside.px, outside.py)).toEqual([255, 255, 255]);
  });

  it('AT-X93 the written file reads the pixels of the picture back', async () => {
    const bytes = await pagesOf();
    const pdf = await PDFDocument.load(bytes);
    const canvas = new PixelCanvas();
    vi.stubGlobal('document', documentOf(canvas));
    const viewer = await viewerOf(bytes, [
      { rect: UNDER, tone: INK },
      { rect: BESIDE, tone: INK },
    ]);
    const order = makeOrder(3);
    order[1] = {
      ...order[1]!,
      burns: [makeBurn({ id: 'burn-red', kind: 'redaction', pageId: 'page-1', rect: BOX })],
    };
    const state = makeDocState({ pdf, viewer, order });

    const written = await exportPages(state);

    // The fresh page of the picture carries the words of no one: every item
    // of its text layer is empty.
    const opened = await openDocument(written.bytes);
    const content = await (await opened.getPage(2)).getTextContent();
    for (const item of content.items as { str: string }[]) {
      expect(item.str.trim()).toBe('');
    }

    // The page the export wrote is the second page: nothing was deleted and
    // nothing was moved. Its picture holds the pixels the canvas held.
    const { width, height, samples } = pageImagePixels(await PDFDocument.load(written.bytes), 1);
    expect(width).toBe(1190);
    expect(height).toBe(1684);

    const viewport = await viewportOf(bytes, 0);
    for (const point of samplesOf(BOX)) {
      const { px, py } = pixelOf(viewport, point);
      expect(imagePixelAt(samples, width, px, py)).toEqual([0, 0, 0]);
    }
    const beside = pixelOf(viewport, { x: BESIDE.x + 30, y: BESIDE.y + 7 });
    expect(imagePixelAt(samples, width, beside.px, beside.py)).toEqual([...INK]);
    const paper = pixelOf(viewport, { x: 30, y: 400 });
    expect(imagePixelAt(samples, width, paper.px, paper.py)).toEqual([255, 255, 255]);
  });
});
