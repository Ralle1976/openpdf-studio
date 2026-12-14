import { degrees, PDFDocument } from '@cantoo/pdf-lib';
import { describe, expect, it } from 'vitest';

import { loadPdf, pageRotations } from '../../src/pdf/document';
import { exportPdf } from '../../src/pdf/export';
import { exportPage, loadDocument } from './support';

/** Four pages: turned to the right, upright, on its head, and turned to the left as a negative number. */
async function turnedDocument(): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  for (let index = 0; index < 4; index += 1) doc.addPage([595, 842]);
  doc.getPage(0).setRotation(degrees(90));
  doc.getPage(2).setRotation(degrees(180));
  doc.getPage(3).setRotation(degrees(-90));
  return doc.save();
}

describe('the turn of a page', () => {
  it('AT-X13 reads the turn of every page as one of the four turns of the workbench', async () => {
    const pdf = await loadPdf(await turnedDocument());

    expect(pageRotations(pdf)).toEqual([90, 0, 180, 270]);
  });

  it('AT-X13 keeps the turn of a file through the export', async () => {
    // A page that the file turns is opened turned; the export writes that
    // turn, so a reader shows the exported page as it shows the source (§7).
    const source = await loadPdf(await turnedDocument());
    const { bytes } = await exportPdf(
      [{ docId: 'a', document: source }],
      pageRotations(source).map((rotation, index) => exportPage('a', index, rotation)),
    );

    const exported = await loadDocument(bytes);
    expect(exported.getPages().map((page) => page.getRotation().angle)).toEqual([90, 0, 180, 270]);
  });
});
