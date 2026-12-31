/**
 * What a redacted page keeps of the page it was copied from.
 *
 * A page leaf is copied wholesale, and a page carries more than what draws
 * it: a thumbnail, the producer's private data, the page's metadata and its
 * own attachments can each hold the words a box was meant to hide. A note
 * under the box carries its words through a popup or a reply that stands
 * outside it, a field carries them in the list of values it offers, and the
 * alternate text of a cut section carries them beside its glyphs. These are
 * the fixtures of the veto's C6: red once, and the export answers them with
 * counts.
 */
import { PDFArray, PDFDict, PDFDocument, PDFName, PDFRawStream, PDFString, StandardFonts } from '@cantoo/pdf-lib';
import { describe, expect, it } from 'vitest';

import { exportPdf } from '../../src/pdf/export';
import { loadPdf } from '../../src/pdf/document';
import { decodedFile } from './objectModel';
import { exportPage, makeBurn, pictureOfPage } from './support';
import { pixelProofOf } from './proofDouble';

/** The box that stands over the words of the page. */
const BOX = { x: 60, y: 690, width: 200, height: 24 };

/** A redaction over the words of the first page. */
function redaction() {
  return makeBurn({ id: 'burn-hygiene', kind: 'redaction', pageId: 'page-0', rect: BOX });
}

/** An export of one page with a redaction over its words. */
async function exported(
  build: (doc: PDFDocument) => Promise<void>,
  box: { x: number; y: number; width: number; height: number } = BOX,
) {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const page = doc.addPage([595, 842]);
  page.drawText('HIDE ME KEEP', { x: 72, y: 700, size: 14, font });
  await build(doc);
  const source = await loadPdf(await doc.save());
  const { bytes } = await exportPdf(
    [{ docId: 'a', document: source }],
    [exportPage('a', 0, 0, [], [makeBurn({ id: 'burn-hygiene', kind: 'redaction', pageId: 'page-0', rect: box })])],
    {
      pictureOfPage: (request) => pictureOfPage(request),
      pixelProof: pixelProofOf(),
    },
  );
  return bytes;
}

describe('the keys of a redacted page (AT-P2-B14)', () => {
  it('a thumbnail, private data, page metadata and page attachments do not travel', async () => {
    const bytes = await exported(async (doc) => {
      const context = doc.context;
      const page = doc.getPages()[0]!;
      const thumb = context.stream('');
      const metadata = context.stream('<?xpacket begin=""?><x:xmpmeta/>');
      const file = PDFRawStream.of(context.obj({ Type: 'EmbeddedFile' }), new TextEncoder().encode('SECRET FILE'));
      const af = context.obj([context.register(file)]);
      page.node.set(PDFName.of('Thumb'), context.register(thumb));
      page.node.set(PDFName.of('PieceInfo'), context.obj({ Label: context.obj({ LastModified: 'D:20260101' }) }));
      page.node.set(PDFName.of('Metadata'), context.register(metadata));
      page.node.set(PDFName.of('AF'), af);
    });
    const text = decodedFile(bytes);
    expect(text).not.toContain('xmpmeta');
    expect(text).not.toContain('SECRET FILE');
    expect(text).not.toContain('LastModified');
  });

  it('the export counts the keys it dropped', async () => {
    const doc = await PDFDocument.create();
    const font = await doc.embedFont(StandardFonts.Helvetica);
    const page = doc.addPage([595, 842]);
    page.drawText('HIDE ME KEEP', { x: 72, y: 700, size: 14, font });
    page.node.set(PDFName.of('Thumb'), doc.context.stream(''));
    const source = await loadPdf(await doc.save());
    const { redactionHygiene } = await exportPdf(
      [{ docId: 'a', document: source }],
      [exportPage('a', 0, 0, [], [redaction()])],
      { pictureOfPage: (request) => pictureOfPage(request), pixelProof: pixelProofOf() },
    );
    expect(redactionHygiene?.droppedPageKeys).toBe(1);
  });
});

describe('the words of a note travel no further than its box (AT-P2-B10, B15)', () => {
  it('a popup outside the box and a reply outside it keep no word', async () => {
    const bytes = await exported(async (doc) => {
      const context = doc.context;
      const page = doc.getPages()[0]!;
      const note = context.register(
        context.obj({ Type: 'Annot', Subtype: 'Text', Rect: [60, 690, 260, 714], Contents: 'SECRET NOTE' }),
      );
      const popup = context.register(
        context.obj({ Type: 'Annot', Subtype: 'Popup', Rect: [300, 400, 480, 460], Parent: note }),
      );
      const reply = context.register(
        context.obj({ Type: 'Annot', Subtype: 'Text', Rect: [300, 500, 480, 540], IRT: note, Contents: 'SECRET REPLY' }),
      );
      page.node.set(PDFName.of('Annots'), context.obj([note, popup, reply]));
    });
    const text = decodedFile(bytes);
    expect(text).not.toContain('SECRET NOTE');
    expect(text).not.toContain('SECRET REPLY');
  });

  it('AT-P2-B15 a note whose rectangle is not four numbers goes with them', async () => {
    const bytes = await exported(async (doc) => {
      const context = doc.context;
      const page = doc.getPages()[0]!;
      const malformed = context.register(
        context.obj({ Type: 'Annot', Subtype: 'Text', Rect: [1, 2, 3], Contents: 'SECRET MISTAKE' }),
      );
      page.node.set(PDFName.of('Annots'), context.obj([malformed]));
    });
    const text = decodedFile(bytes);
    expect(text).not.toContain('SECRET MISTAKE');
  });
});

describe('the values a field offers (AT-P2-B11)', () => {
  it('a choice field under the box keeps its place and loses its list', async () => {
    const bytes = await exported(async (doc) => {
      const form = doc.getForm();
      const field = form.createDropdown('SecretChoice');
      field.addOptions(['SECRET OPTION', 'PUBLIC OPTION']);
      field.addToPage(doc.getPages()[0]!, { x: 80, y: 695, width: 140, height: 16 });
      field.select('PUBLIC OPTION');
    });
    const text = decodedFile(bytes);
    expect(text).not.toContain('SECRET OPTION');
    // The value of a field under the box is not written either: what the box
    // hides cannot be read from the file.
    expect(text).not.toContain('PUBLIC OPTION');
  });

  it('the export counts the lists it cleared', async () => {
    const doc = await PDFDocument.create();
    const font = await doc.embedFont(StandardFonts.Helvetica);
    const page = doc.addPage([595, 842]);
    page.drawText('HIDE ME KEEP', { x: 72, y: 700, size: 14, font });
    const field = doc.getForm().createDropdown('SecretChoice');
    field.addOptions(['SECRET OPTION', 'PUBLIC OPTION']);
    field.addToPage(page, { x: 80, y: 695, width: 140, height: 16 });
    const source = await loadPdf(await doc.save());
    const { redactionHygiene } = await exportPdf(
      [{ docId: 'a', document: source }],
      [exportPage('a', 0, 0, [], [redaction()])],
      { pictureOfPage: (request) => pictureOfPage(request), pixelProof: pixelProofOf() },
    );
    expect(redactionHygiene?.clearedOptions).toBe(1);
  });
});

describe('the alternate text of a cut section (AT-P2-B12)', () => {
  it('/ActualText goes with the glyphs it names', async () => {
    // The box stops before KEEP: the word beside the cut section stays.
    const bytes = await exported(
      async (doc) => {
        const page = doc.getPages()[0]!;
        page.node.set(
          PDFName.of('Contents'),
          doc.context.stream(
            'BT /F1 14 Tf 1 0 0 1 72 700 Tm /Span << /ActualText (SECRET ACTUAL) >> BDC (HIDE ME) Tj EMC (KEEP) Tj ET',
          ),
        );
      },
      { x: 60, y: 690, width: 66, height: 24 },
    );
    const text = decodedFile(bytes);
    expect(text).not.toContain('SECRET ACTUAL');
    expect(text).toContain('KEEP');
  });

  it('a hexadecimal /ActualText goes the way of a literal one', async () => {
    // UTF-16BE with its mark, the way a producer writes a text no string of
    // one byte can hold. The bytes of the alternate text are sought in the
    // file as it was written, so the box is one word wider to be sure.
    const bytes = await exported(
      async (doc) => {
        const page = doc.getPages()[0]!;
        page.node.set(
          PDFName.of('Contents'),
          doc.context.stream(
            'BT /F1 14 Tf 1 0 0 1 72 700 Tm /Span << /ActualText <FEFF005300450043005200450054> >> BDC (HIDE ME) Tj EMC (KEEP) Tj ET',
          ),
        );
      },
      { x: 60, y: 690, width: 66, height: 24 },
    );
    const text = decodedFile(bytes);
    expect(text).not.toContain('FEFF005300450043005200450054');
    expect(text).toContain('KEEP');
  });
});

describe('the layers of a document (AT-P2-B06, B13)', () => {
  it('AT-P2-B13 a hidden layer stays hidden, is counted, and loses nothing unasked', async () => {
    const bytes = await exported(async (doc) => {
      const context = doc.context;
      const page = doc.getPages()[0]!;
      const group = context.register(
        context.obj({ Type: 'OCG', Name: 'HiddenLayer', Intent: ['/View'] }),
      );
      page.node.set(PDFName.of('Properties'), context.obj({ MC0: group }));
      page.node.set(
        PDFName.of('Contents'),
        context.stream('BT /F1 14 Tf 1 0 0 1 72 600 Tm /OC /MC0 BDC (LAYER WORD) BDC EMC ET BT 1 0 0 1 72 700 Tm (HIDE ME) Tj ET'),
      );
      doc.catalog.set(
        PDFName.of('OCProperties'),
        context.obj({ OCGs: [group], D: context.obj({ OFF: [group] }) }),
      );
    });
    const text = decodedFile(bytes);
    // The layer's words are not under the box: nothing of them was asked away.
    expect(text).toContain('LAYER WORD');
    const carried = await PDFDocument.load(bytes);
    const properties = carried.catalog.lookupMaybe(PDFName.of('OCProperties'), PDFDict);
    expect(properties).toBeTruthy();
    const config = properties!.lookupMaybe(PDFName.of('D'), PDFDict);
    expect(config!.lookupMaybe(PDFName.of('OFF'), PDFArray)?.size()).toBe(1);
  });

  it('the report counts the groups the document carries', async () => {
    const doc = await PDFDocument.create();
    const font = await doc.embedFont(StandardFonts.Helvetica);
    const page = doc.addPage([595, 842]);
    page.drawText('HIDE ME KEEP', { x: 72, y: 700, size: 14, font });
    const group = doc.context.register(doc.context.obj({ Type: 'OCG', Name: 'Shown' }));
    page.node.set(PDFName.of('Properties'), doc.context.obj({ MC0: group }));
    doc.catalog.set(PDFName.of('OCProperties'), doc.context.obj({ OCGs: [group], D: doc.context.obj({}) }));
    const source = await loadPdf(await doc.save());
    const { redactionHygiene } = await exportPdf(
      [{ docId: 'a', document: source }],
      [exportPage('a', 0, 0, [], [redaction()])],
      { pictureOfPage: (request) => pictureOfPage(request), pixelProof: pixelProofOf() },
    );
    expect(redactionHygiene?.contentGroups).toBe(1);
    expect(redactionHygiene?.hiddenGroups).toBe(0);
  });

  it('Issue #107: normal export preserves hidden OCGs declared in /Resources/Properties, Form XObjects, /BaseState /OFF, and multi-doc merges', async () => {
    // Doc A: visible OCG in /Resources/Properties
    const docA = await PDFDocument.create();
    const helvA = await docA.embedFont(StandardFonts.Helvetica);
    const pageA = docA.addPage([595, 842]);
    const visibleOcg = docA.context.register(docA.context.obj({ Type: 'OCG', Name: PDFString.of('VisibleA') }));
    docA.catalog.set(
      PDFName.of('OCProperties'),
      docA.context.obj({ OCGs: [visibleOcg], D: { ON: [visibleOcg] } }),
    );
    pageA.node.Resources()!.set(PDFName.of('Font'), docA.context.obj({ F1: helvA.ref }));
    pageA.node.Resources()!.set(PDFName.of('Properties'), docA.context.obj({ VA: visibleOcg }));
    pageA.node.set(PDFName.of('Contents'), docA.context.stream('BT /F1 12 Tf 72 700 Td (DOC A) Tj ET'));

    // Doc B: hidden OCG via /BaseState /OFF inside /Resources/Properties and a Form XObject
    const docB = await PDFDocument.create();
    const helvB = await docB.embedFont(StandardFonts.Helvetica);
    const pageB = docB.addPage([595, 842]);
    const hiddenPageOcg = docB.context.register(
      docB.context.obj({ Type: 'OCG', Name: PDFString.of('HiddenPageB') }),
    );
    const hiddenFormOcg = docB.context.register(
      docB.context.obj({ Type: 'OCG', Name: PDFString.of('HiddenFormB') }),
    );
    docB.catalog.set(
      PDFName.of('OCProperties'),
      docB.context.obj({
        OCGs: [hiddenPageOcg, hiddenFormOcg],
        D: { BaseState: 'OFF' },
      }),
    );
    const formStream = docB.context.flateStream(
      '/OC /FL1 BDC BT /F1 12 Tf 72 640 Td (FORM HIDDEN) Tj ET EMC',
      {
        Type: 'XObject',
        Subtype: 'Form',
        BBox: [0, 0, 300, 100],
        Resources: {
          Font: { F1: helvB.ref },
          Properties: { FL1: hiddenFormOcg },
        },
      },
    );
    const formRef = docB.context.register(formStream);
    pageB.node.Resources()!.set(PDFName.of('Font'), docB.context.obj({ F1: helvB.ref }));
    pageB.node.Resources()!.set(PDFName.of('Properties'), docB.context.obj({ PB: hiddenPageOcg }));
    pageB.node.Resources()!.set(PDFName.of('XObject'), docB.context.obj({ Fm1: formRef }));
    pageB.node.set(
      PDFName.of('Contents'),
      docB.context.stream(
        'BT /F1 12 Tf 72 700 Td (DOC B) Tj ET /OC /PB BDC BT /F1 12 Tf 72 680 Td (PAGE HIDDEN) Tj ET EMC /Fm1 Do',
      ),
    );

    const loadedA = await loadPdf(await docA.save());
    const loadedB = await loadPdf(await docB.save());
    const result = await exportPdf(
      [
        { docId: 'a', document: loadedA },
        { docId: 'b', document: loadedB },
      ],
      [exportPage('a', 0), exportPage('b', 0)],
      {},
    );

    expect(result.redactionHygiene?.contentGroups).toBe(3);
    expect(result.redactionHygiene?.hiddenGroups).toBe(2);

    const outDoc = await PDFDocument.load(result.bytes);
    const ocProps = outDoc.catalog.lookupMaybe(PDFName.of('OCProperties'), PDFDict);
    expect(ocProps).toBeTruthy();
    expect(ocProps!.lookupMaybe(PDFName.of('OCGs'), PDFArray)?.size()).toBe(3);
    expect(ocProps!.lookupMaybe(PDFName.of('D'), PDFDict)?.lookupMaybe(PDFName.of('OFF'), PDFArray)?.size()).toBe(2);
  });
});
