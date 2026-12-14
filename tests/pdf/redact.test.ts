/**
 * The words under a redaction leave the file.
 *
 * A black box painted over text is a hiding place, not a redaction: the words
 * stay in the file and can be read again with any engine. The workbench cuts
 * the words out of the page instead, and keeps the page a page - the words
 * beside the box stay words.
 *
 * A page the cut cannot follow - a picture under the box, a pattern that
 * draws words - falls back to the picture of the page, which takes every
 * pixel under the box with it. The fonts whose widths the file names stand
 * in `redactFonts.test.ts`.
 */
import { PDFArray, PDFDocument, PDFName, PDFRawStream, StandardFonts, rgb } from '@cantoo/pdf-lib';
import { describe, expect, it } from 'vitest';

import { exportPdf } from '../../src/pdf/export';
import { formDocument, threePages } from '../fixtures';
import { decodedFile } from './objectModel';
import { pixelProofOf } from './proofDouble';
import {
  exportPage,
  fileText,
  loadDocument,
  makeBurn,
  makePng,
  pageContent,
  pageXObjects,
  pictureOfPage,
} from './support';

/**
 * The box that stands over the line of the second page.
 *
 * The line stands at x 72, y 760, in a size of 24; the box is drawn wider and
 * taller than the line, the way a hand covers a line of text with a marker.
 */
const BOX = { x: 60, y: 745, width: 260, height: 36 };

/** A redaction over the line of the second page. */
function redaction() {
  return makeBurn({ id: 'burn-red', kind: 'redaction', pageId: 'page-1', rect: BOX });
}

/** A document whose second page carries a picture under the box. */
async function pictureUnderBox(): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const page = doc.addPage([595, 842]);
  page.drawText('PAGE TWO', { x: 72, y: 760, size: 24, font, color: rgb(0.1, 0.1, 0.1) });
  const image = await doc.embedPng(makePng(8, 8));
  page.drawImage(image, { x: 60, y: 745, width: 260, height: 36 });
  return doc.save();
}

/**
 * The box that stands over the words of a form.
 *
 * The form carries its text at (10, 20) and is drawn with the matrix
 * (100, 600); the page draws it with the matrix (40, 30) in front of it. Its
 * words stand at (150, 650) on the page.
 */
const BOX_OF_FORM = { x: 140, y: 640, width: 160, height: 30 };

/** A page that draws a form with a matrix of its own. */
async function pageWithForm(): Promise<Uint8Array> {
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
    new TextEncoder().encode('BT /F1 12 Tf 1 0 0 1 10 20 Tm (SECRET MATRIX) Tj ET\n'),
  );
  const resources = page.node.Resources()!;
  resources.set(PDFName.of('XObject'), context.obj({ Fm0: context.register(form) }));
  resources.set(PDFName.of('Font'), context.obj({ F1: font.ref }));
  page.node.set(PDFName.of('Contents'), context.stream('q 1 0 0 1 40 30 cm /Fm0 Do Q\n'));

  return doc.save();
}

/** A page whose resources carry a pattern that draws words. */
async function pageWithPattern(): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const page = doc.addPage([595, 842]);
  const context = doc.context;

  const pattern = PDFRawStream.of(
    context.obj({
      Type: 'Pattern',
      PatternType: 1,
      PaintType: 1,
      TilingType: 1,
      BBox: [0, 0, 100, 100],
      XStep: 100,
      YStep: 100,
      Resources: { Font: { F1: font.ref } },
    }),
    new TextEncoder().encode('BT /F1 12 Tf 1 0 0 1 10 20 Tm (SECRET PATTERN) Tj ET\n'),
  );
  const resources = page.node.Resources()!;
  resources.set(PDFName.of('Pattern'), context.obj({ P0: context.register(pattern) }));
  resources.set(PDFName.of('Font'), context.obj({ F1: font.ref }));
  page.node.set(
    PDFName.of('Contents'),
    context.stream('q 100 0 0 100 0 0 cm /Pattern cs /P0 scn Q\n'),
  );

  return doc.save();
}

describe('a redaction', () => {
  it('AT-X27 takes the words under the box out of the page and keeps the page a page', async () => {
    const source = await loadDocument(await threePages());

    const { bytes } = await exportPdf([{ docId: 'doc', document: source }], [
      exportPage('doc', 0),
      { ...exportPage('doc', 1), burns: [redaction()] },
      exportPage('doc', 2),
    ]);

    const written = await loadDocument(bytes);
    expect(written.getPageCount()).toBe(3);
    expect(fileText(bytes)).not.toContain('PAGE TWO');
    expect(fileText(bytes)).toContain('PAGE ONE');
    expect(fileText(bytes)).toContain('PAGE THREE');
    // The page keeps its content stream; it is no picture.
    expect(pageXObjects(written, 1)).toEqual([]);
  });

  it('AT-X27 leaves the words beside the box standing', async () => {
    const doc = await PDFDocument.create();
    const font = await doc.embedFont(StandardFonts.Helvetica);
    const page = doc.addPage([595, 842]);
    page.drawText('SECRET NAME', { x: 72, y: 760, size: 24, font });
    page.drawText('PUBLIC NOTE', { x: 72, y: 700, size: 24, font });
    const source = await loadDocument(await doc.save());

    const { bytes } = await exportPdf([{ docId: 'doc', document: source }], [
      { ...exportPage('doc', 0), burns: [redaction()] },
    ]);

    expect(fileText(bytes)).not.toContain('SECRET NAME');
    expect(fileText(bytes)).toContain('PUBLIC NOTE');
  });

  it('AT-X28 falls back to the picture of a page it cannot cut', async () => {
    const source = await loadDocument(await pictureUnderBox());

    const { bytes } = await exportPdf(
      [{ docId: 'doc', document: source }],
      [{ ...exportPage('doc', 0), burns: [redaction()] }],
      { pictureOfPage, pixelProof: pixelProofOf(BOX) },
    );

    const written = await loadDocument(bytes);
    expect(fileText(bytes)).not.toContain('PAGE TWO');
    expect(pageXObjects(written, 0)).toHaveLength(1);
  });

  it('AT-X28 refuses to write a page it cannot cut and cannot picture', async () => {
    const source = await loadDocument(await pictureUnderBox());

    await expect(
      exportPdf([{ docId: 'doc', document: source }], [
        { ...exportPage('doc', 0), burns: [redaction()] },
      ]),
    ).rejects.toThrow(/cannot be taken out/);
  });

  it('AT-X29 takes an annotation under the box with it', async () => {
    const doc = await PDFDocument.create();
    const font = await doc.embedFont(StandardFonts.Helvetica);
    const page = doc.addPage([595, 842]);
    page.drawText('PAGE TWO', { x: 72, y: 760, size: 24, font });
    const note = doc.context.obj({
      Type: 'Annot',
      Subtype: 'Text',
      Rect: [72, 750, 200, 780],
      Contents: 'the name of the buyer',
    });
    page.node.addAnnot(doc.context.register(note));
    const source = await loadDocument(await doc.save());

    const { bytes } = await exportPdf([{ docId: 'doc', document: source }], [
      { ...exportPage('doc', 0), burns: [redaction()] },
    ]);

    expect(fileText(bytes)).not.toContain('PAGE TWO');
    expect(fileText(bytes)).not.toContain('the name of the buyer');
  });

  it('AT-X31 cuts the words of a form that is drawn with a matrix of its own', async () => {
    const source = await loadDocument(await pageWithForm());

    const { bytes } = await exportPdf([{ docId: 'doc', document: source }], [
      { ...exportPage('doc', 0), burns: [makeBurn({ kind: 'redaction', rect: BOX_OF_FORM })] },
    ]);

    const written = await loadDocument(bytes);
    expect(fileText(bytes)).not.toContain('SECRET MATRIX');
    // The page keeps its own content: it was cut, not flattened.
    expect(pageXObjects(written, 0)).toHaveLength(1);
  });

  it('AT-X32 writes a page with a pattern that draws words as a picture', async () => {
    const source = await loadDocument(await pageWithPattern());

    const { bytes } = await exportPdf(
      [{ docId: 'doc', document: source }],
      [{ ...exportPage('doc', 0), burns: [makeBurn({ kind: 'redaction', rect: BOX_OF_FORM })] }],
      { pictureOfPage, pixelProof: pixelProofOf(BOX_OF_FORM) },
    );

    const written = await loadDocument(bytes);
    expect(fileText(bytes)).not.toContain('SECRET PATTERN');
    expect(pageXObjects(written, 0)).toHaveLength(1);
  });

  it('AT-X30 writes no value into a field whose widget lies under the box', async () => {
    const source = await loadDocument(await formDocument());

    const { bytes } = await exportPdf([{ docId: 'form', document: source }], [
      {
        ...exportPage('form', 0),
        burns: [
          makeBurn({ kind: 'redaction', rect: { x: 60, y: 690, width: 240, height: 40 } }),
        ],
      },
    ]);

    // The value of the field under the box is not in the file - neither in the
    // form nor in the look of the widget.
    expect(fileText(bytes)).not.toContain('ACME');
    // The field beside the box keeps its value.
    expect(fileText(bytes)).toContain('Germany');
  });

  it('AT-X29 keeps the words of the document alone', async () => {
    const source = await loadDocument(await threePages());

    const { bytes } = await exportPdf([{ docId: 'doc', document: source }], [
      exportPage('doc', 0),
      exportPage('doc', 1),
    ]);

    expect(fileText(bytes)).toContain('PAGE TWO');
  });

  it('AT-X27 keeps the other streams of a page that carries several', async () => {
    const doc = await PDFDocument.create();
    const font = await doc.embedFont(StandardFonts.Helvetica);
    const page = doc.addPage([595, 842]);
    page.drawText('PAGE TWO', { x: 72, y: 760, size: 24, font });
    const source = await loadDocument(await doc.save());

    // The content of the page stands in two streams that are written into the
    // array of the page itself: a box of ink and the text.
    const context = source.context;
    const contents = PDFArray.withContext(context);
    contents.push(context.stream('q 1 0 0 1 60 745 cm 0 0 0 rg 260 0 36 36 re f Q\n'));
    contents.push(context.stream(pageContent(source, 0)));
    source.getPages()[0]!.node.set(PDFName.of('Contents'), contents);

    const { bytes } = await exportPdf([{ docId: 'doc', document: source }], [
      { ...exportPage('doc', 0), burns: [redaction()] },
    ]);

    expect(fileText(bytes)).not.toContain('PAGE TWO');
    // The stream beside the text is still there.
    expect(decodedFile(bytes)).toContain('0 0 0 rg');
  });

});
