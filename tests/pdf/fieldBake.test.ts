/**
 * The bake of a value of more lines than one.
 *
 * The flattening draws a multiline value with the rule of the page, so the
 * file carries the lines the user read on the page. A field that names a
 * size of its own keeps it, and the box cuts what runs past it. A shaped
 * value stays with the reader (AT-X64, held in form.test.ts).
 */
import {
  PDFBool,
  PDFDocument,
  PDFName,
  StandardFonts,
} from '@cantoo/pdf-lib';
import { describe, expect, it } from 'vitest';

import { fieldTextLayout } from '../../src/core/fieldLines';
import { exportPdf } from '../../src/pdf/export';
import { exportPage, extractText, pageContent } from './support';

/** The box of the widget of the fixture and of the expectation. */
const RECT = { x: 72, y: 600, width: 200, height: 60 };

/**
 * A document with one multiline text field. The appearance names what the
 * test asks it to name: the zero of the format when no size is given, the
 * size itself when one is.
 */
async function multilineDocument(size?: number): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const page = doc.addPage([595, 842]);
  const note = doc.getForm().createTextField('note.body');
  note.enableMultiline();
  // The box of the fixture is the box the test placed: a widget of the
  // library without a border of its own grows half a point on every side,
  // and the lines of the bake would not be the lines of this box.
  note.addToPage(page, { ...RECT, borderWidth: 0, backgroundColor: undefined, borderColor: undefined });
  const da = size === undefined ? '/Helv 0 Tf 0 g' : `/Helv ${size} Tf 0 g`;
  note.acroField.setDefaultAppearance(da);
  // The saving of the library lays the look of a field out anew and speaks
  // the size it fitted itself. The fixture asks for its own word to stand:
  // the file of the source carries the ask of the test, not the fitted size
  // of the library.
  return doc.save({ updateFieldAppearances: false });
}

/**
 * The lines the bake draws, read back out of the content of the page: the
 * texts of the Tj operators, in the order they are drawn.
 */
function bakedLines(content: string): string[] {
  return [
    ...content.matchAll(/(?:\((?:\\.|[^\\()])*\)|<[0-9A-Fa-f\s]+>)\s*Tj/g),
  ].map((match) => extractText(match[0]));
}

describe('the bake of a value of more lines than one', () => {
  it('AT-X78 the bake takes the lines the page wrapped and the size it sank to', async () => {
    const source = await PDFDocument.load(await multilineDocument());
    const helv = await source.embedFont(StandardFonts.Helvetica);
    const value = Array.from({ length: 20 }, () => 'divider').join(' ');
    const expected = fieldTextLayout(
      value,
      { multiline: true, fontSize: null },
      RECT,
      (text, size) => helv.widthOfTextAtSize(text, size),
    );

    const { bytes, losses } = await exportPdf(
      [{ docId: 'doc', document: source }],
      [exportPage('doc', 0)],
      { formValues: { doc: { 'note.body': value } }, flattenForms: true },
    );

    const written = await PDFDocument.load(bytes);
    expect(written.getForm().getFields()).toHaveLength(0);
    expect(losses).toEqual([]);
    expect(
      written.getForm().acroForm.dict.lookupMaybe(PDFName.of('NeedAppearances'), PDFBool),
    ).toBeUndefined();
    const content = pageContent(written, 0);
    expect(bakedLines(content)).toEqual([...expected.lines]);
    // The size of the bake is the one the rule of the page sank to; the name
    // the page carries the face under is the page's own.
    expect(content).toContain(`${expected.size} Tf`);
  });

  it('AT-X79 a field that names a size keeps it, and the box cuts the rest', async () => {
    const source = await PDFDocument.load(await multilineDocument(11));
    const helv = await source.embedFont(StandardFonts.Helvetica);
    const value = Array.from({ length: 32 }, () => 'divider').join(' ');
    const expected = fieldTextLayout(
      value,
      { multiline: true, fontSize: 11 },
      RECT,
      (text, size) => helv.widthOfTextAtSize(text, size),
    );
    // The lines the box holds: the ones whose baseline stands inside it.
    const held = expected.lines.filter(
      (_, index) => expected.first - index * expected.lineHeight >= 0,
    );
    const cut = expected.lines.length - held.length;

    const { bytes, losses } = await exportPdf(
      [{ docId: 'doc', document: source }],
      [exportPage('doc', 0)],
      { formValues: { doc: { 'note.body': value } }, flattenForms: true },
    );

    const written = await PDFDocument.load(bytes);
    expect(written.getForm().getFields()).toHaveLength(0);
    expect(losses).toEqual([]);
    const content = pageContent(written, 0);
    expect(bakedLines(content)).toEqual(held);
    // A line the box cannot hold is absent, not hidden: the lines of the box
    // are the ones the rule of the page holds, and the file has no more.
    expect(cut).toBeGreaterThan(0);
    const beyond = expected.lines[held.length] ?? '';
    expect(beyond).not.toBe('');
  });

  it('AT-X80 a value the user broke into lines the file keeps as lines', async () => {
    const source = await PDFDocument.load(await multilineDocument());
    const value = 'first part\nsecond';

    const { bytes, losses } = await exportPdf(
      [{ docId: 'doc', document: source }],
      [exportPage('doc', 0)],
      { formValues: { doc: { 'note.body': value } }, flattenForms: true },
    );

    const written = await PDFDocument.load(bytes);
    expect(written.getForm().getFields()).toHaveLength(0);
    expect(losses).toEqual([]);
    expect(bakedLines(pageContent(written, 0))).toEqual(['first part', 'second']);
  });
});
