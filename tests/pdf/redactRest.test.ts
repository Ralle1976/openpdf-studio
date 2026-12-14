/**
 * The rest of a redacted page, read out of the bytes that were written.
 *
 * The cut takes the words under a box. What it must never do is take a word
 * beside the box with them, and what it must never leave is a string the box
 * was drawn for. The proof reads the text layer of the written file back with
 * the engine of pdf.js — once plain, once sealed — and asks for the strings
 * one by one, not for their absence only (AT-P2-B01).
 *
 * A word does not have to be one string in the file. A producer may break it
 * over two content streams, split it with a kerning inside one `TJ` array, or
 * set it in two form XObjects. Each of those splits is a way a fragment
 * survives under the box, so each is walked here on its own (AT-P2-B02).
 *
 * The redaction of a sealed file is read back through its password, and the
 * password is in no report and no record (AT-P2-B07). A page the proof cannot
 * read back refuses the export by name, and no byte is handed out (AT-P2-B08).
 */
import { PDFDocument, PDFName, PDFRawStream, StandardFonts } from '@cantoo/pdf-lib';
import { describe, expect, it } from 'vitest';

import { exportPdf } from '../../src/pdf/export';
import type { ExportResult } from '../../src/pdf/exportTypes';
import { cutRedactedText } from '../../src/pdf/redact';
import { loadPdf, PdfError } from '../../src/pdf/document';
import { openDocument } from '../engine';
import { decodedFile } from './objectModel';
import { exportPage, loadDocument, makeBurn, pictureOfPage } from './support';

/**
 * One page whose strings stand apart: a headline above, a public word beside
 * the box, the box over its own string, a small public line below. Every
 * string is written by a drawText of its own, so the text layer hands them
 * over one by one and the proof can ask for each.
 */
const REST = ['PUBLIC HEADLINE', 'ACCOUNT', 'BALANCE 42'];
const SECRET = 'SECRET';
const BOX = { x: 195, y: 712, width: 100, height: 28 };

async function mixedPage(): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const page = doc.addPage([595, 842]);
  page.drawText('PUBLIC HEADLINE', { x: 60, y: 760, size: 24, font });
  page.drawText('ACCOUNT', { x: 60, y: 720, size: 24, font });
  page.drawText(SECRET, { x: 200, y: 720, size: 24, font });
  page.drawText('BALANCE 42', { x: 60, y: 680, size: 24, font });
  return doc.save();
}

/**
 * The page as one export, sealed or not. The redaction burn is what asks the
 * cut for the string under the box; the proof double is what a picture page
 * would ask for, and this page never needs one.
 */
const redactionEntry = (): Parameters<typeof exportPdf>[1] => [
  {
    ...exportPage('a', 0),
    burns: [makeBurn({ kind: 'redaction', rect: BOX })],
  },
];

async function exportRestResult(
  settings: Parameters<typeof exportPdf>[2] = {},
): Promise<ExportResult> {
  const source = await loadPdf(await mixedPage());
  return exportPdf([{ docId: 'a', document: source }], redactionEntry(), settings);
}

async function exportRest(settings: Parameters<typeof exportPdf>[2] = {}): Promise<Uint8Array> {
  return (await exportRestResult(settings)).bytes;
}

describe('the rest of the page stands in the written file, string for string (AT-P2-B01)', () => {
  it('an export leaves every string beside the box as it stood, and takes the box\u2019s own', async () => {
    const before = await placedWords(await mixedPage());
    const intact = before.filter((word) => word.str !== SECRET);
    expect(intact).toHaveLength(REST.length);

    const after = await placedWords(await exportRest());
    expect(after).toEqual(intact);
    expect(await pageWords(await exportRest())).not.toContain(SECRET);
    expect(decodedFile(await exportRest())).not.toContain(SECRET);
  });

  it('a sealed export keeps the rest behind its password, and the string under the box in no open part of the file', async () => {
    const bytes = await exportRest({ password: 'rest-proof-pass' });
    const after = await placedWords(bytes, 'rest-proof-pass');
    expect(after.map((word) => word.str)).toEqual(REST);
    expect(await pageWords(bytes, 'rest-proof-pass')).not.toContain(SECRET);
    // The reader without the password is refused, so nothing stands open.
    await expect(loadPdf(bytes)).rejects.toMatchObject({ code: 'password-required' });
  });
});

/**
 * One item of the text layer: its string and the place it starts at.
 */
interface Placed {
  str: string;
  x: number;
  y: number;
}

/** The words of one page of a written file, with the place each starts at. */
async function placedWords(bytes: Uint8Array, password?: string): Promise<Placed[]> {
  const viewer = await openDocument(bytes, password);
  try {
    const page = await viewer.getPage(1);
    const content = await page.getTextContent();
    const round = (value: number): number => Math.round(value * 1000) / 1000;
    return (content.items as { str: string; transform: number[] }[])
      .filter((item) => item.str.trim())
      .map((item) => ({ str: item.str, x: round(item.transform[4]!), y: round(item.transform[5]!) }));
  } finally {
    await viewer.loadingTask.destroy();
  }
}

/** The page of a written file as one string, read by the engine. */
async function pageWords(bytes: Uint8Array, password?: string): Promise<string> {
  const viewer = await openDocument(bytes, password);
  try {
    const page = await viewer.getPage(1);
    const content = await page.getTextContent();
    return (content.items as { str: string }[]).map((item) => item.str).join('');
  } finally {
    await viewer.loadingTask.destroy();
  }
}

/**
 * A word the file carries in pieces: two content streams, a kerning inside
 * one array, or two form XObjects. The pieces of the word stand on one line;
 * the public word stands 20 points below, where no tail of the band reaches
 * it (C13). The box lies over the pieces and past the tail of the second
 * piece, so the cut takes both pieces and the public word below keeps its
 * line (AT-P2-B02).
 */
const HALF_A = 'BT /F1 12 Tf 1 0 0 1 10 700 Tm (SE) Tj ET';
const HALF_B = 'BT /F1 12 Tf 1 0 0 1 40 700 Tm (CRET) Tj 20 TL T* (STAYS) Tj ET';
/** The same second stream, without a Tf of its own: it inherits nothing the walk can measure. */
const HALF_B_LEAN = 'BT 1 0 0 1 40 700 Tm (CRET) Tj ET';
const SPLIT_BOX = { x: 9, y: 696, width: 66, height: 15 };

/** The strings the read-back page carries, with the blanks between words closed. */
async function joinedWords(bytes: Uint8Array): Promise<string> {
  return (await placedWords(bytes)).map((word) => word.str).join('').replace(/ /g, '');
}

/** A one-page document whose content is written as several streams. */
async function pageOfStreams(contents: string[]): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Courier);
  const page = doc.addPage([595, 842]);
  const streams = contents.map((content) => doc.context.register(doc.context.stream(content)));
  page.node.set(PDFName.of('Contents'), doc.context.obj(streams));
  const resources = page.node.Resources()!;
  resources.set(PDFName.of('Font'), doc.context.obj({ F1: font.ref }));
  return doc.save();
}

/**
 * A one-page document whose pieces stand in two form XObjects, each drawn at
 * the same height of the page: the pieces of the word on one line, the public
 * word on the line below.
 */
async function pageOfForms(): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Courier);
  const page = doc.addPage([595, 842]);
  const context = doc.context;
  const form = (text: string) =>
    PDFRawStream.of(
      context.obj({
        Type: 'XObject',
        Subtype: 'Form',
        BBox: [0, 0, 200, 100],
        Matrix: [1, 0, 0, 1, 0, 660],
        Resources: { Font: { F1: font.ref } },
      }),
      new TextEncoder().encode(text),
    );
  const resources = page.node.Resources()!;
  resources.set(
    PDFName.of('XObject'),
    context.obj({
      Fa: context.register(form('BT /F1 12 Tf 1 0 0 1 10 40 Tm (SE) Tj ET')),
      Fb: context.register(form('BT /F1 12 Tf 1 0 0 1 40 40 Tm (CRET) Tj 20 TL T* (STAYS) Tj ET')),
    }),
  );
  page.node.set(PDFName.of('Contents'), context.stream('q /Fa Do Q\nq /Fb Do Q\n'));
  return doc.save();
}

describe('a word the file carries in pieces leaves whole (AT-P2-B02)', () => {
  it('a word split over two content streams is gone from both, and the rest of each stream stays', async () => {
    const source = await loadPdf(await pageOfStreams([HALF_A, HALF_B]));
    const page = source.getPages()[0]!;
    expect(cutRedactedText(page, [SPLIT_BOX])).toBe(true);
    const bytes = await source.save();
    expect(await joinedWords(bytes)).toBe('STAYS');
    expect(decodedFile(bytes)).not.toContain('SE');
    expect(decodedFile(bytes)).not.toContain('CRET');
  });

  it('a stream that carries no font of its own is not measured, so the walk refuses to cut it', async () => {
    // The walk takes only what it can measure. A stream that inherits its text
    // state from the stream before it is refused — and the export of such a
    // page takes the picture path, where the box is painted into the pixels.
    const source = await loadPdf(await pageOfStreams([HALF_A, HALF_B_LEAN]));
    const page = source.getPages()[0]!;
    expect(cutRedactedText(page, [SPLIT_BOX])).toBe(false);
  });

  it('a word split by a kerning inside one array is gone, and the word on the line below stays', async () => {
    const source = await loadPdf(
      await pageOfStreams(['BT /F1 12 Tf 1 0 0 1 10 700 Tm [(SE) 1800 (CRET)] TJ 20 TL T* (STAYS) Tj ET']),
    );
    const page = source.getPages()[0]!;
    expect(cutRedactedText(page, [SPLIT_BOX])).toBe(true);
    const bytes = await source.save();
    const words = await placedWords(bytes);
    expect(words.filter((word) => word.str.includes('SE') || word.str.includes('CRET'))).toEqual([]);
    expect(words.some((word) => word.str === 'STAYS')).toBe(true);
  });

  it('a word split over two form XObjects is gone from both, and the rest of each form stays', async () => {
    const source = await loadPdf(await pageOfForms());
    const page = source.getPages()[0]!;
    expect(cutRedactedText(page, [SPLIT_BOX])).toBe(true);
    const bytes = await source.save();
    expect(await joinedWords(bytes)).toBe('STAYS');
    expect(decodedFile(bytes)).not.toContain('CRET');
  });
});

/**
 * The page of B08: a form the page draws twice, so the walk cannot take the
 * words per drawing and the export falls back to the picture of the page.
 * The picture path waits for the pixel proof — and an export whose proof
 * engine does not come up refuses by name, with no file handed out.
 */
const FORM_FIRST = 'SECRET MATRIX';
const FORM_SECOND = 'PUBLIC NOTES';
const FORM_BOX = { x: 140, y: 640, width: 160, height: 30 };

async function drawnTwicePage(): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const page = doc.addPage([595, 842]);
  const context = doc.context;
  const form = PDFRawStream.of(
    context.obj({
      Type: 'XObject',
      Subtype: 'Form',
      FormType: 1,
      BBox: [0, 0, 200, 100],
      Matrix: [1, 0, 0, 1, 100, 600],
      Resources: { Font: { F1: font.ref } },
    }),
    new TextEncoder().encode(
      `BT /F1 12 Tf 1 0 0 1 10 20 Tm (${FORM_FIRST}) Tj 0 30 Td (${FORM_SECOND}) Tj ET\n`,
    ),
  );
  const resources = page.node.Resources()!;
  resources.set(PDFName.of('XObject'), context.obj({ Fm0: context.register(form) }));
  resources.set(PDFName.of('Font'), context.obj({ F1: font.ref }));
  page.node.set(PDFName.of('Contents'), context.stream('q 1 0 0 1 40 30 cm /Fm0 Do Q\nq 1 0 0 1 300 30 cm /Fm0 Do Q\n'));
  return doc.save();
}

describe('the password of a sealed export stands in no report (AT-P2-B07)', () => {
  it('the report of a sealed export names the seal, and the password in no field of it', async () => {
    const password = 'seal-rest-report-pass';
    const written = await exportRestResult({ password });
    const report = JSON.stringify({
      losses: written.losses,
      proofs: written.proofs,
      translucentInk: written.translucentInk,
      hiddenAnnotations: written.hiddenAnnotations,
      sealed: written.sealed,
      redactionHygiene: written.redactionHygiene,
    });
    expect(report).toContain('"sealed":true');
    expect(report).not.toContain(password);
    expect((await placedWords(written.bytes, password)).map((word) => word.str)).toEqual(REST);
  });
});

describe('a page the proof cannot read back is not written (AT-P2-B08)', () => {
  it('an export whose proof engine fails to come up refuses by name, and hands out no file', async () => {
    const source = await loadDocument(await drawnTwicePage());
    const run = () =>
      exportPdf(
        [{ docId: 'doc', document: source }],
        [{ ...exportPage('doc', 0), burns: [makeBurn({ kind: 'redaction', rect: FORM_BOX })] }],
        {
          pictureOfPage,
          pixelProof: {
            factory: () =>
              Promise.reject(new PdfError('unsupported', 'The engine of the proof did not load.')),
            readPicture: () =>
              () => Promise.reject(new Error('The proof engine did not come up to read a picture.')),
          },
        },
      );
    await expect(run()).rejects.toThrow(/did not load/);
  });

  it('an export whose proof engine throws at once refuses by name as well', async () => {
    const source = await loadDocument(await drawnTwicePage());
    const run = () =>
      exportPdf(
        [{ docId: 'doc', document: source }],
        [{ ...exportPage('doc', 0), burns: [makeBurn({ kind: 'redaction', rect: FORM_BOX })] }],
        {
          pictureOfPage,
          pixelProof: {
            factory: () => {
              throw new Error('The picture of the page could not be read back.');
            },
            readPicture: () =>
              () => Promise.reject(new Error('The proof engine did not come up to read a picture.')),
          },
        },
      );
    await expect(run()).rejects.toThrow(/read back/);
  });
});
