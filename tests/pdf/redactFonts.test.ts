/**
 * The words of a font whose codes name other glyphs leave the file too.
 *
 * A redaction is measured by the widths the file names for its glyphs. The
 * lines of a Type 0 font are two-byte codes that a CMap cuts apart, and the
 * widths of their glyphs stand in the /W array of the descendant font — the
 * /DW alone would measure the line short, and a box over its tail would
 * touch nothing. A font may also rename its glyphs through /Differences, and
 * a page whose CMap the walker cannot read falls back to the picture of the
 * page, which takes every pixel under the box with it. The proofs of those
 * pages stand here; the proofs of the plain cut stand in `redact.test.ts`.
 */
import { PDFDocument, PDFName, PDFRawStream } from '@cantoo/pdf-lib';
import type { PDFContext, PDFObject } from '@cantoo/pdf-lib';
import { describe, expect, it } from 'vitest';

import { exportPdf } from '../../src/pdf/export';
import { pixelProofOf } from './proofDouble';
import {
  exportPage,
  fileText,
  loadDocument,
  makeBurn,
  pageXObjects,
  pictureOfPage,
} from './support';

/**
 * The box that stands over the words of the first line of a page.
 *
 * The lines of the pages here stand where the lines of the other redaction
 * pages stand: the first at (72, 760), in a size of 24, and the box is drawn
 * wider and taller than the line, the way a hand covers a line of text with
 * a marker.
 */
const BOX = { x: 60, y: 745, width: 260, height: 36 };

/**
 * The bytes of the two lines of a Type 0 page, the way they read out again.
 *
 * The words of a Type 0 page are two-byte codes, and a hex string read back
 * hands over its bytes one by one: the code 0x0001 reads as the two control
 * characters that stand at \u0000\u0001.
 */
const LINE_ONE = '\u0000\u0001\u0000\u0002\u0000\u0003\u0000\u0004';
const LINE_TWO = '\u0000\u0005\u0000\u0006\u0000\u0007\u0000\u0008';

/**
 * The box that reaches into the first line of a Type 0 page from the fourth
 * glyph on.
 *
 * Measured by the widths of the /W array the line runs from x 72 to x 180, so
 * a box that begins at 140 stands over its last glyph. Measured by the /DW
 * alone the line would end at 132 and the box would touch nothing.
 */
const BOX_OF_W = { x: 140, y: 745, width: 60, height: 36 };

/**
 * The page a Type 0 font draws its words on, written by hand.
 *
 * No font pdf-lib embeds speaks in CIDs, so the font is written the way the
 * format reads it: the /Encoding names the CMap the codes are cut with, the
 * descendant font carries the widths of its CIDs in a /W array, and the words
 * name their glyphs as two-byte codes. Both lines stand where the lines of
 * the other pages stand: the first at (72, 760), the second at (72, 700),
 * each four glyphs of 1000 in a size of 24 - an advance of 96, which the
 * measured tail stretches to 108. `entries` stand in the descendant font in
 * place of the ones named here.
 */
async function type0Page(encodingOf: (context: PDFContext) => PDFObject, entries: Record<string, unknown> = {}): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const page = doc.addPage([595, 842]);
  const context = doc.context;

  const descendant = context.obj({
    Type: 'Font',
    Subtype: 'CIDFontType2',
    BaseFont: 'Test',
    DW: 500,
    W: [1, [1000, 1000, 1000, 1000, 1000, 1000, 1000, 1000]],
    ...entries,
  });
  const font = context.obj({
    Type: 'Font',
    Subtype: 'Type0',
    BaseFont: 'Test',
    Encoding: encodingOf(context),
    DescendantFonts: [context.register(descendant)],
  });
  const words =
    'BT /F0 24 Tf\n' +
    '1 0 0 1 72 760 Tm <0001000200030004> Tj\n' +
    '1 0 0 1 72 700 Tm <0005000600070008> Tj\n' +
    'ET\n';
  const resources = page.node.Resources()!;
  resources.set(PDFName.of('Font'), context.obj({ F0: context.register(font) }));
  page.node.set(PDFName.of('Contents'), context.stream(words));

  return doc.save();
}

/** A Type 0 page whose codes Identity-H cuts apart. */
async function type0Document(): Promise<Uint8Array> {
  return type0Page(() => PDFName.of('Identity-H'));
}

/**
 * The CMap of a page that writes down the page, carried in the file itself.
 *
 * The stream names its codespace and its CID range like any embedded CMap,
 * and writes its vertical writing into the body: `/WMode 1 def`.
 */
function verticalCmapStream(context: PDFContext): PDFRawStream {
  const body = [
    '/CIDInit /ProcSet findresource begin',
    '12 dict begin',
    'begincmap',
    '/CMapName /Test-V def',
    '1 begincodespacerange',
    '<0000> <FFFF>',
    'endcodespacerange',
    '1 begincidrange',
    '<0001> <0008> 1',
    'endcidrange',
    '/WMode 1 def',
    'endcmap',
    'CMapName currentdict /CMap defineresource pop',
    'end',
    'end',
    '',
  ].join('\n');
  return PDFRawStream.of(context.obj({}), new TextEncoder().encode(body));
}

/** A Type 0 page whose CMap is an embedded stream that writes down the page. */
async function type0VerticalDocument(): Promise<Uint8Array> {
  return type0Page((context) => context.register(verticalCmapStream(context)));
}

/**
 * A page whose font renames its glyphs through /Differences.
 *
 * `withWidths` gives the font a /Widths array of its own, which names the
 * width of every renamed code; without them the font is one of the standard
 * fourteen, whose metrics the walker knows - the renamed codes are measured
 * with the widest glyph of the font. Both lines stand where the lines of the
 * other pages stand. `widths` stand in the /Widths array where the font
 * carries one.
 */
async function differencesDocument(withWidths: boolean, widths: readonly number[] = [1000, 1000, 1000, 1000]): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const page = doc.addPage([595, 842]);
  const context = doc.context;
  const font = context.obj({
    Type: 'Font',
    Subtype: 'Type1',
    BaseFont: withWidths ? 'Custom' : 'Helvetica',
    Encoding: {
      BaseEncoding: 'StandardEncoding',
      Differences: [65, 'A', 'B', 'C', 'D'],
    },
    ...(withWidths ? { FirstChar: 65, Widths: [...widths] } : {}),
  });
  const words =
    'BT /F0 24 Tf\n' +
    '1 0 0 1 72 760 Tm (ABCD) Tj\n' +
    '1 0 0 1 72 700 Tm (PUBLIC NOTE) Tj\n' +
    'ET\n';
  const resources = page.node.Resources()!;
  resources.set(PDFName.of('Font'), context.obj({ F0: context.register(font) }));
  page.node.set(PDFName.of('Contents'), context.stream(words));

  return doc.save();
}

describe('a redaction over a font the file names the widths of', () => {
  it('AT-X33 takes the words of a Type 0 page out of the file and keeps the page a page', async () => {
    const source = await loadDocument(await type0Document());

    const { bytes } = await exportPdf([{ docId: 'doc', document: source }], [
      { ...exportPage('doc', 0), burns: [makeBurn({ kind: 'redaction', rect: BOX })] },
    ]);

    // The codes of the first line are gone from the file; the codes of the
    // second, which stands beside the box, are still there.
    expect(fileText(bytes)).not.toContain(LINE_ONE);
    expect(fileText(bytes)).toContain(LINE_TWO);
    const written = await loadDocument(bytes);
    expect(pageXObjects(written, 0)).toEqual([]);
  });

  it('AT-X34 lets the widths of the /W array steer where the cut falls', async () => {
    const source = await loadDocument(await type0Document());

    const { bytes } = await exportPdf([{ docId: 'doc', document: source }], [
      { ...exportPage('doc', 0), burns: [makeBurn({ kind: 'redaction', rect: BOX_OF_W })] },
    ]);

    expect(fileText(bytes)).not.toContain(LINE_ONE);
    expect(fileText(bytes)).toContain(LINE_TWO);
    const written = await loadDocument(bytes);
    expect(pageXObjects(written, 0)).toEqual([]);
  });

  it('AT-X35 cuts a font that renames glyphs by the widths of the file', async () => {
    const source = await loadDocument(await differencesDocument(true));

    const { bytes } = await exportPdf([{ docId: 'doc', document: source }], [
      { ...exportPage('doc', 0), burns: [makeBurn({ kind: 'redaction', rect: BOX })] },
    ]);

    expect(fileText(bytes)).not.toContain('ABCD');
    expect(fileText(bytes)).toContain('PUBLIC NOTE');
    const written = await loadDocument(bytes);
    expect(pageXObjects(written, 0)).toEqual([]);
  });

  it('AT-X35 measures the renamed codes of a standard font with its widest glyph', async () => {
    const source = await loadDocument(await differencesDocument(false));

    const { bytes } = await exportPdf([{ docId: 'doc', document: source }], [
      { ...exportPage('doc', 0), burns: [makeBurn({ kind: 'redaction', rect: BOX })] },
    ]);

    expect(fileText(bytes)).not.toContain('ABCD');
    expect(fileText(bytes)).toContain('PUBLIC NOTE');
    const written = await loadDocument(bytes);
    expect(pageXObjects(written, 0)).toEqual([]);
  });

  it('AT-X36 pictures a Type 0 page whose CMap is a name the walker does not carry', async () => {
    const source = await loadDocument(await type0Page(() => PDFName.of('83pv-RKSJ-H')));

    const { bytes } = await exportPdf(
      [{ docId: 'doc', document: source }],
      [{ ...exportPage('doc', 0), burns: [makeBurn({ kind: 'redaction', rect: BOX })] }],
      { pictureOfPage, pixelProof: pixelProofOf(BOX) },
    );

    const written = await loadDocument(bytes);
    expect(fileText(bytes)).not.toContain(LINE_ONE);
    expect(pageXObjects(written, 0)).toHaveLength(1);
  });

  it('AT-X36 pictures a Type 0 page that writes down the page', async () => {
    const source = await loadDocument(await type0Page(() => PDFName.of('Identity-V')));

    const { bytes } = await exportPdf(
      [{ docId: 'doc', document: source }],
      [{ ...exportPage('doc', 0), burns: [makeBurn({ kind: 'redaction', rect: BOX })] }],
      { pictureOfPage, pixelProof: pixelProofOf(BOX) },
    );

    const written = await loadDocument(bytes);
    expect(fileText(bytes)).not.toContain(LINE_ONE);
    expect(pageXObjects(written, 0)).toHaveLength(1);
  });

  it('AT-X36 pictures a page whose CMap names its vertical writing itself', async () => {
    const source = await loadDocument(await type0VerticalDocument());

    const { bytes } = await exportPdf(
      [{ docId: 'doc', document: source }],
      [{ ...exportPage('doc', 0), burns: [makeBurn({ kind: 'redaction', rect: BOX })] }],
      { pictureOfPage, pixelProof: pixelProofOf(BOX) },
    );

    const written = await loadDocument(bytes);
    expect(fileText(bytes)).not.toContain(LINE_ONE);
    expect(pageXObjects(written, 0)).toHaveLength(1);
  });

  it('AT-T80 pictures a Type 0 page whose /W array names a width below zero', async () => {
    // The last glyph steps back behind the whole line: the advance of the run ends where the
    // line began, the band of the run lies away from the glyph, and a box over the glyph - the
    // box that reaches into the line from the fourth glyph on - would leave its code in the file.
    const source = await loadDocument(await type0Page(() => PDFName.of('Identity-H'), { W: [1, [1000, 1000, 1000, -3000]] }));

    const { bytes } = await exportPdf(
      [{ docId: 'doc', document: source }],
      [{ ...exportPage('doc', 0), burns: [makeBurn({ kind: 'redaction', rect: BOX_OF_W })] }],
      { pictureOfPage, pixelProof: pixelProofOf(BOX_OF_W) },
    );

    const written = await loadDocument(bytes);
    expect(fileText(bytes)).not.toContain(LINE_ONE);
    expect(pageXObjects(written, 0)).toHaveLength(1);
  });

  it('AT-T80 pictures a Type 0 page whose /DW is below zero', async () => {
    const source = await loadDocument(await type0Page(() => PDFName.of('Identity-H'), { DW: -1000, W: [] }));

    const { bytes } = await exportPdf(
      [{ docId: 'doc', document: source }],
      [{ ...exportPage('doc', 0), burns: [makeBurn({ kind: 'redaction', rect: BOX })] }],
      { pictureOfPage, pixelProof: pixelProofOf(BOX) },
    );

    const written = await loadDocument(bytes);
    expect(fileText(bytes)).not.toContain(LINE_ONE);
    expect(pageXObjects(written, 0)).toHaveLength(1);
  });

  it('AT-T81 pictures a page whose simple font names a width below zero', async () => {
    const source = await loadDocument(await differencesDocument(true, [-1000, 1000, 1000, 1000]));

    const { bytes } = await exportPdf(
      [{ docId: 'doc', document: source }],
      [{ ...exportPage('doc', 0), burns: [makeBurn({ kind: 'redaction', rect: BOX })] }],
      { pictureOfPage, pixelProof: pixelProofOf(BOX) },
    );

    const written = await loadDocument(bytes);
    expect(fileText(bytes)).not.toContain('ABCD');
    expect(pageXObjects(written, 0)).toHaveLength(1);
  });
});
