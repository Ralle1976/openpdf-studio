/**
 * The words under a redaction leave the file when the page draws a form
 * more than once.
 *
 * The words of a form XObject are one stream, whatever number of times the
 * page draws it. The cut of `redact.ts` works per drawing: blanked for every
 * drawing, it takes the words of the drawing the box does not cover; blanked
 * for one drawing, it writes the stream of the last drawing over the first,
 * and the words of the first stay under their box. Such a page falls back to
 * the picture, which takes every pixel under the boxes with it. A form that
 * no box touches stays a form, however often it is drawn.
 */
import { PDFDocument, PDFName, PDFRawStream, StandardFonts } from '@cantoo/pdf-lib';
import { describe, expect, it } from 'vitest';

import { exportPdf } from '../../src/pdf/export';
import { canCutRedactedText } from '../../src/pdf/redact';
import { pixelProofOf } from './proofDouble';
import { exportPage, fileText, loadDocument, makeBurn, pageXObjects, pictureOfPage } from './support';

/**
 * The box that stands over the first word of a form.
 *
 * The form carries its words at (10, 20) and at (10, 50) and is drawn with
 * the matrix (100, 600); the page draws it with the matrix (40, 30) in front
 * of it. Its words stand at (150, 650) and at (150, 680) on the page.
 */
const BOX = { x: 140, y: 640, width: 160, height: 30 };

/** The box over the second word of the second drawing of the form, at (410, 680). */
const BOX_OF_SECOND_DRAWING = { x: 400, y: 670, width: 160, height: 30 };

/** The page stream that draws the form at (150, 650) and once more at (410, 650). */
const DRAWN_TWICE = 'q 1 0 0 1 40 30 cm /Fm0 Do Q\nq 1 0 0 1 300 30 cm /Fm0 Do Q\n';

/** The two words of the form, on two lines. */
const WORDS = { first: 'SECRET MATRIX', second: 'PUBLIC NOTES' };
const WORD_STREAM = `BT /F1 12 Tf 1 0 0 1 10 20 Tm (${WORDS.first}) Tj 0 30 Td (${WORDS.second}) Tj ET\n`;

/** A page that draws a form with a matrix of its own, with the content stream `drawn`. */
async function pageDrawingForm(drawn: string): Promise<Uint8Array> {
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
    new TextEncoder().encode(WORD_STREAM),
  );
  const resources = page.node.Resources()!;
  resources.set(PDFName.of('XObject'), context.obj({ Fm0: context.register(form) }));
  resources.set(PDFName.of('Font'), context.obj({ F1: font.ref }));
  page.node.set(PDFName.of('Contents'), context.stream(drawn));

  return doc.save();
}

describe('a redaction over the words of a form the page draws twice', () => {
  it('AT-X104 writes the page as a picture: the words of the form are one stream', async () => {
    // The first box covers the first word of the first drawing, the second
    // box the second word of the second. Cut per drawing, the stream of the
    // last drawing is written over the first, and the first word stays under
    // its box.
    const source = await loadDocument(await pageDrawingForm(DRAWN_TWICE));

    const { bytes } = await exportPdf(
      [{ docId: 'doc', document: source }],
      [
        {
          ...exportPage('doc', 0),
          burns: [
            makeBurn({ kind: 'redaction', rect: BOX }),
            makeBurn({ kind: 'redaction', rect: BOX_OF_SECOND_DRAWING }),
          ],
        },
      ],
      { pictureOfPage, pixelProof: pixelProofOf(BOX, BOX_OF_SECOND_DRAWING) },
    );

    const written = await loadDocument(bytes);
    expect(fileText(bytes)).not.toContain(WORDS.first);
    expect(fileText(bytes)).not.toContain(WORDS.second);
    // The page is a picture: no form is left in it.
    expect(pageXObjects(written, 0)).toHaveLength(1);
    expect(pageXObjects(written, 0)).not.toContain('Fm0');
  });

  it('AT-X104 leaves the form to the picture when a box covers one drawing', async () => {
    // Blanked in the one stream, the word would vanish from the drawing the
    // box does not cover as well.
    const page = (await loadDocument(await pageDrawingForm(DRAWN_TWICE))).getPages()[0]!;

    expect(canCutRedactedText(page, [BOX])).toBe(false);
    expect(canCutRedactedText(page, [BOX, BOX_OF_SECOND_DRAWING])).toBe(false);
  });

  it('AT-X104 cuts the page when the form is drawn twice beside the box', async () => {
    // The page draws its own words under the box, and the form twice below.
    const doc = await PDFDocument.load(await pageDrawingForm(DRAWN_TWICE));
    const font = await doc.embedFont(StandardFonts.Helvetica);
    doc.getPages()[0]!.drawText('PAGE TWO', { x: 72, y: 760, size: 24, font });

    const { bytes } = await exportPdf(
      [{ docId: 'doc', document: await loadDocument(await doc.save()) }],
      [
        {
          ...exportPage('doc', 0),
          burns: [makeBurn({ kind: 'redaction', pageId: 'page-1', rect: { x: 60, y: 745, width: 260, height: 36 } })],
        },
      ],
    );

    const written = await loadDocument(bytes);
    expect(fileText(bytes)).not.toContain('PAGE TWO');
    expect(fileText(bytes)).toContain(WORDS.first);
    // The page keeps its form: it was cut, not flattened.
    expect(pageXObjects(written, 0)).toEqual(['Fm0']);
  });
});
