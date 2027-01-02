/**
 * What a copied page brings along under a key of its own (§2.6, #167).
 *
 * pdf-lib copies what a page names. Behind a private entry of a page — a key
 * of its producer, a piece of its own info — can stand the catalog of the
 * document the page came from, and behind the catalog everything the document
 * holds: the tree of names with its attachments, the action it opens with,
 * its metadata. The sanitize sees the catalog of the file and deals with it;
 * a second one, reached from a page, is seen by nothing.
 */
import { PDFDocument, PDFName, PDFString, StandardFonts } from '@cantoo/pdf-lib';
import type { PDFDict } from '@cantoo/pdf-lib';
import { describe, expect, it } from 'vitest';

import { loadPdf } from '../../src/pdf/document';
import { exportPdf } from '../../src/pdf/export';
import { decodedFile, dictionaries, scriptActions } from './objectModel';
import { exportPage, pageText } from './support';

const ATTACHMENT = 'SECRET-ATTACHMENT-BYTES';
const METADATA = '<x:xmpmeta xmlns:x="adobe:ns:meta/">PRIVATE-XMP-MARK</x:xmpmeta>';

/**
 * A document of one page whose page names the catalog under `key`: the way a
 * producer leaves a pointer of its own behind. Without a key, the page leads
 * to its catalog the way every page does — through the tree of pages.
 */
async function documentNamingCatalogUnder(key: string | null): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const context = doc.context;
  const helv = await doc.embedFont(StandardFonts.Helvetica);
  const page = doc.addPage([595, 842]);
  page.drawText('PUBLIC BODY', { x: 72, y: 760, font: helv, size: 14 });

  doc.catalog.set(PDFName.of('OpenAction'), context.obj({ S: 'Launch', F: PDFString.of('calc.exe') }));
  doc.catalog.set(PDFName.of('Metadata'), context.stream(METADATA, { Type: 'Metadata', Subtype: 'XML' }));
  await doc.attach(new TextEncoder().encode(ATTACHMENT), 'secret.txt', { mimeType: 'text/plain' });

  if (key) page.node.set(PDFName.of(key), context.getRef(doc.catalog)!);
  return doc.save();
}

/** The dictionaries of a file that say they are its catalog. */
const catalogsOf = (doc: PDFDocument): PDFDict[] =>
  dictionaries(doc).filter((dict) => String(dict.get(PDFName.of('Type'))) === '/Catalog');

describe('a page that names the catalog of its document', () => {
  it('AT-T69 takes the document a page leads to out of a sanitized export', async () => {
    const source = await loadPdf(await documentNamingCatalogUnder('PieceOfMyOwn'));

    const exported = await exportPdf([{ docId: 'a', document: source }], [exportPage('a', 0)], {
      sanitize: { metadata: true, attachmentsAndScripts: true, privateData: true },
    });

    const out = await loadPdf(exported.bytes);
    expect(catalogsOf(out)).toHaveLength(1);
    expect(scriptActions(out)).toEqual([]);
    expect(decodedFile(exported.bytes)).not.toContain(ATTACHMENT);
    expect(decodedFile(exported.bytes)).not.toContain(METADATA);
    expect(decodedFile(exported.bytes)).not.toContain('calc.exe');
    // The entry is gone from the page, and the page is still the page it was.
    expect(out.getPages()[0]!.node.has(PDFName.of('PieceOfMyOwn'))).toBe(false);
    expect(pageText(out, 0)).toContain('PUBLIC BODY');
  });

  it('AT-T69 leaves one catalog in an export that was not asked to sanitize', async () => {
    const source = await loadPdf(await documentNamingCatalogUnder('PieceOfMyOwn'));

    const { bytes } = await exportPdf([{ docId: 'a', document: source }], [exportPage('a', 0)]);

    const out = await loadPdf(bytes);
    expect(catalogsOf(out)).toHaveLength(1);
    expect(pageText(out, 0)).toContain('PUBLIC BODY');
  });

  it('AT-T69 is told apart from a page that names no catalog: the control', async () => {
    const source = await loadPdf(await documentNamingCatalogUnder(null));

    const exported = await exportPdf([{ docId: 'a', document: source }], [exportPage('a', 0)], {
      sanitize: { metadata: true, attachmentsAndScripts: true, privateData: true },
    });

    const out = await loadPdf(exported.bytes);
    expect(catalogsOf(out)).toHaveLength(1);
    expect(scriptActions(out)).toEqual([]);
    expect(decodedFile(exported.bytes)).not.toContain(ATTACHMENT);
    expect(decodedFile(exported.bytes)).not.toContain(METADATA);
  });
});
