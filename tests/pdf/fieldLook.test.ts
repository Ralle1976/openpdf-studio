/**
 * The look of a field an export keeps, for a value of more lines than one.
 *
 * The measure of the page is the measure of the export: the look the writer
 * lays into the kept form draws the lines the rule of the page made of the
 * value — the ones the user read on the page — and not the lines the
 * writer's library makes of them. The ask of the file stands: a field that
 * names no size keeps the zero of the auto, and the look names the size it
 * sank to.
 */
import {
  PDFBool,
  PDFDict,
  PDFDocument,
  PDFName,
  PDFStream,
  StandardFonts,
} from '@cantoo/pdf-lib';
import { describe, expect, it } from 'vitest';

import { fieldTextLayout } from '../../src/core/fieldLines';
import { exportPdf } from '../../src/pdf/export';
import {
  annotationSubtype,
  annotations,
  exportPage,
  extractText,
  streamContent,
} from './support';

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
  // and the lines of the look would not be the lines of this box.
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
 * The look of the widget the export wrote, read back out of the file.
 */
function lookOf(doc: PDFDocument): string {
  const widget = annotations(doc, 0).find((a) => annotationSubtype(a) === 'Widget');
  const look = widget!.lookup(PDFName.of('AP'), PDFDict).lookup(PDFName.of('N'), PDFStream);
  return streamContent(look);
}

/**
 * The lines the look draws: the texts of the Tj operators, in the order they
 * are drawn.
 */
function lookLines(content: string): string[] {
  return [
    ...content.matchAll(/(?:\((?:\.|[^\()])*\)|<[0-9A-Fa-f\s]+>)\s*Tj/g),
  ].map((match) => extractText(match[0]));
}

describe('the look of a value of more lines than one, kept in its form', () => {
  it('AT-X94 the kept form takes the lines the page wrapped and the size it sank to', async () => {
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
      { formValues: { doc: { 'note.body': value } }, flattenForms: false },
    );

    const written = await PDFDocument.load(bytes);
    expect(losses).toEqual([]);
    // The form stands: the field is kept with its value, and the file asks
    // for no reader redraw — every look was drawn.
    const field = written.getForm().getTextField('note.body');
    expect(field.getText()).toBe(value);
    expect(
      written.getForm().acroForm.dict.lookupMaybe(PDFName.of('NeedAppearances'), PDFBool),
    ).toBeUndefined();
    // The ask of the file stays the auto: the zero stands in the default
    // appearance, and the look names the size the rule of the page sank to.
    expect(field.acroField.getDefaultAppearance()).toBe('/Helv 0 Tf 0 0 0 rg');
    const content = lookOf(written);
    expect(lookLines(content)).toEqual([...expected.lines]);
    expect(content).toContain(`${expected.size} Tf`);
  });

  it('AT-X95 a field that names a size keeps it in the look, and the box cuts the rest', async () => {
    const source = await PDFDocument.load(await multilineDocument(11));
    const helv = await source.embedFont(StandardFonts.Helvetica);
    const value = Array.from({ length: 32 }, () => 'divider').join(' ');
    const expected = fieldTextLayout(
      value,
      { multiline: true, fontSize: 11 },
      RECT,
      (text, size) => helv.widthOfTextAtSize(text, size),
    );
    // The page holds only the lines whose baseline stands over the bottom of
    // the box; the rest ran past it and the export cut them the same way.
    const held = expected.lines.filter(
      (_, index) => expected.first - index * expected.lineHeight >= 0,
    );
    expect(held.length).toBeLessThan(expected.lines.length);

    const { bytes, losses } = await exportPdf(
      [{ docId: 'doc', document: source }],
      [exportPage('doc', 0)],
      { formValues: { doc: { 'note.body': value } }, flattenForms: false },
    );

    const written = await PDFDocument.load(bytes);
    expect(losses).toEqual([]);
    // The size the field names is named twice: in the ask of the file the
    // writer left standing, and in the look, which draws at the named size
    // instead of fitting one of its own.
    const field = written.getForm().getTextField('note.body');
    expect(field.acroField.getDefaultAppearance()).toContain('11 Tf');
    expect(lookOf(written)).toContain('11 Tf');
    expect(lookLines(lookOf(written))).toEqual(held);
  });

  it('AT-X96 a value the user broke into lines the look keeps as lines', async () => {
    const source = await PDFDocument.load(await multilineDocument());
    const value = 'first part\nsecond';

    const { bytes, losses } = await exportPdf(
      [{ docId: 'doc', document: source }],
      [exportPage('doc', 0)],
      { formValues: { doc: { 'note.body': value } }, flattenForms: false },
    );

    const written = await PDFDocument.load(bytes);
    expect(losses).toEqual([]);
    expect(lookLines(lookOf(written))).toEqual(['first part', 'second']);
  });

  it('AT-X97 the kept look draws its ink with the colour the field names', async () => {
    const source = await PDFDocument.load(await multilineDocument());
    // The appearance of the source names a red of its own; the value the user
    // typed stands in the file like any other.
    source
      .getForm()
      .getTextField('note.body')
      .acroField.setDefaultAppearance('/Helv 0 Tf 1 0 0 rg');
    const { bytes, losses } = await exportPdf(
      [{ docId: 'doc', document: source }],
      [exportPage('doc', 0)],
      { formValues: { doc: { 'note.body': 'first part\nsecond' } }, flattenForms: false },
    );

    const written = await PDFDocument.load(bytes);
    expect(losses).toEqual([]);
    // The colour travels twice: the appearance the export writes names it,
    // and the ink of the look it draws with the rule of the page paints it.
    const field = written.getForm().getTextField('note.body');
    expect(field.acroField.getDefaultAppearance()).toBe('/Helv 0 Tf 1 0 0 rg');
    expect(lookOf(written)).toContain('1 0 0 rg');
  });
});
