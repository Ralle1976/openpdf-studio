import { PDFArray, PDFDict, PDFDocument, PDFName, PDFNumber, PDFRef, PDFString } from '@cantoo/pdf-lib';
import { describe, expect, it } from 'vitest';

import { exportPdf } from '../../src/pdf/export';
import * as hidden from '../../src/pdf/hiddenFlags';
import { sanitizeDocument } from '../../src/pdf/sanitize';
import { sweepUnreachable } from '../../src/pdf/sweep';
import { HIDING_FLAGS } from '../../src/pdf/widgetVisibility';
import { exportPage, loadDocument } from './support';

const FIELDS = PDFName.of('Fields');
const FLAGS = PDFName.of('F');
const KIDS = PDFName.of('Kids');
const RECT = PDFName.of('Rect');
const SUBTYPE = PDFName.of('Subtype');

async function documentWithHiddenAnnotations() {
  const doc = await PDFDocument.create();
  const page = doc.addPage([300, 300]);
  for (const [index, flag] of [1, 2, 32].entries()) {
    const annotation = doc.context.obj({
      Type: 'Annot',
      Subtype: 'Text',
      Rect: [20, 20 + index * 30, 60, 40 + index * 30],
      Contents: `hidden-${index}`,
      F: PDFNumber.of(flag),
    });
    page.node.addAnnot(doc.context.register(annotation));
  }
  return doc;
}

/** A page with a note and the popup the note is read in, both listed on the page. */
async function documentWithAPopup(noteFlags: number, popupFlags: number, subtypeUnderAReference = false) {
  const doc = await PDFDocument.create();
  const page = doc.addPage([300, 300]);
  const note = doc.context.register(
    doc.context.obj({
      Type: 'Annot',
      Subtype: 'Text',
      Rect: [20, 20, 40, 40],
      Contents: PDFString.of('the words of the note'),
      F: PDFNumber.of(noteFlags),
    }),
  );
  const popup = doc.context.register(
    doc.context.obj({
      Type: 'Annot',
      // The subtype can stand under a number of its own instead of in the mark.
      Subtype: subtypeUnderAReference ? doc.context.register(PDFName.of('Popup')) : PDFName.of('Popup'),
      Rect: [50, 50, 150, 100],
      Open: true,
      Parent: note,
      F: PDFNumber.of(popupFlags),
    }),
  );
  doc.context.lookup(note, PDFDict).set(PDFName.of('Popup'), popup);
  page.node.addAnnot(note);
  page.node.addAnnot(popup);
  return doc;
}

/** A text field with two widgets on the page, the first of them hidden. */
async function documentWithASharedField() {
  const doc = await PDFDocument.create();
  const page = doc.addPage([300, 300]);
  const field = doc.context.register(
    doc.context.obj({ FT: 'Tx', T: PDFString.of('shared'), V: PDFString.of('kept value') }),
  );
  const kids: PDFRef[] = [];
  for (const [index, flag] of [2, 4].entries()) {
    const widget = doc.context.register(
      doc.context.obj({
        Type: 'Annot',
        Subtype: 'Widget',
        Rect: [20, 20 + index * 40, 120, 40 + index * 40],
        Parent: field,
        F: PDFNumber.of(flag),
      }),
    );
    kids.push(widget);
    page.node.addAnnot(widget);
  }
  doc.context.lookup(field, PDFDict).set(KIDS, doc.context.obj(kids));
  doc.getForm().acroForm.dict.set(FIELDS, doc.context.obj([field]));
  return doc;
}

/** A hidden note and the reply a reader shows under it. */
async function documentWithAReply() {
  const doc = await PDFDocument.create();
  const page = doc.addPage([300, 300]);
  const note = doc.context.register(
    doc.context.obj({
      Type: 'Annot',
      Subtype: 'Text',
      Rect: [20, 20, 40, 40],
      Contents: PDFString.of('the words of the note'),
      F: PDFNumber.of(2),
    }),
  );
  const reply = doc.context.register(
    doc.context.obj({
      Type: 'Annot',
      Subtype: 'Text',
      Rect: [60, 20, 80, 40],
      Contents: PDFString.of('a reply'),
      IRT: note,
      F: PDFNumber.of(4),
    }),
  );
  page.node.addAnnot(note);
  page.node.addAnnot(reply);
  return doc;
}

/**
 * The subtypes of every annotation a written file still carries under a
 * hiding flag, wherever the file keeps them: on a page or behind another mark.
 * The flag is read the way a reader reads it, through a reference too.
 */
async function hiddenInFile(bytes: Uint8Array): Promise<string[]> {
  const doc = await PDFDocument.load(bytes);
  const left: string[] = [];
  for (const [, object] of doc.context.enumerateIndirectObjects()) {
    if (!(object instanceof PDFDict) || !object.has(SUBTYPE) || !object.has(RECT)) continue;
    const flags = object.lookupMaybe(FLAGS, PDFNumber);
    if (flags && (flags.asNumber() & HIDING_FLAGS) !== 0) {
      left.push(object.lookupMaybe(SUBTYPE, PDFName)?.decodeText() ?? String(object.get(SUBTYPE)));
    }
  }
  return left;
}

/** The file an export writes: the strip, the sweep of what nothing names, the bytes. */
async function writtenAfterStrip(doc: PDFDocument): Promise<Uint8Array> {
  hidden.stripHiddenAnnotations(doc);
  sweepUnreachable(doc);
  return doc.save();
}

describe('the hidden-information report and explicit strip', () => {
  it('AT-G01 counts Invisible, Hidden and NoView annotations in the written file', async () => {
    const doc = await documentWithHiddenAnnotations();

    expect(hidden.hiddenAnnotationsOf(doc)).toBe(3);
  });

  it('AT-G02 removes hidden annotations only when the caller explicitly asks for the strip', async () => {
    const doc = await documentWithHiddenAnnotations();

    hidden.stripHiddenAnnotations(doc);
    // The export sweeps what nothing leads to before it counts: a mark the
    // strip took off its page is out of the file only after that.
    sweepUnreachable(doc);

    expect(hidden.hiddenAnnotationsOf(doc)).toBe(0);
    expect(doc.getPages()[0]!.node.Annots()?.size() ?? 0).toBe(0);
  });

  it('AT-G02 takes a hidden note out of the file together with the popup that showed it', async () => {
    expect(await hiddenInFile(await writtenAfterStrip(await documentWithAPopup(2, 4)))).toEqual([]);
  });

  it('AT-G02 leaves no hidden popup in the file behind a note that stays', async () => {
    const written = await loadDocument(await writtenAfterStrip(await documentWithAPopup(4, 2)));

    expect(await hiddenInFile(await written.save())).toEqual([]);
    expect(written.getPages()[0]!.node.Annots()?.size()).toBe(1);
  });

  it('AT-G02 cuts the reply link to a note it took out', async () => {
    const written = await loadDocument(await writtenAfterStrip(await documentWithAReply()));

    expect(await hiddenInFile(await written.save())).toEqual([]);
    // The reply says something of its own and stays on the page.
    expect(written.getPages()[0]!.node.Annots()?.size()).toBe(1);
  });

  it('AT-G02 takes a hidden widget out of the field it shares with a visible one', async () => {
    const written = await loadDocument(await writtenAfterStrip(await documentWithASharedField()));

    const fields = written.getForm().getFields();
    expect(fields.map((field) => field.getName())).toEqual(['shared']);
    expect(fields[0]!.acroField.dict.lookupMaybe(KIDS, PDFArray)?.size()).toBe(1);
    expect(await hiddenInFile(await written.save())).toEqual([]);
  });

  it('AT-G02 strips a note and its popup from the page an export copies', async () => {
    const source = await loadDocument(await (await documentWithAPopup(2, 4)).save());
    const options = [{ docId: 'notes', document: source }];
    const pages = [exportPage('notes', 0)];

    expect((await exportPdf(options, pages)).hiddenAnnotations).toBe(1);
    const stripped = await exportPdf(options, pages, { stripHiddenAnnotations: true });

    expect(stripped.hiddenAnnotations).toBe(0);
    expect(await hiddenInFile(stripped.bytes)).toEqual([]);
  });

  it('AT-G01 counts a hidden annotation the page no longer lists but the file still carries', async () => {
    const doc = await documentWithAPopup(2, 4);
    const page = doc.getPages()[0]!;
    page.node.Annots()!.remove(0);
    sweepUnreachable(doc);

    expect(hidden.hiddenAnnotationsOf(doc)).toBe(1);
  });

  it('AT-G02 refuses the file while a hidden mark stays in it behind a link the strip does not know', async () => {
    const doc = await PDFDocument.create();
    const page = doc.addPage([300, 300]);
    const mark = doc.context.register(
      doc.context.obj({
        Type: 'Annot',
        Subtype: 'Text',
        Rect: [20, 20, 40, 40],
        Contents: PDFString.of('the words of the note'),
        F: PDFNumber.of(2),
      }),
    );
    const other = doc.context.register(
      doc.context.obj({ Type: 'Annot', Subtype: 'Text', Rect: [60, 20, 80, 40], F: PDFNumber.of(4), Clues: mark }),
    );
    page.node.addAnnot(mark);
    page.node.addAnnot(other);
    const options = [{ docId: 'notes', document: doc }];
    const pages = [exportPage('notes', 0)];

    expect((await exportPdf(options, pages)).hiddenAnnotations).toBe(1);
    await expect(exportPdf(options, pages, { stripHiddenAnnotations: true })).rejects.toThrow(
      /no file was written/,
    );
  });

  it('AT-X108 reads the hiding flag through a reference', async () => {
    const doc = await PDFDocument.create();
    const page = doc.addPage([300, 300]);
    // The flag stands under a number of its own, as a file can write it.
    const flags = doc.context.register(PDFNumber.of(2));
    page.node.addAnnot(
      doc.context.register(
        doc.context.obj({
          Type: 'Annot',
          Subtype: 'Text',
          Rect: [20, 20, 40, 40],
          Contents: 'under a number of its own',
          F: flags,
        }),
      ),
    );

    expect(hidden.hiddenAnnotationsOf(doc)).toBe(1);
    const written = await writtenAfterStrip(doc);
    expect(hidden.hiddenAnnotationsOf(doc)).toBe(0);
    expect(await hiddenInFile(written)).toEqual([]);
  });

  it('Issue #146 takes a popup with its note when its subtype stands under a reference', async () => {
    const written = await loadDocument(await writtenAfterStrip(await documentWithAPopup(2, 4, true)));

    expect(written.getPages()[0]!.node.Annots()?.size() ?? 0).toBe(0);
  });

  it('Issue #146 takes an attachment out of a sanitized file when its subtype stands under a reference', async () => {
    const doc = await PDFDocument.create();
    const page = doc.addPage([300, 300]);
    page.node.addAnnot(
      doc.context.register(
        doc.context.obj({
          Type: 'Annot',
          Subtype: doc.context.register(PDFName.of('FileAttachment')),
          Rect: [20, 20, 40, 40],
          FS: { Type: 'Filespec', F: 'secret.txt' },
        }),
      ),
    );

    const report = sanitizeDocument(doc, [], {
      metadata: false,
      hiddenAnnotations: false,
      hiddenLayers: false,
      attachmentsAndScripts: true,
      privateData: false,
    });

    expect(report.attachmentsRemoved).toBe(1);
    expect(page.node.has(PDFName.of('Annots'))).toBe(false);
  });
});

/** A page with a note that belongs to a layer the document keeps hidden. */
async function documentWithALayerHiddenNote() {
  const doc = await PDFDocument.create();
  const page = doc.addPage([300, 300]);
  const group = doc.context.register(
    doc.context.obj({ Type: 'OCG', Name: PDFString.of('InternalReview') }),
  );
  doc.catalog.set(PDFName.of('OCProperties'), doc.context.obj({ OCGs: [group], D: { OFF: [group] } }));
  page.node.addAnnot(
    doc.context.register(
      doc.context.obj({
        Type: 'Annot',
        Subtype: 'Text',
        Rect: [20, 20, 40, 40],
        Contents: PDFString.of('the words of the note'),
        OC: group,
      }),
    ),
  );
  return doc;
}

const HIDDEN_LAYERS = new Set(['InternalReview']);

describe('the annotation a hidden layer hides', () => {
  it('AT-X110 counts and takes an annotation of a hidden layer, and only when the layer is named', async () => {
    const doc = await documentWithALayerHiddenNote();

    expect(hidden.hiddenAnnotationsOf(doc)).toBe(0);
    expect(hidden.hiddenAnnotationsOf(doc, HIDDEN_LAYERS)).toBe(1);

    hidden.stripHiddenAnnotations(doc, HIDDEN_LAYERS);
    sweepUnreachable(doc);

    expect(hidden.hiddenAnnotationsOf(doc, HIDDEN_LAYERS)).toBe(0);
    expect(doc.getPages()[0]!.node.Annots()?.size() ?? 0).toBe(0);
  });

  it('Issue #148 names a layer-hidden annotation in the report of a plain export, and takes it out on request', async () => {
    const source = await loadDocument(await (await documentWithALayerHiddenNote()).save());
    const options = [{ docId: 'notes', document: source }];
    const pages = [exportPage('notes', 0)];

    expect((await exportPdf(options, pages)).hiddenAnnotations).toBe(1);
    const stripped = await exportPdf(options, pages, { stripHiddenAnnotations: true });

    expect(stripped.hiddenAnnotations).toBe(0);
    const written = await loadDocument(stripped.bytes);
    expect(written.getPages()[0]!.node.Annots()?.size() ?? 0).toBe(0);
  });

  it('Issue #148 refuses the file while a layer-hidden mark stays in it behind a link the strip does not know', async () => {
    const doc = await documentWithALayerHiddenNote();
    const page = doc.getPages()[0]!;
    const mark = page.node.lookupMaybe(PDFName.of('Annots'), PDFArray)!.get(0);
    page.node.addAnnot(
      doc.context.register(
        doc.context.obj({ Type: 'Annot', Subtype: 'Text', Rect: [60, 20, 80, 40], F: PDFNumber.of(4), Clues: mark }),
      ),
    );
    const options = [{ docId: 'notes', document: doc }];
    const pages = [exportPage('notes', 0)];

    expect((await exportPdf(options, pages)).hiddenAnnotations).toBe(1);
    await expect(exportPdf(options, pages, { stripHiddenAnnotations: true })).rejects.toThrow(
      /no file was written/,
    );
  });
});
