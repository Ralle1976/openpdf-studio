import { PDFArray, PDFDict, PDFDocument, PDFHexString, PDFName, PDFString, StandardFonts } from '@cantoo/pdf-lib';
import { describe, expect, it } from 'vitest';

import { exportPdf } from '../../src/pdf/export';
import { hiddenAnnotationsOf } from '../../src/pdf/hiddenFlags';
import { loadPdf } from '../../src/pdf/document';
import { readMetadata } from '../../src/pdf/metadata';
import { openDocument } from '../engine';
import { decodedFile } from './objectModel';
import { exportPage, pageText } from './support';

describe('document sanitization bundle', () => {
  it('removes metadata, hidden annotations, hidden OCG layers, attachments, scripts, and private page keys while keeping form values', async () => {
    const doc = await PDFDocument.create();
    const context = doc.context;
    const helv = await doc.embedFont(StandardFonts.Helvetica);

    doc.setTitle('Confidential Title');
    doc.setAuthor('Private Author');

    const form = doc.getForm();
    const field = form.createTextField('ClientName');
    field.setText('Jane Doe');

    const page = doc.addPage([595, 842]);
    field.addToPage(page, { x: 72, y: 600, width: 200, height: 24 });

    // Hidden OCG layer referenced by page stream
    const hiddenOcg = context.register(
      context.obj({
        Type: 'OCG',
        Name: PDFString.of('InternalReview'),
      }),
    );
    const ocProps = context.obj({
      OCGs: [hiddenOcg],
      D: {
        OFF: [hiddenOcg],
      },
    });
    doc.catalog.set(PDFName.of('OCProperties'), ocProps);
    page.node.Resources()!.set(PDFName.of('Font'), context.obj({ F1: helv.ref }));
    page.node.Resources()!.set(PDFName.of('Properties'), context.obj({ L1: hiddenOcg }));
    page.node.set(
      PDFName.of('Contents'),
      context.stream(
        'BT /F1 14 Tf 72 740 Td (PUBLIC BODY) Tj ET /OC /L1 BDC BT /F1 14 Tf 72 700 Td (TOP SECRET LAYER) Tj ET EMC',
      ),
    );

    // Hidden annotation (bit 2 = Hidden = 2), FileAttachment annot, and Link JS action on the page
    const hiddenAnnot = context.register(
      context.obj({
        Type: 'Annot',
        Subtype: 'Text',
        Rect: [50, 50, 70, 70],
        Contents: PDFString.of('Hidden Note'),
        F: 2,
      }),
    );
    const attachmentAnnot = context.register(
      context.obj({
        Type: 'Annot',
        Subtype: 'FileAttachment',
        Rect: [90, 50, 110, 70],
        Contents: PDFString.of('Attached file'),
      }),
    );
    const linkJsAnnot = context.register(
      context.obj({
        Type: 'Annot',
        Subtype: 'Link',
        Rect: [120, 50, 200, 70],
        A: { S: 'JavaScript', JS: PDFString.of('app.alert(1)') },
      }),
    );
    const existingAnnots = page.node.lookupMaybe(PDFName.of('Annots'), PDFArray);
    if (existingAnnots) {
      existingAnnots.push(hiddenAnnot);
      existingAnnots.push(attachmentAnnot);
      existingAnnots.push(linkJsAnnot);
    } else {
      page.node.set(PDFName.of('Annots'), context.obj([hiddenAnnot, attachmentAnnot, linkJsAnnot]));
    }

    // Page associated files + page AA + Private PieceInfo
    page.node.set(PDFName.of('AF'), context.obj([context.obj({ Type: 'Filespec' })]));
    page.node.set(PDFName.of('AA'), context.obj({ O: { S: 'JavaScript', JS: PDFString.of('1+1') } }));
    page.node.set(PDFName.of('PieceInfo'), context.obj({ PrivateApp: { Data: 1 } }));

    // Catalog-level EmbeddedFiles + OpenAction (verified both directly and on export)
    doc.catalog.set(
      PDFName.of('Names'),
      context.obj({
        EmbeddedFiles: { Names: [PDFString.of('secret.txt'), context.obj({ Type: 'Filespec' })] },
        JavaScript: { Names: [PDFString.of('init'), context.obj({ S: 'JavaScript', JS: PDFHexString.fromText('app.alert(1)') })] },
      }),
    );
    doc.catalog.set(PDFName.of('OpenAction'), context.obj({ S: 'JavaScript', JS: PDFString.of('1+1') }));

    const sourceBytes = await doc.save();
    const loaded = await loadPdf(sourceBytes);

    const exported = await exportPdf([{ docId: 'a', document: loaded }], [exportPage('a', 0)], {
      formValues: { a: { ClientName: 'Jane Doe' } },
      sanitize: {
        metadata: true,
        hiddenAnnotations: true,
        hiddenLayers: true,
        attachmentsAndScripts: true,
        privateData: true,
      },
    });

    expect(exported.sanitizeReport).toBeDefined();
    expect(exported.sanitizeReport!.metadataCleared).toBe(1);
    expect(exported.sanitizeReport!.hiddenAnnotationsRemoved).toBeGreaterThanOrEqual(1);
    expect(exported.sanitizeReport!.hiddenLayersRemoved).toBe(1);
    expect(exported.sanitizeReport!.attachmentsRemoved).toBeGreaterThanOrEqual(2);
    expect(exported.sanitizeReport!.privatePageKeysRemoved).toBeGreaterThanOrEqual(1);

    const outDoc = await loadPdf(exported.bytes);
    expect(readMetadata(outDoc).title).toBe('');
    expect(readMetadata(outDoc).author).toBe('');
    expect(hiddenAnnotationsOf(outDoc)).toBe(0);
    expect(outDoc.catalog.has(PDFName.of('OCProperties'))).toBe(false);
    expect(outDoc.catalog.has(PDFName.of('OpenAction'))).toBe(false);
    expect(outDoc.getForm().getTextField('ClientName').getText()).toBe('Jane Doe');

    const visibleWords = pageText(outDoc, 0);
    expect(visibleWords).toContain('PUBLIC BODY');
    expect(visibleWords).not.toContain('TOP SECRET LAYER');
    const viewer = await openDocument(exported.bytes);
    const items = (await (await viewer.getPage(1)).getTextContent()).items as Array<{ str?: string }>;
    const readerText = items.map((item) => item.str ?? '').join(' ');
    expect(readerText).toContain('PUBLIC BODY');
    expect(readerText).not.toContain('TOP SECRET LAYER');
    await viewer.loadingTask.destroy();
    expect(decodedFile(exported.bytes)).not.toContain('TOP SECRET LAYER');
    expect(decodedFile(exported.bytes)).not.toContain('app.alert');

    // Also prove catalog-level EmbeddedFiles, JavaScript, and OpenAction removal directly via sanitizeDocument.
    const { sanitizeDocument } = await import('../../src/pdf/sanitize');
    const directDoc = await loadPdf(sourceBytes);
    const directReport = sanitizeDocument(directDoc, [], {
      metadata: true,
      hiddenAnnotations: true,
      hiddenLayers: false,
      attachmentsAndScripts: true,
      privateData: true,
    });
    expect(directReport.attachmentsRemoved).toBeGreaterThanOrEqual(2);
    expect(directReport.scriptsAndActionsRemoved).toBeGreaterThanOrEqual(3);
    expect(directDoc.catalog.has(PDFName.of('OpenAction'))).toBe(false);
    const directNames = directDoc.catalog.lookupMaybe(PDFName.of('Names'), PDFDict);
    expect(directNames?.has(PDFName.of('EmbeddedFiles'))).toBe(false);
  });
});
