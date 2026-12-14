/**
 * The crop a written page keeps (§4.24).
 *
 * The written file carries the box the user drew as its crop box; the media
 * box and the words under the box stay where they were. A crop is a view of
 * the page, not a redaction: nothing outside the box leaves the file.
 */
import { PDFDocument } from '@cantoo/pdf-lib';
import { describe, expect, it } from 'vitest';

import { displayedSize } from '../../src/core/frame';
import type { ExportPage } from '../../src/core/types';
import { exportPdf } from '../../src/pdf/export';
import { threePages } from '../fixtures';
import { pixelProofOf } from './proofDouble';
import { exportPage, loadDocument, makePng, pageText } from './support';

/** The box the hand draws on the cover, in user space. */
const CROP = { x: 72, y: 120, width: 300, height: 400 };

/** An A4 page whose whole sheet is a picture, so the redaction walk refuses it. */
async function picturePage(): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const page = doc.addPage([595, 842]);
  const image = await doc.embedPng(makePng(16, 16));
  page.drawImage(image, { x: 0, y: 0, width: 595, height: 842 });
  return doc.save();
}

describe('the crop of a written page', () => {
  it('AT-X100 keeps the box the hand drew, and keeps the words of the page', async () => {
    const source = await loadDocument(await threePages());

    const { bytes } = await exportPdf([{ docId: 'a', document: source }], [
      { ...exportPage('a', 0), crop: CROP },
    ]);
    const written = await PDFDocument.load(bytes);
    const page = written.getPage(0);

    expect(page.getCropBox()).toEqual(CROP);
    // The sheet itself is untouched: a reader clips the view, not the page.
    expect(page.getMediaBox()).toEqual({ x: 0, y: 0, width: 595, height: 842 });
    // A crop is no redaction: the covered words are still in the file.
    expect(pageText(written, 0)).toContain('PAGE ONE');
  });

  it('AT-X101 writes the crop of a turned page in the user space of its source', async () => {
    const source = await loadDocument(await threePages());
    const turned: ExportPage = { ...exportPage('a', 0, 90), crop: CROP };

    const { bytes } = await exportPdf([{ docId: 'a', document: source }], [turned]);
    const written = await PDFDocument.load(bytes);
    const page = written.getPage(0);

    expect(page.getRotation().angle).toBe(90);
    expect(page.getCropBox()).toEqual(CROP);
    // The sheet the reader shows is the crop, turned by the page.
    expect(displayedSize(CROP, 90)).toEqual({ width: 400, height: 300 });
  });

  it('AT-X102 writes the crop of a page that is written as its picture', async () => {
    const source = await loadDocument(await picturePage());
    const redaction = {
      id: 'burn-redaction',
      kind: 'redaction' as const,
      pageId: 'page-0',
      rect: { x: 40, y: 600, width: 400, height: 80 },
      text: '',
      color: '#000000',
      fontSize: 12,
      opacity: 1,
      angle: 0,
      strokes: [],
      author: 'Studio',
    };
    // The picture carries the sheet as a reader sees a turned page: 842 × 595.
    const painted = { x: 40, y: 600, width: 400, height: 80 };
    const picture = {
      bytes: makePng(842, 595),
      format: 'png' as const,
      width: 842,
      height: 595,
      pixelWidth: 842,
      pixelHeight: 595,
      scale: 1,
      painted: [painted],
    };

    const { bytes } = await exportPdf(
      [{ docId: 'a', document: source }],
      [{ ...exportPage('a', 0, 90), burns: [redaction], crop: CROP }],
      { pictureOfPage: () => Promise.resolve(picture), pixelProof: pixelProofOf(painted) },
    );
    const written = await PDFDocument.load(bytes);
    const page = written.getPage(0);

    // The rectangle travels through the turn of the source into the frame of
    // the fresh page: x 120, y 223, 400 × 300.
    expect(page.getCropBox()).toEqual({ x: 120, y: 223, width: 400, height: 300 });
    expect(page.getMediaBox()).toEqual({ x: 0, y: 0, width: 842, height: 595 });
    expect(page.getRotation().angle).toBe(0);
  });

  it('AT-X100 writes no crop for a box that is no crop of the sheet', async () => {
    const source = await loadDocument(await threePages());

    const { bytes } = await exportPdf([{ docId: 'a', document: source }], [
      { ...exportPage('a', 0), crop: { x: 0, y: 0, width: 595, height: 842 } },
      { ...exportPage('a', 1), crop: { x: -500, y: 0, width: 50, height: 50 } },
    ]);
    const written = await PDFDocument.load(bytes);

    expect(written.getPage(0).getCropBox()).toEqual({ x: 0, y: 0, width: 595, height: 842 });
    expect(written.getPage(1).getCropBox()).toEqual({ x: 0, y: 0, width: 595, height: 842 });
  });
});
