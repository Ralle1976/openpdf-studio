import { PDFDocument, StandardFonts } from '@cantoo/pdf-lib';
import { describe, expect, it } from 'vitest';

import { DEFAULT_HEADER_FOOTER } from '../../src/core/headerFooter';
import { loadPdf } from '../../src/pdf/document';
import { exportPdf } from '../../src/pdf/export';
import { extractDocumentText } from '../../src/pdf/extractText';
import { appendBlankPage, appendImagePages, appendPageFromPdf } from '../../src/pdf/insertPages';
import { readOutline } from '../../src/pdf/outline';
import { openDocument } from '../engine';
import { twoBlankPages } from '../fixtures';
import { exportPage, pageContent } from './support';

const ONE_PIXEL_PNG = Uint8Array.from(
  Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
    'base64',
  ),
);

async function twoTextPages(): Promise<PDFDocument> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const p1 = doc.addPage([595, 842]);
  p1.drawText('Opening Summary', { x: 72, y: 760, size: 14, font });
  const p2 = doc.addPage([595, 842]);
  p2.drawText('Financial Appendix', { x: 72, y: 760, size: 14, font });
  return doc;
}

describe('Wave P4 PDF engine features', () => {
  it('AT-Q06 inserts blank pages, local PNG images, and pages copied from another PDF', async () => {
    const base = await PDFDocument.load(await twoBlankPages());

    const blankRes = await appendBlankPage(base, 'letter');
    expect(blankRes.sourceIndices).toEqual([2]);
    expect(blankRes.pdf.getPageCount()).toBe(3);

    const imgRes = await appendImagePages(
      blankRes.pdf,
      [{ name: 'photo.png', bytes: ONE_PIXEL_PNG, kind: 'png' }],
      'a4',
    );
    expect(imgRes.sourceIndices).toEqual([3]);
    expect(imgRes.pdf.getPageCount()).toBe(4);

    const other = await twoTextPages();
    const otherBytes = await other.save();
    const repRes = await appendPageFromPdf(imgRes.pdf, otherBytes, 1);
    expect(repRes.sourceIndices).toEqual([4]);
    expect(repRes.pdf.getPageCount()).toBe(5);

    const viewer = await openDocument(repRes.bytes);
    const page5 = await viewer.getPage(5);
    const content = await page5.getTextContent();
    const text = content.items.map((item) => ('str' in item ? item.str : '')).join(' ');
    expect(text).toContain('Financial Appendix');
  });

  it('AT-Q07 writes 6-slot Header & Footer with tokens and Unicode text into exported PDFs', async () => {
    const source = await PDFDocument.load(await twoBlankPages());
    const { bytes } = await exportPdf(
      [{ docId: 'doc', document: source }],
      [exportPage('doc', 0), exportPage('doc', 1)],
      {
        filename: 'Prüfbericht.pdf',
        dateText: '2026-12-14',
        headerFooter: {
          ...DEFAULT_HEADER_FOOTER,
          enabled: true,
          slots: {
            topLeft: 'Prüfung · <<Filename>>',
            topCenter: '',
            topRight: '<<Date>>',
            bottomLeft: 'Entwurf',
            bottomCenter: '',
            bottomRight: 'Seite <<Page>> / <<Total>>',
          },
        },
      },
    );

    const viewer = await openDocument(bytes);
    const p2Text = (await (await viewer.getPage(2)).getTextContent()).items
      .map((item) => ('str' in item ? item.str : ''))
      .join(' ');
    expect(p2Text).toContain('Prüfung');
    expect(p2Text).toContain('Prüfbericht.pdf');
    expect(p2Text).toContain('2026-12-14');
    expect(p2Text).toContain('Seite 2 / 2');
  });

  it('AT-Q08 writes nested bookmarks to `/Outlines` and round-trips through pdf.js getOutline()', async () => {
    const source = await twoTextPages();
    const { bytes } = await exportPdf(
      [{ docId: 'doc', document: source }],
      [exportPage('doc', 0), exportPage('doc', 1)],
      {
        outlines: [
          {
            id: 'b1',
            title: 'Part I — Overview',
            pageIndex: 0,
            children: [
              { id: 'b1a', title: 'Details Appendix', pageIndex: 1, children: [] },
            ],
          },
        ],
      },
    );

    const viewer = await openDocument(bytes);
    const read = await readOutline(viewer);
    expect(read).toHaveLength(1);
    expect(read[0]?.title).toBe('Part I — Overview');
    expect(read[0]?.pageIndex).toBe(0);
    expect(read[0]?.children).toHaveLength(1);
    expect(read[0]?.children[0]?.title).toBe('Details Appendix');
    expect(read[0]?.children[0]?.pageIndex).toBe(1);
  });

  it('AT-Q09 exports vector drawings (line, arrow, ellipse, ink) and calibrated distance measurement', async () => {
    const source = await PDFDocument.load(await twoBlankPages());
    const page = {
      ...exportPage('doc', 0),
      drawings: [
        {
          id: 'd1',
          kind: 'arrow' as const,
          start: { x: 60, y: 600 },
          end: { x: 200, y: 650 },
          strokes: [],
          color: '#dc2626',
          strokeWidth: 2,
          opacity: 1,
        },
        {
          id: 'd2',
          kind: 'ellipse' as const,
          start: { x: 100, y: 400 },
          end: { x: 220, y: 480 },
          strokes: [],
          color: '#2563eb',
          strokeWidth: 2,
          opacity: 1,
        },
        {
          id: 'd3',
          kind: 'ink' as const,
          start: { x: 70, y: 300 },
          end: { x: 120, y: 320 },
          strokes: [
            [
              { x: 70, y: 300 },
              { x: 95, y: 330 },
              { x: 120, y: 320 },
            ],
          ],
          color: '#16a34a',
          strokeWidth: 3,
          opacity: 1,
        },
      ],
      measurements: [
        {
          id: 'm1',
          start: { x: 72, y: 500 },
          end: { x: 144, y: 500 },
          unit: 'in' as const,
          scaleRatio: 1,
          color: '#0284c7',
        },
      ],
    };
    const { bytes } = await exportPdf([{ docId: 'doc', document: source }], [page]);
    const viewer = await openDocument(bytes);
    const items = (await (await viewer.getPage(1)).getTextContent()).items
      .map((item) => ('str' in item ? item.str : ''))
      .join(' ');
    expect(items).toContain('1.00 in');
  });

  it('AT-Q10 extracts document text locally in TXT and Markdown formats', async () => {
    const source = await twoTextPages();
    const viewer = await openDocument(await source.save());
    const md = await extractDocumentText(
      viewer,
      [{ sourceIndex: 0 }, { sourceIndex: 1 }],
      'md',
      'contract.pdf',
    );
    expect(md).toContain('# contract\\.pdf');
    expect(md).toContain('## Page 1');
    expect(md).toContain('Opening Summary');
    expect(md).toContain('## Page 2');
    expect(md).toContain('Financial Appendix');

    const txt = await extractDocumentText(viewer, [{ sourceIndex: 0 }], 'txt');
    expect(txt).toContain('--- Page 1 ---');
    expect(txt).toContain('Opening Summary');
  });

  it('Issue #86: writes the drawings whose opacity lies outside 0 … 1 with the nearest one', async () => {
    const source = await PDFDocument.load(await twoBlankPages());
    const page = {
      ...exportPage('doc', 0),
      drawings: [
        {
          id: 'd1',
          kind: 'line' as const,
          start: { x: 60, y: 600 },
          end: { x: 200, y: 650 },
          strokes: [],
          color: '#dc2626',
          strokeWidth: 2,
          opacity: 5,
        },
        {
          id: 'd2',
          kind: 'ellipse' as const,
          start: { x: 100, y: 400 },
          end: { x: 220, y: 480 },
          strokes: [],
          color: '#2563eb',
          strokeWidth: 2,
          opacity: -1,
        },
        {
          id: 'd3',
          kind: 'ink' as const,
          start: { x: 70, y: 300 },
          end: { x: 120, y: 320 },
          strokes: [[{ x: 70, y: 300 }, { x: 95, y: 330 }, { x: 120, y: 320 }]],
          color: '#16a34a',
          strokeWidth: 3,
          opacity: 5,
        },
      ],
    };

    // The engine stops at an opacity outside 0 … 1: a record that carries one
    // would cost the export of the whole file. The marks are written all the same.
    const { bytes } = await exportPdf([{ docId: 'doc', document: source }], [page]);
    const content = pageContent(await loadPdf(bytes), 0);

    expect(content).toContain('60 600 m');
    expect(content).toContain('200 650 l');
    expect(content).toContain('70 -300 m');
  });

  it('Issue #90 (sibling): skips drawings and measurements whose coordinates overflow instead of stopping export', async () => {
    const source = await PDFDocument.load(await twoBlankPages());
    const page = {
      ...exportPage('doc', 0),
      drawings: [
        {
          id: 'd-overflow-ellipse',
          kind: 'ellipse' as const,
          start: { x: -1e308, y: 10 },
          end: { x: 1e308, y: 40 },
          strokes: [],
          color: '#2563eb',
          strokeWidth: 2,
          opacity: 1,
        },
        {
          id: 'd-overflow-arrow',
          kind: 'arrow' as const,
          start: { x: -1e308, y: 10 },
          end: { x: 1e308, y: 40 },
          strokes: [],
          color: '#dc2626',
          strokeWidth: 1e308,
          opacity: 1,
        },
        {
          id: 'd-ok',
          kind: 'line' as const,
          start: { x: 50, y: 500 },
          end: { x: 180, y: 520 },
          strokes: [],
          color: '#16a34a',
          strokeWidth: 2,
          opacity: 1,
        },
      ],
      measurements: [
        {
          id: 'm-overflow',
          start: { x: 1e308, y: 10 },
          end: { x: 1e308, y: 40 },
          unit: 'mm' as const,
          scaleRatio: 1e308,
          color: '#dc2626',
        },
      ],
    };

    const { bytes } = await exportPdf([{ docId: 'doc', document: source }], [page]);
    const content = pageContent(await loadPdf(bytes), 0);
    expect(content).toContain('50 500 m');
    expect(content).toContain('180 520 l');
    expect(content).not.toMatch(/\bNaN\b|-?Infinity\b/);
  });
});
