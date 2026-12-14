/**
 * PDF fixtures, generated in code.
 *
 * No binary blob is committed to the repository: every fixture is rebuilt from
 * `pdf-lib` on demand, which keeps the tree free of opaque artefacts and makes
 * the geometry of the fixtures readable.
 */
import {
  PDFArray,
  PDFDocument,
  PDFHexString,
  PDFName,
  PDFRawStream,
  PDFString,
  StandardFonts,
  rgb,
} from '@cantoo/pdf-lib';
import type { PDFFont, PDFObject, PDFPage, PDFRef } from '@cantoo/pdf-lib';

/**
 * The indirect reference of an object built by hand.
 *
 * pdf-lib writes an object that is registered once under its own number and
 * finds that number again afterwards.
 */
export function refOf(object: PDFObject, doc: PDFDocument): PDFRef {
  return doc.context.getObjectRef(object) ?? doc.context.register(object);
}

/** An A4 page that carries one line of text near its top. */
function labelledPage(doc: PDFDocument, font: PDFFont, label: string): PDFPage {
  const page = doc.addPage([595, 842]);
  page.drawText(label, { x: 72, y: 760, size: 24, font, color: rgb(0.1, 0.1, 0.1) });
  return page;
}

/** F1 — one blank 200x200 pt page. */
export async function blankOnePage(): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.addPage([200, 200]);
  return doc.save();
}

/** F2 — three A4 pages, each carrying one distinct line of text. */
export async function threePages(): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (const label of ['PAGE ONE', 'PAGE TWO', 'PAGE THREE']) {
    labelledPage(doc, font, label);
  }
  return doc.save();
}

/** F3 — five A4 pages with a distinct page size each. */
export async function fivePages(): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  for (let i = 0; i < 5; i += 1) {
    doc.addPage([100 + i * 200, 200]);
  }
  return doc.save();
}

/** F4 — two 300x300 pt pages. */
export async function twoDocs(): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.addPage([300, 300]);
  doc.addPage([300, 300]);
  return doc.save();
}

/** F5 — bytes that are definitely not a PDF. */
export function notAPdf(): Uint8Array {
  return new TextEncoder().encode('this is definitely not a pdf');
}

/**
 * F6 — a JPEG of one grey pixel, the one picture the suite does not build:
 * `pdf-lib` writes no JPEG, and a page written from a JPEG picture needs one.
 */
export const TINY_JPEG: Uint8Array = Buffer.from(
  '/9j/4AAQSkZJRgABAQEAYABgAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wAARCAABAAEDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/9oADAMBAAIRAxEAPwD3+iiigD//2Q==',
  'base64',
);

/** Three text lines on one A4 page, used for the line-detection tests. */
export async function threeTextLines(): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const page = doc.addPage([595, 842]);
  page.drawText('FIRST LINE OF TEXT', { x: 72, y: 760, size: 12, font });
  page.drawText('SECOND LINE OF TEXT', { x: 72, y: 740, size: 12, font });
  page.drawText('THIRD LINE OF TEXT', { x: 72, y: 720, size: 12, font });
  return doc.save();
}

/**
 * F6 — one page with an interactive form: a text field, a checkbox and a
 * dropdown.
 */
export async function formDocument(): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const page = doc.addPage([595, 842]);
  const form = doc.getForm();

  const text = form.createTextField('invoice.recipient');
  text.setText('ACME');
  text.addToPage(page, { x: 72, y: 700, width: 200, height: 20 });

  const box = form.createCheckBox('invoice.paid');
  box.check();
  box.addToPage(page, { x: 72, y: 660, width: 16, height: 16 });

  const choice = form.createDropdown('invoice.country');
  choice.setOptions(['Germany', 'France']);
  choice.select('Germany');
  choice.addToPage(page, { x: 72, y: 620, width: 120, height: 20 });

  return doc.save();
}

/** F7 — two blank pages, used for the export tests. */
export async function twoBlankPages(): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.addPage([595, 842]);
  doc.addPage([595, 842]);
  return doc.save();
}

/**
 * F7a — a radio group of two options, laid out as two widgets on one page.
 */
export async function radioDocument(): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const page = doc.addPage([595, 842]);
  const radio = doc.getForm().createRadioGroup('invoice.plan');
  radio.addOptionToPage('first', page, { x: 72, y: 700, width: 20, height: 20 });
  radio.addOptionToPage('second', page, { x: 72, y: 660, width: 20, height: 20 });
  radio.select('first');
  return doc.save();
}

/**
 * F7b — the radio of F7a whose first option is named `Option 1`, and whose
 * second widget names no state: a look a foreign writer left out.
 */
export async function unnamedStateDocument(): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const page = doc.addPage([595, 842]);
  const radio = doc.getForm().createRadioGroup('invoice.plan');
  radio.addOptionToPage('Option 1', page, { x: 72, y: 700, width: 20, height: 20 });
  radio.addOptionToPage('second', page, { x: 72, y: 660, width: 20, height: 20 });
  const widgets = radio.acroField.getWidgets();
  widgets[1]!.dict.delete(PDFName.of('AP'));
  return doc.save();
}

/**
 * F7c — one page with a text field whose look names a face of its own: the
 * default appearance speaks `/TiRo`, and the resources of the form answer
 * `TiRo` with the times face.
 */
export async function facedDocument(): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const page = doc.addPage([595, 842]);
  const form = doc.getForm();
  const field = form.createTextField('letter.body');
  field.addToPage(page, { x: 72, y: 700, width: 200, height: 20 });
  field.acroField.setDefaultAppearance('/TiRo 12 Tf 0 g');
  const times = doc.embedStandardFont(StandardFonts.TimesRoman);
  form.acroForm.dict.set(
    PDFName.of('DR'),
    doc.context.obj({ Font: doc.context.obj({ TiRo: times.ref }) }),
  );
  return doc.save();
}

/**
 * F8 — three pages inside a document that carries more than its pages: a
 * bookmark, an embedded file, page labels and a tag tree.
 */
export async function richDocument(): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const [first] = ['PAGE ONE', 'PAGE TWO', 'PAGE THREE'].map((label) => labelledPage(doc, font, label));

  const context = doc.context;
  const bookmark = context.obj({
    Title: PDFString.of('First'),
    Dest: [first!.ref, PDFName.of('XYZ'), null, null, null],
  });
  doc.catalog.set(
    PDFName.of('Outlines'),
    refOf(context.obj({ Type: PDFName.of('Outlines'), First: refOf(bookmark, doc) }), doc),
  );

  const notes = new TextEncoder().encode('notes');
  const file = context.obj({
    Type: PDFName.of('Filespec'),
    F: PDFString.of('notes.txt'),
    EF: context.obj({
      F: PDFRawStream.of(context.obj({ Type: PDFName.of('EmbeddedFile'), Length: notes.length }), notes),
    }),
  });
  const files = context.obj({ Names: [[PDFString.of('notes.txt'), refOf(file, doc)]] });
  doc.catalog.set(PDFName.of('Names'), refOf(context.obj({ EmbeddedFiles: refOf(files, doc) }), doc));

  // The first page is numbered `i`, the way a preface is.
  const labels = context.obj({ Nums: [0, context.obj({ S: PDFName.of('R') })] });
  doc.catalog.set(PDFName.of('PageLabels'), refOf(labels, doc));
  doc.catalog.set(PDFName.of('StructTreeRoot'), refOf(context.obj({ Type: PDFName.of('StructTreeRoot') }), doc));

  return doc.save();
}

/**
 * F9 — two pages with a form of the kinds the export does not write: a push
 * button, a radio group whose options lie on both pages and a signature field.
 * `signed` gives the signature a value.
 */
export async function specialKindsDocument(signed = true): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const page = labelledPage(doc, font, 'PAGE ONE');
  const second = labelledPage(doc, font, 'PAGE TWO ONLY');
  const form = doc.getForm();

  form.createButton('tools.reset').addToPage('Reset', page, { x: 400, y: 700, width: 80, height: 20 });
  const paid = form.createRadioGroup('invoice.paid');
  paid.addOptionToPage('Yes', page, { x: 72, y: 660, width: 16, height: 16 });
  paid.addOptionToPage('No', second, { x: 72, y: 660, width: 16, height: 16 });

  // pdf-lib has no signature field: the widget and its field are one dictionary, written by hand.
  const signer = doc.context.obj({
    Type: PDFName.of('Annot'),
    Subtype: PDFName.of('Widget'),
    FT: PDFName.of('Sig'),
    T: PDFString.of('contract.signer'),
    Rect: [72, 600, 200, 620],
    P: page.ref,
    ...(signed
      ? { V: { Type: PDFName.of('Sig'), ByteRange: [0, 10, 20, 30], Contents: PDFHexString.of('00') } }
      : {}),
  });
  page.node.addAnnot(refOf(signer, doc));
  form.acroForm.dict.lookupMaybe(PDFName.of('Fields'), PDFArray)?.push(refOf(signer, doc));

  return doc.save();
}
