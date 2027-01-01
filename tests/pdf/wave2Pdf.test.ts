import { PDFDict, PDFDocument, PDFName, PDFRawStream } from '@cantoo/pdf-lib';
import { describe, expect, it } from 'vitest';

import { DEFAULT_BATES } from '../../src/core/bates';
import { EMPTY_METADATA } from '../../src/core/metadata';
import { STAMP_INKS } from '../../src/core/palette';
import { loadPdf } from '../../src/pdf/document';
import { exportPdf } from '../../src/pdf/export';
import { auditPdfAConformance } from '../../src/pdf/pdfaAudit';
import type { ExportSettings } from '../../src/state/types';
import { makeDocState, makeOrder } from '../state/fixture';
import { loadDocument, pageText } from './support';

function baseSettings(overrides: Partial<ExportSettings> = {}): ExportSettings {
  return {
    bates: DEFAULT_BATES,
    batesScope: 'all',
    flattenForms: false,
    formValues: {},
    watermark: null,
    metadata: { ...EMPTY_METADATA, title: 'Archive Contract', author: 'Studio' },
    stripMetadata: false,
    compression: null,
    password: null,
    ...overrides,
  };
}

async function twoFieldFormPdf(): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const page = doc.addPage([595, 842]);
  const form = doc.getForm();
  const first = form.createTextField('firstField');
  first.addToPage(page, { x: 60, y: 720, width: 180, height: 24 });
  const second = form.createTextField('secondField');
  second.addToPage(page, { x: 60, y: 660, width: 180, height: 24 });
  return doc.save();
}

describe('Wave 2 PDF export & archival conformance', () => {
  it('writes custom AcroForm tab order and /Tabs /A onto exported pages', async () => {
    const source = await loadPdf(await twoFieldFormPdf());
    const result = await exportPdf(
      [{ docId: 'doc-0', document: source }],
      [{ sourceDocId: 'doc-0', sourceIndex: 0, rotation: 0, markups: [], burns: [] }],
      { formTabOrder: ['secondField', 'firstField'] },
    );

    const written = await PDFDocument.load(result.bytes);
    expect(written.getForm().getFields().map((field) => field.getName())).toEqual([
      'secondField',
      'firstField',
    ]);
    const page = written.getPage(0);
    expect(page.node.lookupMaybe(PDFName.of('Tabs'), PDFName)).toBe(PDFName.of('A'));
  });

  it('draws framed stamps with title and subline into exported PDF text', async () => {
    const sourceDoc = await PDFDocument.create();
    sourceDoc.addPage([595, 842]);
    const source = await loadPdf(await sourceDoc.save());

    const result = await exportPdf(
      [{ docId: 'doc-0', document: source }],
      [
        {
          sourceDocId: 'doc-0',
          sourceIndex: 0,
          rotation: 0,
          markups: [],
          burns: [
            {
              id: 'b-stamp',
              pageId: 'p0',
              kind: 'stamp',
              rect: { x: 100, y: 620, width: 180, height: 64 },
              text: 'APPROVED',
              subline: '2026-12-12',
              color: STAMP_INKS.approved,
              fontSize: 18,
              opacity: 1,
              angle: 0,
              strokes: [],
              author: 'Studio',
            },
          ],
        },
      ],
    );

    const reader = await loadDocument(result.bytes);
    const text = await pageText(reader, 0);
    expect(text).toContain('APPROVED');
    expect(text).toContain('2026-12-12');
  });

  it('audits PDF/A-1b and PDF/A-2b preflight constraints accurately', async () => {
    const source = await loadPdf(await twoFieldFormPdf());
    const doc = makeDocState({
      pdf: source,
      order: makeOrder(1),
      metadata: { ...EMPTY_METADATA, title: 'Archive Contract' },
      formFields: [
        {
          name: 'firstField',
          kind: 'text',
          value: '',
          options: [],
          readOnly: false,
          required: false,
          multiline: false,
          maxLength: null,
          fontSize: 12,
          widgets: [{ pageIndex: 0, rect: { x: 60, y: 720, width: 180, height: 24 }, annotIndex: 0, hidden: false }],
        },
      ],
    });
    doc.order[0]!.burns.push({
      id: 'b-wm',
      pageId: 'page-0',
      kind: 'watermark',
      rect: { x: 0, y: 0, width: 595, height: 842 },
      text: 'DRAFT',
      color: STAMP_INKS.draft,
      fontSize: 36,
      opacity: 0.35,
      angle: 45,
      strokes: [],
      author: 'Studio',
    });

    const blocked = auditPdfAConformance(
      doc,
      baseSettings({ password: 'secret', stripMetadata: true }),
      'pdfa-1b',
    );
    expect(blocked.overall).toBe('fail');
    expect(blocked.checks.find((c) => c.id === 'encryption')?.status).toBe('fail');
    expect(blocked.checks.find((c) => c.id === 'metadata')?.status).toBe('fail');

    const warned = auditPdfAConformance(doc, baseSettings(), 'pdfa-1b');
    expect(warned.overall).toBe('warn');
    expect(warned.checks.find((c) => c.id === 'transparency')?.status).toBe('warn');
    expect(warned.checks.find((c) => c.id === 'annotations')?.status).toBe('warn');

    const pdfa2 = auditPdfAConformance(doc, baseSettings({ flattenForms: true }), 'pdfa-2b');
    expect(pdfa2.checks.find((c) => c.id === 'transparency')?.status).toBe('pass');
    expect(pdfa2.checks.find((c) => c.id === 'annotations')?.status).toBe('pass');
  });

  it('writes XMP metadata packet and omits encryption on PDF/A-1b / PDF/A-2b export', async () => {
    const source = await loadPdf(await twoFieldFormPdf());
    const result = await exportPdf(
      [{ docId: 'doc-0', document: source }],
      [{ sourceDocId: 'doc-0', sourceIndex: 0, rotation: 0, markups: [], burns: [] }],
      {
        pdfa: 'pdfa-1b',
        password: 'should-be-ignored-for-pdfa',
        stripMetadata: true,
        metadata: { ...EMPTY_METADATA, title: 'Archival File', author: 'QA' },
      },
    );

    expect(result.pdfa).toBe('pdfa-1b');
    expect(result.sealed).toBe(false);

    const written = await PDFDocument.load(result.bytes);
    const metaRef = written.catalog.get(PDFName.of('Metadata'));
    expect(metaRef).toBeTruthy();
    const metaStream = written.context.lookup(metaRef) as PDFRawStream;
    const xml = new TextDecoder().decode(metaStream.contents);
    expect(xml).toContain('<pdfaid:part>1</pdfaid:part>');
    expect(xml).toContain('<pdfaid:conformance>B</pdfaid:conformance>');
    // The properties were asked off: the packet names the workbench and no
    // property of the source, beside a PDF/A target as well (#147, AT-X109).
    expect(xml).toContain(
      '<dc:title><rdf:Alt><rdf:li xml:lang="x-default">Untitled PDF</rdf:li></rdf:Alt></dc:title>',
    );
    expect(xml).not.toContain('Archival File');
    expect(xml).not.toContain('<dc:creator>');

    const acroForm = written.catalog.lookupMaybe(PDFName.of('AcroForm'), PDFDict);
    expect(acroForm?.get(PDFName.of('NeedAppearances'))).toBeUndefined();
  });
});
