/**
 * The words under a redaction leave the file when a pattern draws them.
 *
 * A tiling pattern is a content stream of its own, and the cut of
 * `redact.ts` does not walk it. A pattern that lies in the resources of a
 * page refuses the page since AT-X32 - but a pattern reaches a page by more
 * ways than that: through the resources of a form the page draws, through a
 * form or a pattern of its own, and through the extended graphics state of a
 * stroke, which names no resource at all. Every such page is written as its
 * picture, which takes every pixel under the boxes with it.
 */
import { PDFDict, PDFDocument, PDFName, PDFRawStream, StandardFonts } from '@cantoo/pdf-lib';
import type { PDFContext } from '@cantoo/pdf-lib';
import { describe, expect, it } from 'vitest';

import type { Rect } from '../../src/core/types';
import { exportPdf } from '../../src/pdf/export';
import { pixelProofOf } from './proofDouble';
import { exportPage, fileText, loadDocument, makeBurn, pageXObjects, pictureOfPage } from './support';

/** The word the patterns draw, at (10, 20) of every cell. */
const WORDS = 'SECRET MATRIX';
const WORD_STREAM = `BT /F1 12 Tf 1 0 0 1 10 20 Tm (${WORDS}) Tj ET\n`;

/** What every pattern of this file is: a cell of 100 by 100, painted in colour. */
const TILING = {
  Type: 'Pattern',
  PatternType: 1,
  PaintType: 1,
  TilingType: 1,
  BBox: [0, 0, 100, 100],
  XStep: 100,
  YStep: 100,
};

/** A tiling pattern whose stream is `stream` and whose resources are `resources`. */
function tiling(context: PDFContext, stream: string, resources: PDFDict) {
  return context.register(
    PDFRawStream.of(
      context.obj({ ...TILING, Resources: resources }),
      new TextEncoder().encode(stream),
    ),
  );
}

/** The box over the words of the form, which the form's matrix (100, 600) puts at (150, 650). */
const BOX_OF_FORM: Rect = { x: 140, y: 640, width: 160, height: 30 };

/** The box over the band the page strokes, where the cells put their words. */
const BOX_OF_STROKE: Rect = { x: 60, y: 615, width: 260, height: 45 };

/** A page that draws a form whose own resources carry a pattern, once under the box. */
async function formPainting(drawn: 'words' | 'form'): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const page = doc.addPage([595, 842]);
  const context = doc.context;

  // A pattern that draws no word of its own and draws a form that does.
  const nested = context.register(
    PDFRawStream.of(
      context.obj({ Type: 'XObject', Subtype: 'Form', FormType: 1, BBox: [0, 0, 100, 100] }),
      new TextEncoder().encode(WORD_STREAM),
    ),
  );
  const pattern =
    drawn === 'form'
      ? tiling(context, '/Fm1 Do\n', context.obj({ XObject: { Fm1: nested } }))
      : tiling(context, WORD_STREAM, context.obj({ Font: { F1: font.ref } }));
  const form = PDFRawStream.of(
    context.obj({
      Type: 'XObject',
      Subtype: 'Form',
      FormType: 1,
      BBox: [0, 0, 200, 100],
      Matrix: [1, 0, 0, 1, 100, 600],
      Resources: { Font: { F1: font.ref }, Pattern: { P0: pattern } },
    }),
    new TextEncoder().encode('/Pattern cs /P0 scn 0 0 200 100 re f\n'),
  );
  const resources = page.node.Resources()!;
  resources.set(PDFName.of('XObject'), context.obj({ Fm0: context.register(form) }));
  resources.set(PDFName.of('Font'), context.obj({ F1: font.ref }));
  page.node.set(PDFName.of('Contents'), context.stream('q 1 0 0 1 40 30 cm /Fm0 Do Q\n'));

  return doc.save();
}

/**
 * A page that strokes a band with a pattern which no `/Pattern` of the page
 * names: it travels inside the extended graphics state, as its stroke
 * pattern.
 */
async function pageStrokingPattern(): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const page = doc.addPage([595, 842]);
  const context = doc.context;

  const pattern = tiling(context, WORD_STREAM, context.obj({ Font: { F1: font.ref } }));
  const resources = page.node.Resources()!;
  resources.set(
    PDFName.of('ExtGState'),
    context.obj({ GS0: context.obj({ Type: 'ExtGState', Pattern: pattern }) }),
  );
  resources.set(PDFName.of('Font'), context.obj({ F1: font.ref }));
  page.node.set(
    PDFName.of('Contents'),
    context.stream('/Pattern CS /GS0 gs 0 SCN 200 w 100 650 m 300 650 l S\n'),
  );

  return doc.save();
}

/** A page that fills with a pattern which paints a pattern that draws words. */
async function pagePaintingNestedPattern(): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const page = doc.addPage([595, 842]);
  const context = doc.context;

  const inner = tiling(context, WORD_STREAM, context.obj({ Font: { F1: font.ref } }));
  const outer = tiling(
    context,
    '/Pattern cs /P1 scn 0 0 100 100 re f\n',
    context.obj({ Pattern: { P1: inner } }),
  );
  const resources = page.node.Resources()!;
  resources.set(PDFName.of('Pattern'), context.obj({ P0: outer }));
  resources.set(PDFName.of('Font'), context.obj({ F1: font.ref }));
  page.node.set(PDFName.of('Contents'), context.stream('/Pattern cs /P0 scn 0 0 595 842 re f\n'));

  return doc.save();
}

/** Every way a pattern that hides words reaches a page, and where its words stand. */
const PAGES: [string, () => Promise<Uint8Array>, Rect][] = [
  ['a pattern that draws words, among the resources of a form', () => formPainting('words'), BOX_OF_FORM],
  ['a pattern that draws a form with words, among the resources of a form', () => formPainting('form'), BOX_OF_FORM],
  [
    'a pattern that no resource names and that lies in the graphics state of a stroke',
    pageStrokingPattern,
    BOX_OF_STROKE,
  ],
  ['a pattern that paints a pattern with words', pagePaintingNestedPattern, BOX_OF_FORM],
];

describe('a redaction over the words of a pattern', () => {
  it.each(PAGES)('AT-X105 writes the page as a picture when it paints %s', async (_, make, box) => {
    const source = await loadDocument(await make());

    const { bytes } = await exportPdf(
      [{ docId: 'doc', document: source }],
      [{ ...exportPage('doc', 0), burns: [makeBurn({ kind: 'redaction', rect: box })] }],
      { pictureOfPage, pixelProof: pixelProofOf(box) },
    );

    const written = await loadDocument(bytes);
    expect(fileText(bytes)).not.toContain(WORDS);
    expect(pageXObjects(written, 0)).toHaveLength(1);
  });
});
