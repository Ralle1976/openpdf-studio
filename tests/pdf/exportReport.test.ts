/**
 * What the export says about the file it wrote, and what the report brought
 * to light.
 *
 * The export builds a new file from the pages it was asked for. What hangs on
 * the document and not on its pages — the bookmarks, the attachments — was
 * left behind without a word, and so was a button the export does not write.
 * The picture of a redacted page replaced the page's content, but the copy
 * of the page itself stayed in the file, its text and its links included.
 */
import { PDFDict, PDFDocument, PDFName, PDFString } from '@cantoo/pdf-lib';
import { describe, expect, it } from 'vitest';

import { exportPdf } from '../../src/pdf/export';
import { formDocument, refOf, richDocument, specialKindsDocument, threePages } from '../fixtures';
import { dictionaries } from './objectModel';
import {
  annotationCount,
  annotationSubtype,
  annotations,
  exportPage,
  fileText,
  loadDocument,
  makeBurn,
  makeMarkup,
  makePng,
  pageXObjects,
} from './support';

/** An A4 page as a picture, the way a redaction leaves it. */
const PICTURE = { bytes: makePng(8, 8), format: 'png' as const, width: 595, height: 842 };

/** Puts a link annotation on the first page of a document. */
function addLink(doc: PDFDocument): void {
  const link = doc.context.obj({
    Type: PDFName.of('Annot'),
    Subtype: PDFName.of('Link'),
    Rect: [72, 100, 200, 120],
    A: { S: PDFName.of('URI'), URI: PDFString.of('https://example.org') },
  });
  doc.getPages()[0]!.node.addAnnot(refOf(link, doc));
}

/** A document of two pages whose radio group carries both options on the first. */
function chosenRadioDocument(): Promise<Uint8Array> {
  const build = async (): Promise<Uint8Array> => {
    const doc = await PDFDocument.create();
    const first = doc.addPage([595, 842]);
    doc.addPage([595, 842]);
    const radio = doc.getForm().createRadioGroup('invoice.plan');
    radio.addOptionToPage('first', first, { x: 72, y: 700, width: 20, height: 20 });
    radio.addOptionToPage('second', first, { x: 72, y: 660, width: 20, height: 20 });
    radio.select('first');
    return doc.save();
  };
  return build();
}

/** The dictionaries of a document that carry the given subtype. */
const ofSubtype = (doc: PDFDocument, subtype: string): PDFDict[] =>
  dictionaries(doc).filter((dict) => dict.get(PDFName.of('Subtype'))?.toString() === `/${subtype}`);

/** The dictionaries of a document that are a page. */
const pagesOf = (doc: PDFDocument): PDFDict[] =>
  dictionaries(doc).filter((dict) => dict.get(PDFName.of('Type'))?.toString() === '/Page');

describe('what an export says it left behind', () => {
  it('AT-X17 a plain document loses nothing', async () => {
    const source = await loadDocument(await threePages());

    const { losses } = await exportPdf([{ docId: 'plain', document: source }], [exportPage('plain', 0)]);

    expect(losses).toEqual([]);
  });

  it('AT-X17 names the bookmarks, the attachments, the page labels and the tags of the document', async () => {
    const source = await loadDocument(await richDocument());

    const { losses } = await exportPdf([{ docId: 'rich', document: source }], [exportPage('rich', 0)]);

    expect(losses).toEqual(['bookmarks', 'attachments', 'page-labels', 'tags']);
  });

  it('AT-X17 / AT-I19 writes the radio group of an exported page and names the button and the signature field', async () => {
    const source = await loadDocument(await specialKindsDocument());

    const { bytes, losses } = await exportPdf([{ docId: 'form', document: source }], [exportPage('form', 0)]);

    const written = await loadDocument(bytes);
    // The group travels with its page: its option stands in the form of the
    // export again, and the choice of the file — none — is carried as none.
    expect(written.getForm().getFields().map((field) => field.getName())).toEqual(['invoice.paid']);
    expect(written.getForm().getRadioGroup('invoice.paid').getSelected()).toBeUndefined();
    expect(losses).toEqual(['buttons', 'signature-fields', 'signatures']);
  });

  it('AT-X17 / AT-I20 names a signature only when the field is signed', async () => {
    const signed = await loadDocument(await specialKindsDocument());
    const empty = await loadDocument(await specialKindsDocument(false));

    const withSignature = await exportPdf([{ docId: 'signed', document: signed }], [exportPage('signed', 0)]);
    const withoutSignature = await exportPdf([{ docId: 'empty', document: empty }], [exportPage('empty', 0)]);

    expect(withSignature.losses).toContain('signatures');
    expect(withoutSignature.losses).toEqual(['buttons', 'signature-fields']);
  });

  it('AT-X17 a merge names the union over its documents, each once and in the fixed order', async () => {
    const rich = await loadDocument(await richDocument());
    const form = await loadDocument(await specialKindsDocument());

    const { losses } = await exportPdf(
      [{ docId: 'rich', document: rich }, { docId: 'form', document: form }],
      [exportPage('rich', 0), exportPage('form', 0), exportPage('rich', 1)],
    );

    expect(losses).toEqual([
      'bookmarks',
      'attachments',
      'page-labels',
      'tags',
      'buttons',
      'signature-fields',
      'signatures',
    ]);
  });

  it('AT-X17 a document that contributes no page names nothing', async () => {
    const rich = await loadDocument(await richDocument());
    const plain = await loadDocument(await threePages());

    const { losses } = await exportPdf(
      [{ docId: 'rich', document: rich }, { docId: 'plain', document: plain }],
      [exportPage('plain', 0)],
    );

    expect(losses).toEqual([]);
  });

  it('AT-X17 a page that is flattened and carries nothing loses nothing', async () => {
    const source = await loadDocument(await threePages());

    const { losses } = await exportPdf([{ docId: 'plain', document: source }], [
      { ...exportPage('plain', 0), raster: PICTURE },
    ]);

    expect(losses).toEqual([]);
  });

  it('AT-X17 / AT-I22 names the fields of a flattened page, and the links and notes beside them', async () => {
    const source = await loadDocument(await formDocument());
    addLink(source);

    const { bytes, losses } = await exportPdf([{ docId: 'form', document: source }], [
      { ...exportPage('form', 0), raster: PICTURE },
    ]);

    const written = await loadDocument(bytes);
    expect(written.getForm().getFields()).toEqual([]);
    expect(losses).toEqual(['fields-on-flattened-pages', 'annotations-on-flattened-pages']);
  });

  it('AT-X17 a field is named by its page when every page it lies on is flattened, and a radio group only when its choice is lost', async () => {
    // The button and the signature lie on the first page only, which the export
    // takes as a picture; the radio group has one option on each page, and the
    // option of the kept page carries the group and its choice.
    const source = await loadDocument(await specialKindsDocument());

    const { bytes, losses } = await exportPdf([{ docId: 'form', document: source }], [
      { ...exportPage('form', 0), raster: PICTURE },
      exportPage('form', 1),
    ]);

    const written = await loadDocument(bytes);
    expect(written.getForm().getField('invoice.paid')).toBeDefined();
    expect(losses).toEqual(['fields-on-flattened-pages']);
  });

  it('AT-X17 / AT-I27 names the choice of a radio group only when it does not travel', async () => {
    // The choice of the file names the option of the first page, but the export
    // keeps only the second one: no widget that travels speaks the choice.
    const chosen = await loadDocument(await specialKindsDocument());
    chosen.getForm().getRadioGroup('invoice.paid').select('Yes');

    const { losses } = await exportPdf([{ docId: 'chosen', document: chosen }], [exportPage('chosen', 1)]);

    expect(losses).toEqual(['buttons', 'radio-groups', 'signature-fields', 'signatures']);
  });

  it('AT-X17 / AT-I27 names a group whose widgets all stand on a page the export does not keep', async () => {
    // Both options of the group lie on the first of two pages; the export keeps
    // only the second one. The choice is gone with the page, and is named.
    const { losses } = await exportPdf(
      [{ docId: 'gone', document: await loadDocument(await chosenRadioDocument()) }],
      [exportPage('gone', 1)],
    );

    expect(losses).toEqual(['radio-groups']);
  });
});

describe('a page that is flattened', () => {
  it('AT-B10 is made anew and takes nothing of the source page', async () => {
    const source = await loadDocument(await threePages());
    addLink(source);

    const { bytes } = await exportPdf(
      [{ docId: 'plain', document: source }],
      [{ ...exportPage('plain', 0, 0, [makeMarkup()], [makeBurn()]), raster: PICTURE }],
    );

    const written = await loadDocument(bytes);
    const [page] = written.getPages();
    expect(written.getPageCount()).toBe(1);
    expect(page!.getSize()).toEqual({ width: 595, height: 842 });
    expect(page!.getRotation().angle).toBe(0);

    // The text of the source and its link are gone; the picture, the markup of
    // the workbench and the ink stay.
    const text = fileText(bytes);
    expect(text).not.toContain('PAGE ONE');
    expect(text).toContain('Approved');
    expect(annotations(written, 0).map(annotationSubtype)).toEqual(['Highlight']);
    expect(pageXObjects(written, 0)).toHaveLength(1);
  });

  it('AT-B10 keeps the size of the source page, and the rotation it was shown at', async () => {
    const source = await loadDocument(await threePages());

    const { bytes } = await exportPdf([{ docId: 'plain', document: source }], [
      { ...exportPage('plain', 0, 90), raster: { bytes: makePng(8, 12), format: 'png' as const, width: 842, height: 595 } },
    ]);

    const [page] = (await loadDocument(bytes)).getPages();
    expect(page!.getSize()).toEqual({ width: 842, height: 595 });
    expect(page!.getRotation().angle).toBe(0);
  });
});

describe('the pages that are not exported', () => {
  it('AT-X19 are neither a page of the file nor an object nobody points at', async () => {
    const source = await loadDocument(await threePages());

    const { bytes } = await exportPdf([{ docId: 'plain', document: source }], [exportPage('plain', 0)]);

    const text = fileText(bytes);
    expect(text).toContain('PAGE ONE');
    expect(text).not.toContain('PAGE TWO');
    expect(text).not.toContain('PAGE THREE');
    expect(pagesOf(await loadDocument(bytes))).toHaveLength(1);
  });

  it('AT-X19 are not pulled in by a widget that lies on them', async () => {
    // The radio group has one option on the exported page and one on the page
    // that is not.
    const source = await loadDocument(await specialKindsDocument());

    const { bytes } = await exportPdf([{ docId: 'form', document: source }], [exportPage('form', 0)]);

    expect(fileText(bytes)).not.toContain('PAGE TWO ONLY');
    expect(pagesOf(await loadDocument(bytes))).toHaveLength(1);
  });

  it('AT-X19 leave no object behind that nobody points at', async () => {
    // The widgets of the source are replaced by the ones the export writes.
    const source = await loadDocument(await formDocument());

    const { bytes } = await exportPdf([{ docId: 'form', document: source }], [exportPage('form', 0)]);

    const written = await loadDocument(bytes);
    expect(ofSubtype(written, 'Widget')).toHaveLength(3);
    expect(ofSubtype(written, 'Link')).toEqual([]);
  });
});

describe('a value the standard font does not carry', () => {
  it('AT-I21 keeps its value and its widget on the page, and marks the form for the reader to draw', async () => {
    const source = await loadDocument(await formDocument());

    const { bytes } = await exportPdf([{ docId: 'form', document: source }], [exportPage('form', 0)], {
      formValues: { form: { 'invoice.recipient': 'Zähler ✓' } },
    });

    const written = await loadDocument(bytes);
    const form = written.getForm();
    expect(form.getTextField('invoice.recipient').getText()).toBe('Zähler ✓');
    // The three fields of the document have a widget each; the one that could
    // not be drawn has no look.
    expect(annotationCount(written, 0)).toBe(3);
    expect(annotations(written, 0).filter((annotation) => !annotation.has(PDFName.of('AP')))).toHaveLength(1);
    expect(form.acroForm.dict.get(PDFName.of('NeedAppearances'))?.toString()).toBe('true');
  });
});
