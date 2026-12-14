/**
 * The shrink of the pictures of the pages, and the words that stay.
 *
 * The mode of images writes the pictures a page carries again, smaller, and
 * the page stays a page: its words stay words (AT-X81). The pictures the file
 * refuses to touch stay as they are (AT-X82). The tests build their own
 * documents: a page that draws its words beside pictures of noise, and the
 * file the export wrote, read again.
 */
import { deflateSync } from 'node:zlib';
import {
  PDFArray,
  PDFBool,
  PDFDict,
  PDFDocument,
  PDFName,
  PDFNumber,
  PDFRawStream,
  PDFStream,
  StandardFonts,
} from '@cantoo/pdf-lib';
import { describe, expect, it } from 'vitest';

import type { PictureOfImage } from '../../src/pdf/compressImages';
import { TINY_JPEG } from '../fixtures';
import { exportPdf } from '../../src/pdf/export';
import { exportPage, extractText, pageContent } from './support';

/** What one call of the writer of the pictures was given. */
interface Call {
  mime: string;
  bytes: number;
  width: number;
  height: number;
  targetWidth: number;
  targetHeight: number;
  quality: number;
}

/** The writer of the pictures the suite hands in: it writes the tiny JPEG. */
function recordingStub(calls: Call[]): PictureOfImage {
  return async (bytes, mime, width, height, targetWidth, targetHeight, quality) => {
    calls.push({ mime, bytes: bytes.length, width, height, targetWidth, targetHeight, quality });
    return { bytes: TINY_JPEG, width: 1, height: 1 };
  };
}

/** A writer that never makes a picture smaller: the file leaves it as it is. */
function growingStub(): PictureOfImage {
  return async (bytes, _mime, _width, _height, targetWidth, targetHeight) => ({
    bytes: new Uint8Array(bytes.length + 1),
    width: targetWidth,
    height: targetHeight,
  });
}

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

/** One picture a document of the test carries. */
interface Picture {
  name: string;
  width: number;
  height: number;
  /** The space of colour; DeviceRGB unless a test asks for another. */
  space?: string;
  /** The filter the file names; FlateDecode unless a test asks for another. */
  filter?: string;
  /** A second filter, spoken as an array of two. */
  secondFilter?: string;
  withMask?: boolean;
  withDecode?: boolean;
  withPredictor?: boolean;
  /** The picture stands behind a form box the page draws. */
  viaForm?: boolean;
}

/** A picture of the test, under the name every page of the suite draws. */
function image(width: number, height: number, overrides: Partial<Picture> = {}): Picture {
  return { name: 'Im0', width, height, ...overrides };
}

/**
 * A document whose pages draw words beside pictures, saved and read again so
 * the export sees the streams of a file that was written, not of one a test
 * built in its hand.
 */
async function documentOf(pictures: Picture[], pages = 1): Promise<PDFDocument> {
  const doc = await PDFDocument.create();
  const helv = await doc.embedFont(StandardFonts.Helvetica);
  const context = doc.context;
  // The table of the pictures is an object of the file on its own, so pages
  // that name the same picture name one table, and the file carries it once.
  const xobjects = context.obj({});
  const xobjectsRef = context.register(xobjects);
  for (const picture of pictures) {
    const samples = picture.width * picture.height * (picture.space === 'DeviceGray' ? 1 : 3);
    const stream = PDFRawStream.of(
      context.obj({
        Type: 'XObject',
        Subtype: 'Image',
        Width: picture.width,
        Height: picture.height,
        ColorSpace: picture.space ?? 'DeviceRGB',
        BitsPerComponent: 8,
        Filter: picture.secondFilter
          ? [picture.filter ?? 'FlateDecode', picture.secondFilter]
          : picture.filter ?? 'FlateDecode',
      }),
      picture.filter === undefined && !picture.secondFilter
        ? deflateSync(noise(samples))
        : noise(samples),
    );
    if (picture.withMask) stream.dict.set(PDFName.of('SMask'), PDFBool.True);
    if (picture.withDecode) stream.dict.set(PDFName.of('Decode'), context.obj([0, 1]));
    if (picture.withPredictor) {
      stream.dict.set(PDFName.of('DecodeParms'), context.obj({ Predictor: 2 }));
    }
    if (picture.viaForm) {
      const form = PDFRawStream.of(
        context.obj({
          Type: 'XObject',
          Subtype: 'Form',
          BBox: [0, 0, picture.width, picture.height],
          Resources: { XObject: { [picture.name]: context.register(stream) } },
        }),
        new TextEncoder().encode(`q 200 0 0 150 0 0 cm /${picture.name} Do Q\n`),
      );
      xobjects.set(PDFName.of('Fm0'), context.register(form));
    } else {
      xobjects.set(PDFName.of(picture.name), context.register(stream));
    }
  }
  const words = 'BT /F1 12 Tf 1 0 0 1 72 700 Tm (The words of the page stand.) Tj ET\n';
  for (let index = 0; index < pages; index += 1) {
    const page = doc.addPage([595, 842]);
    const resources = page.node.Resources()!;
    resources.set(PDFName.of('Font'), context.obj({ F1: helv.ref }));
    resources.set(PDFName.of('XObject'), xobjectsRef);
    const draws = pictures
      .map((picture) =>
        picture.viaForm
          ? 'q 200 0 0 150 72 200 cm /Fm0 Do Q\n'
          : `q 200 0 0 150 72 200 cm /${picture.name} Do Q\n`,
      )
      .join('');
    const content = context.register(context.stream(words + draws));
    page.node.set(PDFName.of('Contents'), context.obj([content]));
  }
  return PDFDocument.load(await doc.save());
}

/** Runs one export over the pictures and reads the written file again. */
async function exportOf(
  pictures: Picture[],
  pictureOfImage: PictureOfImage,
  pages = 1,
): Promise<{ bytes: Uint8Array; doc: PDFDocument }> {
  const source = await documentOf(pictures, pages);
  const list = Array.from({ length: pages }, (_none, index) => exportPage('doc', index));
  const result = await exportPdf([{ docId: 'doc', document: source }], list, {
    compressImages: { dpi: 72, quality: 0.7, pictureOfImage },
  });
  return { bytes: result.bytes, doc: await PDFDocument.load(result.bytes) };
}

function xobjectsOf(doc: PDFDocument, pageIndex: number): PDFDict {
  const page = doc.getPages()[pageIndex]!;
  return page.node.Resources()!.lookup(PDFName.of('XObject'), PDFDict);
}

/** The picture a page names, read out of the written file. */
function imageOf(doc: PDFDocument, pageIndex: number, name: string): PDFRawStream | null {
  const stream = xobjectsOf(doc, pageIndex).lookupMaybe(PDFName.of(name), PDFStream);
  return stream instanceof PDFRawStream ? stream : null;
}

/** The picture a form box carries, read out of the written file. */
function formImageOf(doc: PDFDocument, pageIndex: number, name: string): PDFRawStream | null {
  const form = imageOf(doc, pageIndex, 'Fm0');
  const resources = form?.dict.lookupMaybe(PDFName.of('Resources'), PDFDict);
  const xobjects = resources?.lookupMaybe(PDFName.of('XObject'), PDFDict);
  const stream = xobjects?.lookupMaybe(PDFName.of(name), PDFStream);
  return stream instanceof PDFRawStream ? stream : null;
}

function widthOf(picture: PDFRawStream): number {
  return picture.dict.lookup(PDFName.of('Width'), PDFNumber).asNumber();
}

function filterOf(picture: PDFRawStream): string | undefined {
  return picture.dict.lookupMaybe(PDFName.of('Filter'), PDFName)?.asString();
}

describe('the pictures of the pages shrink, the words stay words', () => {
  it('AT-X81 writes a picture anew, and the words of the page stay words', async () => {
    const calls: Call[] = [];
    const shrunk = await exportOf([image(300, 200)], recordingStub(calls));
    expect(extractText(pageContent(shrunk.doc, 0))).toContain('The words of the page stand.');
    const picture = imageOf(shrunk.doc, 0, 'Im0')!;
    expect(filterOf(picture)).toBe('/DCTDecode');
    expect(widthOf(picture)).toBe(1);
    expect(calls).toEqual([
      {
        mime: 'image/raw',
        bytes: 240000,
        width: 300,
        height: 200,
        targetWidth: 300,
        targetHeight: 200,
        quality: 0.7,
      },
    ]);

    // The file the export wrote is smaller than the one that keeps its own
    // picture: the writing of a picture must not make the file grow.
    const plain = await exportPdf(
      [{ docId: 'doc', document: await documentOf([image(300, 200)]) }],
      [exportPage('doc', 0)],
    );
    expect(shrunk.bytes.length).toBeLessThan(plain.bytes.length);
  });

  it('caps a picture at the pixels the sheet asks for', async () => {
    const calls: Call[] = [];
    await exportOf([image(2000, 1000)], recordingStub(calls));
    expect(calls).toEqual([
      {
        mime: 'image/raw',
        bytes: 8000000,
        width: 2000,
        height: 1000,
        targetWidth: 595,
        targetHeight: 298,
        quality: 0.7,
      },
    ]);
  });

  it('writes the copy of a picture two pages draw, and names it from both pages', async () => {
    const calls: Call[] = [];
    const { doc } = await exportOf([image(300, 200)], recordingStub(calls), 2);
    // The picture the pages name together is carried once (AT-P2-A06), so the
    // walk rewrites it once, and the written stream is named from both pages.
    expect(calls).toHaveLength(1);
    expect(widthOf(imageOf(doc, 0, 'Im0')!)).toBe(1);
    expect(widthOf(imageOf(doc, 1, 'Im0')!)).toBe(1);
  });

  it('AT-X82 leaves a picture with a mask of its own as it is', async () => {
    const calls: Call[] = [];
    const { doc } = await exportOf([image(300, 200, { withMask: true })], recordingStub(calls));
    expect(calls).toEqual([]);
    const picture = imageOf(doc, 0, 'Im0')!;
    expect(picture.dict.has(PDFName.of('SMask'))).toBe(true);
    expect(widthOf(picture)).toBe(300);
  });

  it('leaves a picture whose decoding is spoken in the file as it is', async () => {
    const calls: Call[] = [];
    const { doc } = await exportOf([image(300, 200, { withDecode: true })], recordingStub(calls));
    expect(calls).toEqual([]);
    const picture = imageOf(doc, 0, 'Im0')!;
    expect(picture.dict.has(PDFName.of('Decode'))).toBe(true);
    expect(widthOf(picture)).toBe(300);
  });

  it('leaves a stamp as it is', async () => {
    const calls: Call[] = [];
    const { doc } = await exportOf([image(8, 8)], recordingStub(calls));
    expect(calls).toEqual([]);
    expect(widthOf(imageOf(doc, 0, 'Im0')!)).toBe(8);
  });

  it('leaves a picture the file carries as a fax as it is', async () => {
    const calls: Call[] = [];
    const { doc } = await exportOf(
      [image(300, 200, { filter: 'CCITTFaxDecode' })],
      recordingStub(calls),
    );
    expect(calls).toEqual([]);
    expect(filterOf(imageOf(doc, 0, 'Im0')!)).toBe('/CCITTFaxDecode');
  });

  it('leaves a picture of a space of colour it cannot read as it is', async () => {
    const calls: Call[] = [];
    const { doc } = await exportOf(
      [image(300, 200, { space: 'DeviceCMYK' })],
      recordingStub(calls),
    );
    expect(calls).toEqual([]);
    const picture = imageOf(doc, 0, 'Im0')!;
    expect(picture.dict.lookup(PDFName.of('ColorSpace'), PDFName).asString()).toBe('/DeviceCMYK');
  });

  it('leaves a picture two filters carry as it is', async () => {
    const calls: Call[] = [];
    const { doc } = await exportOf(
      [image(300, 200, { secondFilter: 'DCTDecode' })],
      recordingStub(calls),
    );
    expect(calls).toEqual([]);
    const filters = imageOf(doc, 0, 'Im0')!.dict.lookup(PDFName.of('Filter'), PDFArray);
    expect(filters.size()).toBe(2);
  });

  it('leaves a picture whose samples stand behind a predictor as it is', async () => {
    const calls: Call[] = [];
    const { doc } = await exportOf([image(300, 200, { withPredictor: true })], recordingStub(calls));
    expect(calls).toEqual([]);
    const picture = imageOf(doc, 0, 'Im0')!;
    expect(picture.dict.has(PDFName.of('DecodeParms'))).toBe(true);
    expect(widthOf(picture)).toBe(300);
  });

  it('leaves a picture the writer cannot make smaller as it is', async () => {
    const { doc } = await exportOf([image(300, 200)], growingStub());
    const picture = imageOf(doc, 0, 'Im0')!;
    expect(filterOf(picture)).toBe('/FlateDecode');
    expect(widthOf(picture)).toBe(300);
  });

  it('expands a grey picture and writes it anew', async () => {
    const calls: Call[] = [];
    const { doc } = await exportOf(
      [image(300, 200, { space: 'DeviceGray' })],
      recordingStub(calls),
    );
    expect(calls).toEqual([
      {
        mime: 'image/raw',
        bytes: 240000,
        width: 300,
        height: 200,
        targetWidth: 300,
        targetHeight: 200,
        quality: 0.7,
      },
    ]);
    expect(widthOf(imageOf(doc, 0, 'Im0')!)).toBe(1);
  });

  it('hands the jpeg bytes of a picture to the writer as they are', async () => {
    const calls: Call[] = [];
    const { doc } = await exportOf([image(300, 200, { filter: 'DCTDecode' })], recordingStub(calls));
    expect(calls).toEqual([
      {
        mime: 'image/jpeg',
        bytes: 180000,
        width: 300,
        height: 200,
        targetWidth: 300,
        targetHeight: 200,
        quality: 0.7,
      },
    ]);
    expect(widthOf(imageOf(doc, 0, 'Im0')!)).toBe(1);
  });

  it('follows the form box a page draws to the picture it carries', async () => {
    const calls: Call[] = [];
    const { doc } = await exportOf([image(300, 200, { viaForm: true })], recordingStub(calls));
    expect(extractText(pageContent(doc, 0))).toContain('The words of the page stand.');
    expect(calls).toHaveLength(1);
    const picture = formImageOf(doc, 0, 'Im0')!;
    expect(filterOf(picture)).toBe('/DCTDecode');
    expect(widthOf(picture)).toBe(1);
  });

  it('AT-P2-A05 leaves every picture it refuses byte-identical in the written file', async () => {
    // Every refusal of the walk, named in the row of the criterion: the
    // stream the written file carries is held against the raw bytes of the
    // source's stream, byte for byte — not merely by width or by filter.
    const cases: [string, Picture, PictureOfImage][] = [
      ['a picture with a mask of its own', image(300, 200, { withMask: true }), recordingStub([])],
      ['a picture whose decoding is spoken in the file', image(300, 200, { withDecode: true }), recordingStub([])],
      ['a stamp', image(8, 8), recordingStub([])],
      ['a picture the file carries as a fax', image(300, 200, { filter: 'CCITTFaxDecode' }), recordingStub([])],
      ['a picture of a space of colour it cannot read', image(300, 200, { space: 'DeviceCMYK' }), recordingStub([])],
      ['a picture two filters carry', image(300, 200, { secondFilter: 'DCTDecode' }), recordingStub([])],
      ['a picture whose samples stand behind a predictor', image(300, 200, { withPredictor: true }), recordingStub([])],
      ['a picture the writer cannot make smaller', image(300, 200), growingStub()],
    ];
    for (const [name, picture, writer] of cases) {
      const source = await documentOf([picture]);
      const result = await exportPdf([{ docId: 'doc', document: source }], [exportPage('doc', 0)], {
        compressImages: { dpi: 72, quality: 0.7, pictureOfImage: writer },
      });
      const written = await PDFDocument.load(result.bytes);
      const before = imageOf(source, 0, 'Im0')!.getContents();
      const after = imageOf(written, 0, 'Im0')!.getContents();
      expect(after, `${name} came out of the walk with its stream changed`).toEqual(before);
    }
  });
});
