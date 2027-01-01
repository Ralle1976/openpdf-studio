import { PDFDict, PDFDocument, PDFName, PDFRawStream, PDFString } from '@cantoo/pdf-lib';
import { describe, expect, it } from 'vitest';

import { EMPTY_METADATA } from '../../src/core/metadata';
import { exportPdf } from '../../src/pdf/export';
import { stripHiddenAnnotations } from '../../src/pdf/hiddenFlags';
import { loadPdf } from '../../src/pdf/document';
import { readMetadata } from '../../src/pdf/metadata';
import { decodedFile } from './objectModel';
import { exportPage } from './support';

const REMOVE_EVERYTHING = {
  metadata: true,
  hiddenAnnotations: true,
  hiddenLayers: true,
  attachmentsAndScripts: true,
  privateData: true,
};

/** A page whose layer the document keeps hidden under the name `InternalReview`. */
async function documentWithAHiddenLayer() {
  const doc = await PDFDocument.create();
  const page = doc.addPage([300, 300]);
  const group = doc.context.register(
    doc.context.obj({ Type: 'OCG', Name: PDFString.of('InternalReview') }),
  );
  doc.catalog.set(PDFName.of('OCProperties'), doc.context.obj({ OCGs: [group], D: { OFF: [group] } }));
  return { doc, page, group };
}

/** The file an export of the document writes with the bundle on, `options` laid over it. */
async function sanitized(doc: PDFDocument, options: Record<string, unknown> = {}) {
  const loaded = await loadPdf(await doc.save());
  return exportPdf([{ docId: 'a', document: loaded }], [exportPage('a', 0)], {
    sanitize: { ...REMOVE_EVERYTHING, ...options },
  });
}

describe('the layers a file writes without a /Properties entry (AT-X107)', () => {
  // The pages of these documents name no layer in /Properties: the group
  // stands in the content stream itself.
  async function withSpan(content: string) {
    const { doc } = await documentWithAHiddenLayer();
    doc.getPages()[0]!.node.set(PDFName.of('Contents'), doc.context.stream(content));
    return doc;
  }

  it('Issue #145 takes the span of a group written straight into the stream out with its layer', async () => {
    const doc = await withSpan(
      'BT (PUBLIC) Tj ET /OC << /Type /OCG /Name (InternalReview) >> BDC BT (SECRET INLINE) Tj ET EMC',
    );

    const exported = await sanitized(doc);
    const bytes = exported.bytes;

    expect(exported.sanitizeReport!.hiddenLayersRemoved).toBe(1);
    expect(decodedFile(bytes)).toContain('PUBLIC');
    expect(decodedFile(bytes)).not.toContain('SECRET INLINE');
  });

  it('Issue #145 reads the name of such a group out of a hex string too', async () => {
    const doc = await withSpan(
      '/OC << /Type /OCG /Name <496E7465726E616C526576696577> >> BDC BT (SECRET INLINE) Tj ET EMC',
    );

    const exported = await sanitized(doc);

    expect(decodedFile(exported.bytes)).not.toContain('SECRET INLINE');
  });

  it('Issue #145 leaves the span of a group that is not hidden in the page', async () => {
    const doc = await withSpan('/OC << /Type /OCG /Name (Draft) >> BDC BT (DRAFT NOTE) Tj ET EMC');

    const exported = await sanitized(doc);

    expect(decodedFile(exported.bytes)).toContain('DRAFT NOTE');
  });

  it('Issue #145 refuses the file when a group written into the stream carries no name', async () => {
    const doc = await withSpan('/OC << /Type /OCMD /OCGs [3 0 R] /P /All >> BDC BT (NAMELESS) Tj ET EMC');

    await expect(sanitized(doc)).rejects.toThrow(/cannot name/);
  });
});

describe('the annotation of a hidden layer in a sanitized file (AT-X110)', () => {
  it('Issue #148 takes the annotation out with the layer, whatever the switch of the annotations says', async () => {
    for (const hiddenAnnotations of [true, false]) {
      const { doc, page, group } = await documentWithAHiddenLayer();
      page.node.addAnnot(
        doc.context.register(
          doc.context.obj({
            Type: 'Annot',
            Subtype: 'Text',
            Rect: [20, 20, 40, 40],
            Contents: PDFString.of('LAYER NOTE'),
            OC: group,
          }),
        ),
      );

      const exported = await sanitized(doc, { hiddenAnnotations });
      const outDoc = await loadPdf(exported.bytes);

      expect(exported.sanitizeReport!.hiddenAnnotationsRemoved).toBe(1);
      expect(outDoc.catalog.has(PDFName.of('OCProperties'))).toBe(false);
      expect(outDoc.getPages()[0]!.node.Annots()?.size() ?? 0).toBe(0);
      expect(decodedFile(exported.bytes)).not.toContain('LAYER NOTE');
    }
  });
});

const PRIVATE_METADATA = {
  ...EMPTY_METADATA,
  title: 'Confidential Title',
  author: 'Private Author',
  subject: 'Private Subject',
  keywords: 'private, keywords',
};

/** The XMP packet the file carries, as words. */
function packetOf(doc: PDFDocument): string {
  const ref = doc.catalog.get(PDFName.of('Metadata'));
  const stream = ref === undefined ? undefined : doc.context.lookup(ref);
  return stream instanceof PDFRawStream ? new TextDecoder().decode(stream.getContents()) : '';
}

/** The file names the workbench and nothing of the source, in /Info and in the packet. */
async function expectNeutralMetadata(bytes: Uint8Array): Promise<void> {
  const outDoc = await loadPdf(bytes);
  const info = Object.values(readMetadata(outDoc));
  const packet = packetOf(outDoc);
  for (const word of ['Confidential Title', 'Private Author', 'Private Subject', 'private, keywords']) {
    expect(info).not.toContain(word);
    expect(packet).not.toContain(word);
  }
  expect(packet).toContain('Untitled PDF');
  expect(packet).toContain('OpenPDF Studio');
  expect(packet).toContain('pdfaid:part>2<');
}

describe('the properties of the source in a PDF/A file (AT-X109)', () => {
  it('Issue #147 writes a neutral packet where the bundle removes the metadata, and says what it replaced', async () => {
    const doc = await PDFDocument.create();
    doc.setTitle('Confidential Title');
    doc.setAuthor('Private Author');
    doc.setSubject('Private Subject');
    doc.setKeywords(['private', 'keywords']);
    doc.addPage([300, 300]);
    const loaded = await loadPdf(await doc.save());

    const exported = await exportPdf([{ docId: 'a', document: loaded }], [exportPage('a', 0)], {
      pdfa: 'pdfa-2b',
      metadata: PRIVATE_METADATA,
      sanitize: REMOVE_EVERYTHING,
    });

    expect(exported.sanitizeReport!.metadataCleared).toBe(1);
    await expectNeutralMetadata(exported.bytes);
  });

  it('Issue #147 writes the neutral packet where only the switch removes the metadata', async () => {
    const doc = await PDFDocument.create();
    doc.setTitle('Confidential Title');
    doc.addPage([300, 300]);
    const loaded = await loadPdf(await doc.save());

    const exported = await exportPdf([{ docId: 'a', document: loaded }], [exportPage('a', 0)], {
      pdfa: 'pdfa-2b',
      metadata: PRIVATE_METADATA,
      stripMetadata: true,
    });

    await expectNeutralMetadata(exported.bytes);
  });

  it('Issue #147 leaves the properties in the packet when the bundle keeps the metadata', async () => {
    const doc = await PDFDocument.create();
    doc.addPage([300, 300]);
    const loaded = await loadPdf(await doc.save());

    const exported = await exportPdf([{ docId: 'a', document: loaded }], [exportPage('a', 0)], {
      pdfa: 'pdfa-2b',
      metadata: PRIVATE_METADATA,
      sanitize: { ...REMOVE_EVERYTHING, metadata: false },
    });

    const outDoc = await loadPdf(exported.bytes);
    expect(readMetadata(outDoc).author).toBe('Private Author');
    expect(packetOf(outDoc)).toContain('Private Author');
  });
});

describe('the entries of a file that are of another sort than the one asked for (AT-X108)', () => {
  // `lookupMaybe` of pdf-lib throws where the entry is of another type: a file
  // that writes a flag as a dictionary would end the export with an error of
  // the library instead of a refusal by name.
  it('Issue #146: an annotation whose flag is a dictionary does not end the export', async () => {
    const doc = await PDFDocument.create();
    const page = doc.addPage([300, 300]);
    page.node.addAnnot(
      doc.context.register(
        doc.context.obj({
          Type: 'Annot',
          Subtype: 'Text',
          Rect: [20, 20, 40, 40],
          Contents: PDFString.of('A NOTE'),
          // The flag is a dictionary, not a number: the file may write that.
          F: doc.context.obj({ Odd: true }),
        }),
      ),
    );

    const exported = await sanitized(doc);

    expect(decodedFile(exported.bytes)).toContain('A NOTE');
  });

  it('Issue #146: an annotation whose group is a name does not end the export', async () => {
    const { doc, page } = await documentWithAHiddenLayer();
    page.node.addAnnot(
      doc.context.register(
        doc.context.obj({
          Type: 'Annot',
          Subtype: 'Text',
          Rect: [20, 20, 40, 40],
          Contents: PDFString.of('A NOTE'),
          OC: PDFName.of('InternalReview'),
        }),
      ),
    );

    const exported = await sanitized(doc);

    expect(decodedFile(exported.bytes)).toContain('A NOTE');
  });

  it('Issue #146: an attachment whose subtype is a dictionary does not end the export', async () => {
    const doc = await PDFDocument.create();
    const page = doc.addPage([300, 300]);
    page.node.addAnnot(
      doc.context.register(
        doc.context.obj({
          Type: 'Annot',
          Subtype: PDFName.of('FileAttachment'),
          Rect: [20, 20, 40, 40],
          FS: doc.context.obj({ Type: 'Filespec' }),
        }),
      ),
    );

    const exported = await sanitized(doc);

    expect(exported.sanitizeReport).toBeDefined();
  });
});

describe('the name of a group (AT-X107)', () => {
  it('Issue #145: a group whose name carries an escape is one group on both sides', async () => {
    // The name of the group is written `/A#20B` in the configuration and
    // `(A B)` in the stream: read on one side only, they are two groups and
    // the words of the layer stay in the file.
    const doc = await PDFDocument.create();
    const page = doc.addPage([300, 300]);
    const group = doc.context.register(doc.context.obj({ Type: 'OCG', Name: PDFName.of('A#20B') }));
    doc.catalog.set(PDFName.of('OCProperties'), doc.context.obj({ OCGs: [group], D: { OFF: [group] } }));
    page.node.set(
      PDFName.of('Contents'),
      doc.context.stream('/OC << /Type /OCG /Name (A B) >> BDC BT (SECRET SPACED) Tj ET EMC'),
    );

    const exported = await sanitized(doc);

    expect(decodedFile(exported.bytes)).not.toContain('SECRET SPACED');
  });
});

describe('a hidden layer the export cannot name (AT-X107)', () => {
  it('Issue #145: the export refuses by name rather than write the words of the layer out', async () => {
    const doc = await PDFDocument.create();
    const page = doc.addPage([300, 300]);
    // The group carries no name: the export cannot say which words it holds.
    const group = doc.context.register(doc.context.obj({ Type: 'OCG' }));
    doc.catalog.set(PDFName.of('OCProperties'), doc.context.obj({ OCGs: [group], D: { OFF: [group] } }));
    page.node.set(
      PDFName.of('Contents'),
      doc.context.stream('/OC << /Type /OCG /Name (Secret) >> BDC BT (SECRET UNNAMED) Tj ET EMC'),
    );

    await expect(sanitized(doc)).rejects.toThrow(/cannot name/);
  });
});

describe('a field tree that names itself in a circle (AT-X111)', () => {
  it('Issue #151: the strip of the hidden annotations ends in a file, not in a platform error', async () => {
    const doc = await PDFDocument.create();
    doc.addPage([300, 300]);
    const firstRef = doc.context.register(
      doc.context.obj({ Type: 'Annot', FT: 'Tx', T: 'first', Rect: [0, 0, 10, 10] }),
    );
    const secondRef = doc.context.register(
      doc.context.obj({ Type: 'Annot', FT: 'Tx', T: 'second', Rect: [0, 0, 10, 10] }),
    );
    const first = doc.context.lookup(firstRef, PDFDict);
    const second = doc.context.lookup(secondRef, PDFDict);
    // The two fields name each other as their child.
    first.set(PDFName.of('Kids'), doc.context.obj([secondRef]));
    second.set(PDFName.of('Kids'), doc.context.obj([firstRef]));
    doc.catalog.set(PDFName.of('AcroForm'), doc.context.obj({ Fields: doc.context.obj([first]) }));

    const loaded = await loadPdf(await doc.save());

    // The library walks the tree of the fields on its own and has no guard
    // against a circle: the export refuses the document by name.
    await expect(
      exportPdf([{ docId: 'a', document: loaded }], [exportPage('a', 0)], { stripHiddenAnnotations: true }),
    ).rejects.toThrow(/could not read the form/);
  });

  it('Issue #151: the strip of the hidden annotations walks a circle in the field tree without ending in a platform error', async () => {
    const doc = await PDFDocument.create();
    doc.addPage([300, 300]);
    const firstRef = doc.context.register(
      doc.context.obj({ Type: 'Annot', FT: 'Tx', T: 'first', Rect: [0, 0, 10, 10] }),
    );
    const secondRef = doc.context.register(
      doc.context.obj({ Type: 'Annot', FT: 'Tx', T: 'second', Rect: [0, 0, 10, 10] }),
    );
    const first = doc.context.lookup(firstRef, PDFDict);
    const second = doc.context.lookup(secondRef, PDFDict);
    first.set(PDFName.of('Kids'), doc.context.obj([secondRef]));
    second.set(PDFName.of('Kids'), doc.context.obj([firstRef]));
    doc.catalog.set(PDFName.of('AcroForm'), doc.context.obj({ Fields: doc.context.obj([firstRef]) }));

    expect(() => stripHiddenAnnotations(doc)).not.toThrow();
  });
});
