import { PDFDocument, PDFName, StandardFonts, rgb } from '@cantoo/pdf-lib';
import { describe, expect, it } from 'vitest';

import { comparePdfText } from '../../src/core/pdfDiff';
import type { ExportPage, PlacedField, TextEdit } from '../../src/core/types';
import { exportPdf } from '../../src/pdf/export';
import { readForm } from '../../src/pdf/formRead';
import { createSearchablePdfFromOcr, recognizeDocumentPages } from '../../src/pdf/ocr/recognizePage';
import { comparePdfDocuments } from '../../src/pdf/pdfDiff';
import {
  acceptanceFormTemplate,
  offerRevisionDiffPair,
  projectContractTemplate,
  scannedInvoiceOcrTemplate,
} from '../../src/pdf/templates';
import { readEditableTextBlocks } from '../../src/pdf/textBlocks';
import { openDocument } from '../engine';

describe('Acrobat Pro Kick capabilities', () => {
  it('replaces existing PDF text inline and exports clean searchable replacement text', async () => {
    const doc = await PDFDocument.create();
    const font = await doc.embedFont(StandardFonts.Helvetica);
    const page = doc.addPage([595, 842]);
    page.drawText('Contract Amount: EUR 12,500.00', { x: 60, y: 740, size: 14, font, color: rgb(0.1, 0.1, 0.1) });
    page.drawText('Unchanged Footer Clause', { x: 60, y: 120, size: 11, font, color: rgb(0.1, 0.1, 0.1) });
    const sourceBytes = await doc.save();

    const viewer = await openDocument(sourceBytes);
    try {
      const proxy = await viewer.getPage(1);
      const blocks = await readEditableTextBlocks(proxy);
      const target = blocks.find((b) => b.text.includes('12,500.00'));
      expect(target).toBeDefined();

      const edit: TextEdit = {
        id: 'edit-1',
        pageId: 'slot-1',
        rect: target!.rect,
        sourceRect: target!.sourceRect,
        anchor: target!.anchor,
        text: 'Contract Amount: EUR 19,900.00',
        originalText: target!.text,
        fontSize: target!.fontSize,
        color: '#112233',
        bgColor: '#ffffff',
        fontFamily: 'sans',
        bold: true,
        italic: false,
        angle: 0,
      };

      const pages: ExportPage[] = [
        {
          sourceDocId: 'doc-1',
          sourceIndex: 0,
          rotation: 0,
          markups: [],
          burns: [],
          textEdits: [edit],
        },
      ];

      const { bytes } = await exportPdf(
        [{ docId: 'doc-1', document: await PDFDocument.load(sourceBytes) }],
        pages,
      );

      const outViewer = await openDocument(bytes);
      try {
        const outPage = await outViewer.getPage(1);
        const content = await outPage.getTextContent();
        const combined = content.items
          .map((item) => ('str' in item ? item.str : ''))
          .join(' ');
        expect(combined).toContain('19,900.00');
        expect(combined).not.toContain('12,500.00');
        expect(combined).toContain('Unchanged Footer Clause');
      } finally {
        await outViewer.cleanup();
      }
    } finally {
      await viewer.cleanup();
    }
  });

  it('creates real interactive AcroForm fields (text, checkbox, dropdown, radio, signature)', async () => {
    const doc = await PDFDocument.create();
    doc.addPage([595, 842]);
    const sourceBytes = await doc.save();

    const placed: PlacedField[] = [
      {
        id: 'f-text',
        kind: 'text',
        name: 'CompanyName',
        options: [],
        rect: { x: 60, y: 700, width: 220, height: 24 },
        required: true,
        defaultValue: 'Kronos GmbH',
      },
      {
        id: 'f-check',
        kind: 'checkbox',
        name: 'AcceptedTerms',
        options: [],
        rect: { x: 60, y: 650, width: 18, height: 18 },
        defaultValue: 'Yes',
      },
      {
        id: 'f-drop',
        kind: 'dropdown',
        name: 'Region',
        options: ['DACH', 'EU-West', 'Nordics'],
        rect: { x: 60, y: 590, width: 180, height: 24 },
        required: true,
        defaultValue: 'DACH',
      },
      {
        id: 'f-radio',
        kind: 'radio',
        name: 'Tier',
        options: ['Silver', 'Gold'],
        rect: { x: 60, y: 500, width: 120, height: 60 },
      },
      {
        id: 'f-sig',
        kind: 'signature',
        name: 'ApprovalSig',
        options: [],
        rect: { x: 60, y: 400, width: 200, height: 55 },
      },
    ];

    const { bytes } = await exportPdf(
      [{ docId: 'doc-1', document: await PDFDocument.load(sourceBytes) }],
      [
        {
          sourceDocId: 'doc-1',
          sourceIndex: 0,
          rotation: 0,
          markups: [],
          burns: [],
          fields: placed,
        },
      ],
      {
        formValues: {
          'doc-1': { Tier: 'Gold' },
        },
      },
    );

    const outDoc = await PDFDocument.load(bytes);
    const form = outDoc.getForm();
    expect(form.getTextField('CompanyName').getText()).toBe('Kronos GmbH');
    expect(form.getTextField('CompanyName').isRequired()).toBe(true);
    expect(form.getCheckBox('AcceptedTerms').isChecked()).toBe(true);
    expect(form.getDropdown('Region').getSelected()).toEqual(['DACH']);
    expect(form.getDropdown('Region').getOptions()).toEqual(['DACH', 'EU-West', 'Nordics']);
    expect(form.getRadioGroup('Tier').getSelected()).toBe('Gold');

    const annots = outDoc.getPage(0).node.Annots();
    const sigFound = [];
    for (let i = 0; i < (annots?.size() ?? 0); i += 1) {
      const dict = outDoc.context.lookup(annots!.get(i));
      if (dict && 'get' in dict && typeof dict.get === 'function') {
        if (dict.get(PDFName.of('FT'))?.toString() === '/Sig') {
          sigFound.push(dict.get(PDFName.of('T'))?.toString());
        }
      }
    }
    expect(sigFound.length).toBe(1);
  });

  it('compares two PDF revisions for added, removed and changed text differences', async () => {
    const simpleDiff = comparePdfText(
      [
        {
          pageIndex: 0,
          spans: [
            { str: 'Total: 100 EUR', x: 50, y: 700, width: 80, height: 12 },
            { str: 'Old clause removed', x: 50, y: 660, width: 100, height: 12 },
          ],
        },
      ],
      [
        {
          pageIndex: 0,
          spans: [
            { str: 'Total: 250 EUR', x: 50, y: 700, width: 80, height: 12 },
            { str: 'New added clause', x: 50, y: 620, width: 100, height: 12 },
          ],
        },
      ],
    );
    expect(simpleDiff.summary.changed + simpleDiff.summary.added + simpleDiff.summary.removed).toBeGreaterThan(0);

    const pair = await offerRevisionDiffPair();
    const [v1, v2] = await Promise.all([
      openDocument(pair.v1Bytes),
      openDocument(pair.v2Bytes),
    ]);
    try {
      const report = await comparePdfDocuments(v1, v1.numPages, v2, v2.numPages);
      expect(report.summary.totalPages).toBe(2);
      expect(report.summary.changedPages).toEqual([0, 1]);
      expect(report.items.length).toBeGreaterThanOrEqual(4);
    } finally {
      await Promise.all([v1.cleanup(), v2.cleanup()]);
    }
  });

  it('generates all 4 multi-page enterprise templates with forms, contracts, diffs and scan OCR', async () => {
    const contractBytes = await projectContractTemplate();
    const contractDoc = await PDFDocument.load(contractBytes);
    expect(contractDoc.getPageCount()).toBe(4);

    const formBytes = await acceptanceFormTemplate();
    const formDoc = await PDFDocument.load(formBytes);
    expect(formDoc.getPageCount()).toBe(2);
    const parsedForm = readForm(formDoc);
    expect(parsedForm).not.toBeNull();
    expect(parsedForm!.fields.some((f) => f.kind === 'text')).toBe(true);
    expect(parsedForm!.fields.some((f) => f.kind === 'checkbox')).toBe(true);
    expect(parsedForm!.fields.some((f) => f.kind === 'dropdown')).toBe(true);
    expect(parsedForm!.fields.some((f) => f.kind === 'radio')).toBe(true);

    const scanBytes = await scannedInvoiceOcrTemplate();
    const scanDoc = await PDFDocument.load(scanBytes);
    expect(scanDoc.getPageCount()).toBe(2);

    // Searchable PDF creation from OCR word coordinates produces readable vector text.
    const searchableBytes = await createSearchablePdfFromOcr(scanBytes, [
      {
        pageIndex: 0,
        width: 595,
        height: 842,
        text: 'NORDWERK RE-2026-88412',
        averageConfidence: 96,
        words: [
          {
            text: 'NORDWERK',
            confidence: 98,
            left: 60,
            top: 780,
            width: 100,
            height: 20,
          },
          {
            text: 'RE-2026-88412',
            confidence: 95,
            left: 360,
            top: 728,
            width: 130,
            height: 18,
          },
        ],
      },
    ]);
    const searchableViewer = await openDocument(searchableBytes);
    try {
      const p1 = await searchableViewer.getPage(1);
      const txt = await p1.getTextContent();
      const joined = txt.items.map((item) => ('str' in item ? item.str : '')).join(' ');
      expect(joined).toContain('NORDWERK');
      expect(joined).toContain('RE-2026-88412');
    } finally {
      await searchableViewer.cleanup();
    }

    // Verify recognizeDocumentPages helper signature & abort handling cleanly without network.
    const fakePdf = {
      getPage: async () => ({
        getViewport: () => ({ width: 595, height: 842 }),
        render: () => ({ promise: Promise.resolve() }),
      }),
    } as unknown as Parameters<typeof recognizeDocumentPages>[0];
    const abort = new AbortController();
    abort.abort();
    await expect(
      recognizeDocumentPages(fakePdf, [0], {
        signal: abort.signal,
        engineFactory: async () => ({
          recognize: async () => [],
          terminate: async () => undefined,
        }),
      }),
    ).rejects.toThrow();
  });
});
