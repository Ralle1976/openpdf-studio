/**
 * A hostile document through the whole workbench (§2.6, #167 … #173).
 *
 * One document carries everything the batch deals with: a hidden layer with
 * text of its own, a media annotation with an asset, a private page key that
 * leads to the catalog and its attachment, a line that reads as Markdown, and
 * a word under a redaction box. It is redacted and sanitized, its words are
 * written out, and a signed document is inspected against its bytes - the
 * way a session runs through the workbench.
 */
import { PDFArray, PDFDocument, PDFName, PDFRef, PDFString, StandardFonts } from '@cantoo/pdf-lib';
import { describe, expect, it } from 'vitest';

import { loadPdf } from '../../src/pdf/document';
import { extractDocumentText } from '../../src/pdf/extractText';
import { exportPdf } from '../../src/pdf/export';
import { inspectSignatures } from '../../src/pdf/signatureInspect';
import { openDocument } from '../engine';
import { changed, identities, inPageTree, load, signedPdf, signatureOf } from '../signatureFixture';
import { decodedFile } from './objectModel';
import { exportPage, makeBurn } from './support';

const LAYER_SECRET = 'LAYER-SECRET-4711';
const ASSET = 'MEDIA-ASSET-BYTES';
const ATTACHMENT = 'SECRET-ATTACHMENT-BYTES';
const ACCOUNT = 'ACCOUNT-4711';
const HEADING = '# Injected heading';

/**
 * The box over the word of the account: the second line of the page, in a
 * size of 14 at (72, 735), with the lines above and below out of its reach.
 */
const BOX = { x: 60, y: 726, width: 220, height: 26 };

async function hostileDocument(): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const context = doc.context;
  const helv = await doc.embedFont(StandardFonts.Helvetica);
  const page = doc.addPage([595, 842]);

  const layer = context.register(context.obj({ Type: 'OCG', Name: PDFString.of('Internal') }));
  doc.catalog.set(PDFName.of('OCProperties'), context.obj({ OCGs: [layer], D: { OFF: [layer] } }));

  const resources = page.node.Resources()!;
  resources.set(PDFName.of('Font'), context.obj({ F1: helv.ref }));
  resources.set(PDFName.of('Properties'), context.obj({ L1: layer }));
  const words =
    'BT /F1 14 Tf\n' +
    '72 770 Td (PUBLIC BODY) Tj\n' +
    `0 -35 Td (${ACCOUNT}) Tj\n` +
    `0 -35 Td (${HEADING}) Tj\n` +
    'ET\n' +
    `/OC /L1 BDC BT /F1 14 Tf 72 660 Td (${LAYER_SECRET}) Tj ET EMC\n`;
  page.node.set(PDFName.of('Contents'), context.stream(words));

  page.node.set(
    PDFName.of('Annots'),
    context.obj([
      context.obj({
        Type: 'Annot',
        Subtype: 'RichMedia',
        Rect: [72, 600, 172, 640],
        Assets: {
          Names: [
            PDFString.of('clip'),
            { Type: 'Filespec', F: PDFString.of('clip.mp4'), EF: { F: context.stream(new TextEncoder().encode(ASSET), { Type: 'EmbeddedFile' }) } },
          ],
        },
      }),
    ]),
  );

  // The attachment travels behind the page: the page names the catalog under a key of its own.
  await doc.attach(new TextEncoder().encode(ATTACHMENT), 'secret.txt', { mimeType: 'text/plain' });
  page.node.set(PDFName.of('PieceOfMyOwn'), context.getRef(doc.catalog)!);
  return doc.save();
}

const checksOf = async (bytes: Uint8Array): Promise<string[]> => {
  const views = await inspectSignatures(await load(bytes), bytes);
  return views!.map((view) => `${view.signature.check}/${view.integrity.check}`);
};

describe('a hostile document through the workbench', () => {
  it('AT-T87 redacts and sanitizes the file, writes its words out as words, and reads the seals of a signed one', async () => {
    const source = await loadPdf(await hostileDocument());

    const exported = await exportPdf(
      [{ docId: 'a', document: source }],
      [{ ...exportPage('a', 0), burns: [makeBurn({ kind: 'redaction', rect: BOX })] }],
      { sanitize: { metadata: true, attachmentsAndScripts: true, hiddenLayers: true, privateData: true } },
    );

    // What the file carried in secret is gone - the word under the box, the
    // layer, the asset, the attachment behind the page - and what it says in public stays.
    const file = decodedFile(exported.bytes);
    for (const secret of [ACCOUNT, LAYER_SECRET, ASSET, ATTACHMENT]) expect(file).not.toContain(secret);
    expect(file).toContain('PUBLIC BODY');
    expect(file).toContain(HEADING);
    expect(exported.sanitizeReport).toMatchObject({ hiddenLayersRemoved: 1, attachmentsRemoved: 1 });

    // Every stream of the page is an object of its own, however the source wrote
    // it: a stream written into the page itself is read by a reader once, never again.
    const written = await PDFDocument.load(exported.bytes);
    const contents = written.getPage(0).node.Contents();
    for (const entry of contents instanceof PDFArray ? contents.asArray() : [contents]) {
      expect(entry).toBeInstanceOf(PDFRef);
    }

    // The words of the page as they leave the machine: the line of the
    // document stands escaped in the Markdown, and as it is in the plain text.
    const viewer = await openDocument(exported.bytes);
    const md = await extractDocumentText(viewer, [{ sourceIndex: 0 }], 'md', 'contract');
    const txt = await extractDocumentText(viewer, [{ sourceIndex: 0 }], 'txt');
    await viewer.loadingTask.destroy();
    expect(md.split('\n')).toContain('\\# Injected heading');
    expect(md.split('\n')).not.toContain(HEADING);
    expect(txt).toContain(HEADING);
    expect(txt).not.toContain(ACCOUNT);

    // A signed document, read against its bytes: both seals hold until a byte moves
    // - then the seal is still the seal it was, and the file is no longer the one it sealed.
    const who = await identities();
    const pdf = await signedPdf([{ make: signatureOf(who), covers: 'next' }, { make: signatureOf(who) }]);
    expect(await checksOf(pdf.bytes)).toEqual(['holds/holds', 'holds/holds']);
    const moved = changed(pdf.bytes, inPageTree(pdf));
    expect(await checksOf(moved)).toEqual(['holds/fails', 'holds/fails']);
  });
});
