/**
 * What a kept widget brings along from its document (#163).
 *
 * A button or a signature widget stays on an exported page for its look
 * alone. Its dictionary names the field it belongs to in `/Parent`, and the
 * field names its parent, up to a copy of the AcroForm of the source: with
 * every field of the source - on the pages that were not exported too - and
 * every value. The export takes the chain off the widgets it keeps before the
 * sweep, and refuses a file that carries a second form beside its own.
 */
import { PDFDict, PDFDocument, PDFName } from '@cantoo/pdf-lib';
import { describe, expect, it } from 'vitest';

import { loadPdf } from '../../src/pdf/document';
import { exportPdf } from '../../src/pdf/export';
import { foreignForms } from '../../src/pdf/sweep';
import { dictionaries, snapshot } from './objectModel';
import { annotationCount, exportPage, loadDocument, makeBurn } from './support';

const SECRET = 'SECRET-VALUE-ON-EXCLUDED-PAGE';
/** pdf-lib writes a text as UTF-16 in hexadecimal digits; that is the form a file is searched for. */
const SECRET_HEX = Buffer.from(SECRET, 'utf16le').swap16().toString('hex').toUpperCase();
const FIELDS = PDFName.of('Fields');
const PARENT = PDFName.of('Parent');
const BOX = { x: 60, y: 580, width: 250, height: 100 };

/** The AcroForm of the document: what the chain of a widget leads up to. */
const acroFormOf = (doc: PDFDocument): PDFDict => doc.catalog.lookup(PDFName.of('AcroForm'), PDFDict);

/**
 * Two pages with a button on the first. Where `chained` stands, the field of
 * the button names the AcroForm of the document as its parent. A text field
 * that carries the secret lies on the first page or on the second.
 */
async function twoPages(chained: boolean, secretOnFirst: boolean): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const [first, second] = [doc.addPage([595, 842]), doc.addPage([595, 842])];
  const form = doc.getForm();
  const button = form.createButton('btn');
  button.addToPage('Go', first, { x: 50, y: 700, width: 80, height: 30 });
  if (chained) button.acroField.dict.set(PARENT, acroFormOf(doc));
  const note = form.createTextField('note');
  note.setText(SECRET);
  note.addToPage(secretOnFirst ? first : second, { x: 72, y: 600, width: 200, height: 60 });
  return doc.save();
}

describe('the chain of a kept widget', () => {
  it('AT-X109 leaves the form of a page that was not exported out of the file, whatever a kept widget names', async () => {
    const source = await loadPdf(await twoPages(true, false));
    const { bytes } = await exportPdf([{ docId: 'a', document: source }], [exportPage('a', 0)]);
    const out = await loadDocument(bytes);

    // The button stays on the page for its look alone, and the one form of the file has no field.
    expect(annotationCount(out, 0)).toBeGreaterThan(0);
    expect(snapshot(out).toUpperCase()).not.toContain(SECRET_HEX);
    expect(out.getForm().getFields()).toEqual([]);
    expect(dictionaries(out).filter((dict) => dict.has(FIELDS))).toHaveLength(1);
    expect(foreignForms(out)).toBe(0);
  });

  it('AT-X109 carries no field of a page that was not exported where the kept widget names no form', async () => {
    const source = await loadPdf(await twoPages(false, false));
    const { bytes } = await exportPdf([{ docId: 'a', document: source }], [exportPage('a', 0)]);
    const out = await loadDocument(bytes);

    expect(annotationCount(out, 0)).toBeGreaterThan(0);
    expect(snapshot(out).toUpperCase()).not.toContain(SECRET_HEX);
    expect(foreignForms(out)).toBe(0);
  });

  it('AT-X109 leaves the value of a field under a redaction box out of the file, whatever a kept widget beside it names', async () => {
    const source = await loadPdf(await twoPages(true, true));
    const { bytes } = await exportPdf([{ docId: 'a', document: source }], [exportPage('a', 0, 0, [], [makeBurn({ kind: 'redaction', rect: BOX })])]);
    const out = await loadDocument(bytes);

    expect(snapshot(out).toUpperCase()).not.toContain(SECRET_HEX);
    // The field under the box stays on its page, blank.
    const note = out.getForm().getTextField('note');
    expect(note.getText() ?? '').toBe('');
    expect(dictionaries(out).filter((dict) => dict.has(FIELDS))).toHaveLength(1);
    expect(foreignForms(out)).toBe(0);
  });

  it('AT-X109 keeps the value of a field beside a redaction box, and the widget that names the form', async () => {
    const beside = { x: 60, y: 60, width: 250, height: 100 };
    const source = await loadPdf(await twoPages(true, true));
    const { bytes } = await exportPdf([{ docId: 'a', document: source }], [exportPage('a', 0, 0, [], [makeBurn({ kind: 'redaction', rect: beside })])]);
    const out = await loadDocument(bytes);

    // The field is written anew by the export, under the form of the file.
    expect(out.getForm().getFields().map((field) => field.getName())).toEqual(['note']);
    expect(foreignForms(out)).toBe(0);
  });
});

describe('a second form in the file', () => {
  it('AT-X110 counts every form the trailer leads to beside the one the catalog names', async () => {
    const doc = await PDFDocument.create();
    doc.getForm().createTextField('own');
    expect(foreignForms(doc)).toBe(0);

    doc.catalog.set(PDFName.of('Noticed'), doc.context.obj({ Fields: [] }));
    expect(foreignForms(doc)).toBe(1);

    // What nothing in the file points at is not in the file.
    doc.catalog.delete(PDFName.of('Noticed'));
    expect(foreignForms(doc)).toBe(0);
  });

  it('AT-X110 refuses to write a file that carries a second form beside its own, and names it', async () => {
    const doc = await PDFDocument.create();
    const [first, second] = [doc.addPage([595, 842]), doc.addPage([595, 842])];
    const note = doc.getForm().createTextField('note');
    note.addToPage(second, { x: 72, y: 600, width: 200, height: 60 });
    note.setText(SECRET);
    // A mark that is no widget names the form as its parent: the strip of the
    // widget chains does not look at it, and the page brings the form along.
    const mark = doc.context.register(
      doc.context.obj({ Type: 'Annot', Subtype: 'Square', Rect: [50, 700, 130, 730], Parent: acroFormOf(doc) }),
    );
    first.node.set(PDFName.of('Annots'), doc.context.obj([mark]));
    const source = await loadPdf(await doc.save());

    await expect(exportPdf([{ docId: 'a', document: source }], [exportPage('a', 0)])).rejects.toThrow(/second form/);
  });
});
