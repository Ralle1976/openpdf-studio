/**
 * The compact export, read out of the bytes that were written.
 *
 * A preset that keeps the words writes every picture the pages carry again,
 * smaller, and the page stays a page: the words of it are read back from the
 * written file (AT-P2-A03). Two pages that name one picture carry it once,
 * and both still draw it (AT-P2-A06). A source whose header is 1.4 is written
 * with the objects and cross-references of the writer of today, and every
 * reader opens it (AT-P2-A08).
 */
import { deflateSync } from 'node:zlib';
import {
  PDFDict,
  PDFDocument,
  PDFName,
  PDFRawStream,
  PDFStream,
  StandardFonts,
} from '@cantoo/pdf-lib';
import { describe, expect, it } from 'vitest';

import type { PictureOfImage } from '../../src/pdf/compressImages';
import { exportPdf } from '../../src/pdf/export';
import { loadPdf } from '../../src/pdf/document';
import { openDocument } from '../engine';
import { TINY_JPEG } from '../fixtures';
import { exportPage, makeBurn, pageText, streamContent } from './support';

/** Noise no writer of files can fold: the plain bytes stand for a picture. */
function noise(samples: number): Buffer {
  const bytes = Buffer.alloc(samples);
  let seed = 0x2f6e2b1;
  for (let index = 0; index < samples; index += 1) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    bytes[index] = (seed >>> 24) & 0xff;
  }
  return bytes;
}

/** A document whose pages each draw a picture of noise and a word of their own. */
async function pagesWithPictures(count: number, save: Parameters<PDFDocument['save']>[0] = {}): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const helv = await doc.embedFont(StandardFonts.Helvetica);
  const context = doc.context;
  for (let index = 0; index < count; index += 1) {
    const picture = PDFRawStream.of(
      context.obj({
        Type: 'XObject',
        Subtype: 'Image',
        Width: 300,
        Height: 200,
        ColorSpace: 'DeviceRGB',
        BitsPerComponent: 8,
        Filter: 'FlateDecode',
      }),
      deflateSync(noise(300 * 200 * 3)),
    );
    const page = doc.addPage([595, 842]);
    const resources = page.node.Resources()!;
    resources.set(PDFName.of('Font'), context.obj({ F1: helv.ref }));
    resources.set(PDFName.of('XObject'), context.obj({ Im0: context.register(picture) }));
    page.node.set(
      PDFName.of('Contents'),
      context.stream(
        `BT /F1 12 Tf 1 0 0 1 72 700 Tm (PAGE ${index} STANDS.) Tj ET ` +
          'q 200 0 0 150 72 200 cm /Im0 Do Q\n',
      ),
    );
  }
  return doc.save(save);
}

/** A document whose pages name one picture together, in one table of their own. */
async function pagesOfOnePicture(count: number): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const helv = await doc.embedFont(StandardFonts.Helvetica);
  const context = doc.context;
  const picture = PDFRawStream.of(
    context.obj({
      Type: 'XObject',
      Subtype: 'Image',
      Width: 300,
      Height: 200,
      ColorSpace: 'DeviceRGB',
      BitsPerComponent: 8,
      Filter: 'FlateDecode',
    }),
    deflateSync(noise(300 * 200 * 3)),
  );
  const table = context.obj({ Im0: context.register(picture) });
  const tableRef = context.register(table);
  for (let index = 0; index < count; index += 1) {
    const page = doc.addPage([595, 842]);
    const resources = page.node.Resources()!;
    resources.set(PDFName.of('Font'), context.obj({ F1: helv.ref }));
    resources.set(PDFName.of('XObject'), tableRef);
    page.node.set(
      PDFName.of('Contents'),
      context.stream(
        `BT /F1 12 Tf 1 0 0 1 72 700 Tm (PAGE ${index} STANDS.) Tj ET ` +
          'q 200 0 0 150 72 200 cm /Im0 Do Q\n',
      ),
    );
  }
  return doc.save();
}

/** The writer of the tests: every picture comes back as the tiny JPEG. */
const shrinkingStub: PictureOfImage = async (_bytes, _mime, _width, _height, targetWidth, targetHeight) => ({
  bytes: TINY_JPEG,
  width: targetWidth,
  height: targetHeight,
});

/** The pages of an export of the whole document. */
const everyPage = (count: number): Parameters<typeof exportPdf>[1] =>
  Array.from({ length: count }, (_none, index) => exportPage('a', index));

/** The bytes of the picture Im0 that a page of a written file names. */
function pictureBytes(doc: PDFDocument, pageIndex: number): number {
  const page = doc.getPages()[pageIndex]!;
  const xobjects = page.node.Resources()!.lookup(PDFName.of('XObject'), PDFDict);
  const stream = xobjects.lookup(PDFName.of('Im0'), PDFStream);
  return stream.getContents().length;
}

describe('the compact export keeps the words and folds the pictures', () => {
  it('AT-P2-A03 keeps every word and writes every picture smaller than the one it replaced', async () => {
    const count = 3;
    const source = await loadPdf(await pagesWithPictures(count));
    const kept = await exportPdf([{ docId: 'a', document: source }], everyPage(count), {
      compressImages: { dpi: 72, quality: 0.7, pictureOfImage: shrinkingStub },
    });
    const off = await exportPdf([{ docId: 'a', document: source }], everyPage(count));
    expect(kept.bytes.length).toBeLessThan(off.bytes.length);

    // Every word of every page is readable by the engine of pdf.js.
    const viewer = await openDocument(kept.bytes);
    try {
      for (let index = 0; index < count; index += 1) {
        const page = await viewer.getPage(index + 1);
        const content = await page.getTextContent();
        const words = (content.items as { str: string }[]).map((item) => item.str).join('');
        expect(words).toContain(`PAGE ${index} STANDS.`);
      }
    } finally {
      await viewer.loadingTask.destroy();
    }

    // Every picture the file wrote is smaller than the one it replaced.
    const written = await PDFDocument.load(kept.bytes);
    for (let index = 0; index < count; index += 1) {
      expect(pictureBytes(written, index)).toBeLessThan(pictureBytes(source, index));
    }
  });

  it('AT-P2-A06 carries the picture two pages name once, and both still draw it', async () => {
    const count = 2;
    const source = await loadPdf(await pagesOfOnePicture(count));
    const kept = await exportPdf([{ docId: 'a', document: source }], everyPage(count), {
      compressImages: { dpi: 72, quality: 0.7, pictureOfImage: shrinkingStub },
    });
    const written = await PDFDocument.load(kept.bytes);
    const pictures = [...written.context.enumerateIndirectObjects()].filter(
      ([, object]) =>
        object instanceof PDFRawStream &&
        object.dict.lookupMaybe(PDFName.of('Subtype'), PDFName)?.asString() === '/Image',
    );
    expect(pictures).toHaveLength(1);
    expect(pictureBytes(written, 0)).toBeLessThan(pictureBytes(source, 0));
    expect(pictureBytes(written, 1)).toBeLessThan(pictureBytes(source, 1));
    // "Both pages still draw it" is read where it is drawn: the content
    // stream of every page names the picture and asks for it (`/Im0 Do`).
    for (const page of written.getPages()) {
      expect(streamContent(page.node.Contents() as PDFStream)).toContain('/Im0 Do');
    }
  });

  it('AT-P2-A06 carries the page the rail copies twice once in its picture, and keeps the two sheets apart', async () => {
    // One source page, two slots of the rail: the deep objects the page
    // names are carried once in the written file, and the ink of one slot
    // stands on its own sheet — the twin draws no word of the first.
    const source = await loadPdf(await pagesOfOnePicture(1));
    const { bytes } = await exportPdf(
      [{ docId: 'a', document: source }],
      [
        exportPage('a', 0, 0, [], [makeBurn({ id: 'burn-first', text: 'FIRSTSHEET' })]),
        exportPage('a', 0, 0, [], [makeBurn({ id: 'burn-second', text: 'SECONDSHEET' })]),
      ],
    );
    const written = await PDFDocument.load(bytes);
    const pictures = [...written.context.enumerateIndirectObjects()].filter(
      ([, object]) =>
        object instanceof PDFRawStream &&
        object.dict.lookupMaybe(PDFName.of('Subtype'), PDFName)?.asString() === '/Image',
    );
    expect(pictures).toHaveLength(1);
    expect(written.getPageCount()).toBe(2);
    expect(pageText(written, 0)).toContain('FIRSTSHEET');
    expect(pageText(written, 1)).toContain('SECONDSHEET');
    expect(pageText(written, 0)).not.toContain('SECONDSHEET');
    expect(pageText(written, 1)).not.toContain('FIRSTSHEET');
  });

  it('AT-P2-A08 writes a source whose header is 1.4 with object and cross-reference streams, and every reader opens it', async () => {
    // A source that is a 1.4 file through and through: its body carries
    // neither an object stream nor a cross-reference stream — the shapes a
    // writer of that year wrote — and its header says 1.4. The export of it
    // writes /ObjStm and /Type /XRef anyway, and every reader opens it.
    const old = new Uint8Array(await pagesWithPictures(1, { useObjectStreams: false }));
    const before = new TextDecoder('latin1').decode(old);
    expect(before).not.toContain('/ObjStm');
    expect(before).not.toContain('/XRef');
    old.set(new TextEncoder().encode('%PDF-1.4'), 0);
    const source = await loadPdf(old);
    const { bytes } = await exportPdf([{ docId: 'a', document: source }], everyPage(1));
    const text = new TextDecoder('latin1').decode(bytes);
    expect(text).toContain('/ObjStm');
    expect(text).toContain('/XRef');
    await expect(loadPdf(bytes)).resolves.toBeTruthy();
    await expect(PDFDocument.load(bytes)).resolves.toBeTruthy();
    const viewer = await openDocument(bytes);
    expect(viewer.numPages).toBe(1);
    await viewer.loadingTask.destroy();
  });

  it('never replaces a FlateDecode image when the JPEG encode is larger than the stored compressed stream', async () => {
    const doc = await PDFDocument.create();
    const helv = await doc.embedFont(StandardFonts.Helvetica);
    // Tiny solid Flate stream compresses to ~45 bytes while a 200x200 JPEG mock is 5000 bytes.
    const solid = deflateSync(Buffer.alloc(200 * 200 * 3, 255));
    const imageStream = PDFRawStream.of(
      doc.context.obj({
        Type: 'XObject',
        Subtype: 'Image',
        Width: 200,
        Height: 200,
        ColorSpace: 'DeviceRGB',
        BitsPerComponent: 8,
        Filter: 'FlateDecode',
      }),
      solid,
    );
    const page = doc.addPage([595, 842]);
    page.node.Resources()!.set(PDFName.of('Font'), doc.context.obj({ F1: helv.ref }));
    page.node.Resources()!.set(PDFName.of('XObject'), doc.context.obj({ Im0: doc.context.register(imageStream) }));
    page.node.set(PDFName.of('Contents'), doc.context.stream('BT /F1 12 Tf 72 700 Td (SOLID) Tj ET /Im0 Do'));
    const bytes = await doc.save();

    const largerMock: PictureOfImage = async () => ({
      bytes: new Uint8Array(5000).fill(0xff),
      width: 150,
      height: 150,
    });

    const result = await exportPdf([{ docId: 'a', document: await loadPdf(bytes) }], [exportPage('a', 0)], {
      compressImages: { dpi: 120, quality: 0.72, pictureOfImage: largerMock },
    });

    expect(result.compressionKeptOriginal).toBe(true);
  });
});
