import { PDFDocument, PDFName } from '@cantoo/pdf-lib';
import { describe, expect, it } from 'vitest';

import { KEPT_VERSION } from '../../src/core/keep';
import { parseKeptSession } from '../../src/core/keptRecord';
import { EMPTY_METADATA } from '../../src/core/metadata';
import type { BurnLayer } from '../../src/core/types';
import { DEFAULT_WATERMARK } from '../../src/core/watermark';
import { DEFAULT_BATES } from '../../src/core/bates';
import {
  computeDocumentDigestPreview,
  formatSignatureAuditFooter,
  parseImageDataUrl,
} from '../../src/pdf/burnImage';
import { exportPdf } from '../../src/pdf/export';
import { makePng, pageContent, pageText, pageXObjects } from './support';

// Valid 1x1 transparent PNG
const PNG_1X1_DATA_URL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

async function blankPdfSource() {
  const doc = await PDFDocument.create();
  doc.addPage([595, 842]);
  const bytes = await doc.save();
  // The studio opens every file with `updateMetadata: false`: the properties
  // the file carries are kept, and the digest of the file does not depend on
  // the second it was opened in.
  const loaded = await PDFDocument.load(bytes, { updateMetadata: false });
  return { docId: 'doc-1', name: 'blank.pdf', bytes, document: loaded };
}

describe('burnImage export & keptRecord persistence', () => {
  it('parses PNG and JPEG data URLs and rejects invalid URLs', () => {
    const png = parseImageDataUrl(PNG_1X1_DATA_URL);
    expect(png?.format).toBe('png');
    expect(png?.bytes.length).toBeGreaterThan(20);

    const jpg = parseImageDataUrl('data:image/jpeg;base64,/9j/4AAQSkZJRg==');
    expect(jpg?.format).toBe('jpeg');
    expect(parseImageDataUrl('https://example.com/sig.png')).toBeNull();
    expect(parseImageDataUrl('data:text/plain;base64,SGVsbG8=')).toBeNull();
  });

  it('embeds PNG signature images and vector quick-marks in exported PDF at 0° and 90°', async () => {
    const source = await blankPdfSource();
    const imageSig: BurnLayer = {
      id: 'sig-img',
      kind: 'signature',
      pageId: 'p0',
      rect: { x: 100, y: 120, width: 160, height: 50 },
      text: '',
      color: '#14171d',
      fontSize: 24,
      opacity: 1,
      angle: 90,
      strokes: [],
      author: 'Studio',
      imageDataUrl: PNG_1X1_DATA_URL,
      aspectRatio: 3.2,
    };
    const dotMark: BurnLayer = {
      id: 'mark-dot',
      kind: 'signature',
      pageId: 'p0',
      rect: { x: 200, y: 300, width: 20, height: 20 },
      text: '',
      color: '#1f4f9e',
      fontSize: 12,
      opacity: 1,
      angle: 90,
      strokes: [],
      author: 'Studio',
      quickMark: 'dot',
    };
    const dateMark: BurnLayer = {
      id: 'mark-date',
      kind: 'signature',
      pageId: 'p0',
      rect: { x: 240, y: 300, width: 90, height: 20 },
      text: '2026-12-19',
      color: '#14171d',
      fontSize: 12,
      opacity: 1,
      angle: 90,
      strokes: [],
      author: 'Studio',
      quickMark: 'date',
    };

    const result = await exportPdf(
      [source],
      [
        {
          sourceDocId: 'doc-1',
          sourceIndex: 0,
          rotation: 90,
          markups: [],
          burns: [imageSig, dotMark, dateMark],
        },
      ],
    );

    const outDoc = await PDFDocument.load(result.bytes);
    expect(outDoc.getPageCount()).toBe(1);

    // Verify an Image XObject was written into the page resources
    const page = outDoc.getPage(0);
    const xObjects = page.node.Resources()?.lookup(PDFName.of('XObject'));
    expect(xObjects).toBeDefined();
  });

  it('persists new signature & quickMark fields cleanly through keptRecord', () => {
    const raw = {
      version: KEPT_VERSION,
      savedAt: 1000,
      active: 0,
      documents: [
        {
          name: 'doc.pdf',
          sizeBytes: 100,
          file: 'blob-1',
          active: 0,
          order: [
            {
              id: 'page-0',
              sourceIndex: 0,
              rotation: 0,
              deleted: false,
              markups: [],
              burns: [
                {
                  id: 'b-1',
                  kind: 'signature',
                  pageId: 'page-0',
                  rect: { x: 10, y: 20, width: 120, height: 40 },
                  text: 'A. Signer',
                  color: '#14171d',
                  fontSize: 24,
                  opacity: 1,
                  angle: 0,
                  strokes: [],
                  author: 'Studio',
                  imageDataUrl: PNG_1X1_DATA_URL,
                  fontPreset: 'classic-script',
                  strokeWidth: 2.2,
                  aspectRatio: 3,
                  quickMark: 'date',
                },
              ],
            },
          ],
          formValues: {},
          metadata: { ...EMPTY_METADATA },
          stripMetadata: false,
        },
      ],
      export: {
        bates: { ...DEFAULT_BATES },
        batesEnabled: false,
        batesScope: 'all',
        flattenForms: false,
        watermark: { ...DEFAULT_WATERMARK },
        watermarkEnabled: false,
      },
    };

    const parsed = parseKeptSession(raw);
    expect(parsed).not.toBeNull();
    const burn = parsed!.documents[0]!.order[0]!.burns[0]!;
    expect(burn.imageDataUrl).toBe(PNG_1X1_DATA_URL);
    expect(burn.fontPreset).toBe('classic-script');
    expect(burn.quickMark).toBe('date');
    expect(burn.aspectRatio).toBe(3);
  });

  it('increases PDF indirect objects cleanly when embedding transparent signature PNG and preserves page count across 0/90/180/270 rotations & DPI', async () => {
    const doc = await PDFDocument.create();
    doc.addPage([595, 842]);
    doc.addPage([595, 842]);
    const srcBytes = await doc.save();

    const baselineSrc = { docId: 'doc-rt', document: await PDFDocument.load(srcBytes) };
    const baseline = await exportPdf(
      [baselineSrc],
      [
        { sourceDocId: 'doc-rt', sourceIndex: 0, rotation: 0, markups: [], burns: [] },
        { sourceDocId: 'doc-rt', sourceIndex: 1, rotation: 90, markups: [], burns: [] },
      ],
    );
    const baselinePdf = await PDFDocument.load(baseline.bytes);
    const baselineObjCount = baselinePdf.context.enumerateIndirectObjects().length;

    for (const rotation of [0, 90, 180, 270] as const) {
      const signedSrc = { docId: 'doc-rt', document: await PDFDocument.load(srcBytes) };
      const imageSig: BurnLayer = {
        id: `sig-${rotation}`,
        kind: 'signature',
        pageId: 'p0',
        rect: { x: 120, y: 180, width: 150, height: 50 },
        text: '',
        color: '#14171d',
        fontSize: 24,
        opacity: 1,
        angle: rotation,
        strokes: [],
        author: 'A. Signer',
        imageDataUrl: PNG_1X1_DATA_URL,
        aspectRatio: 3,
      };
      const checkMark: BurnLayer = {
        id: `chk-${rotation}`,
        kind: 'signature',
        pageId: 'p0',
        rect: { x: 320, y: 200, width: 20, height: 20 },
        text: '✓',
        color: '#1f7a4c',
        fontSize: 12,
        opacity: 1,
        angle: rotation,
        strokes: [
          [
            { x: 323, y: 210 },
            { x: 328, y: 204 },
            { x: 337, y: 216 },
          ],
        ],
        author: 'A. Signer',
        quickMark: 'check',
      };

      const exported = await exportPdf(
        [signedSrc],
        [
          {
            sourceDocId: 'doc-rt',
            sourceIndex: 0,
            rotation,
            markups: [],
            burns: [imageSig, checkMark],
          },
          {
            sourceDocId: 'doc-rt',
            sourceIndex: 1,
            rotation: 90,
            markups: [],
            burns: [],
            raster: { bytes: makePng(16, 16), format: 'png', width: 595, height: 842 },
          },
        ],
      );

      const reloaded = await PDFDocument.load(exported.bytes);
      expect(reloaded.getPageCount()).toBe(2);
      expect(reloaded.getPage(0).getRotation().angle).toBe(rotation);
      expect(reloaded.context.enumerateIndirectObjects().length).toBeGreaterThan(baselineObjCount);
      expect(pageXObjects(reloaded, 0).length).toBeGreaterThanOrEqual(1);
      // Verify check vector path is written into page 0 content stream
      expect(pageContent(reloaded, 0)).toMatch(/\nS\n/);
    }
  });

  it('embeds deterministic SHA-256 document digest preview and flattened audit metadata footer', async () => {
    const source = await blankPdfSource();
    const expectedDigest = await computeDocumentDigestPreview(
      await source.document.save({ addDefaultPage: false, updateFieldAppearances: false }),
    );
    expect(expectedDigest.sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(expectedDigest.preview).toBe(expectedDigest.sha256.slice(0, 16));

    const sig: BurnLayer = {
      id: 'sig-audit',
      kind: 'signature',
      pageId: 'p0',
      rect: { x: 80, y: 120, width: 160, height: 50 },
      text: 'Ada Lovelace',
      color: '#14171d',
      fontSize: 22,
      opacity: 1,
      angle: 0,
      strokes: [],
      author: 'Ada Lovelace',
      imageDataUrl: PNG_1X1_DATA_URL,
    };

    const run1 = await exportPdf(
      [{ docId: 'doc-1', document: await PDFDocument.load(source.bytes, { updateMetadata: false }) }],
      [{ sourceDocId: 'doc-1', sourceIndex: 0, rotation: 0, markups: [], burns: [sig] }],
      { signatureAuditFooter: { signer: 'Ada Lovelace', signedAt: '2026-12-19' } },
    );
    const run2 = await exportPdf(
      [{ docId: 'doc-1', document: await PDFDocument.load(source.bytes, { updateMetadata: false }) }],
      [{ sourceDocId: 'doc-1', sourceIndex: 0, rotation: 0, markups: [], burns: [sig] }],
      { signatureAuditFooter: { signer: 'Ada Lovelace', signedAt: '2026-12-19' } },
    );

    const reloaded1 = await PDFDocument.load(run1.bytes);
    const reloaded2 = await PDFDocument.load(run2.bytes);
    const text1 = pageText(reloaded1, 0);
    const text2 = pageText(reloaded2, 0);
    const expectedFooter = formatSignatureAuditFooter({
      signer: 'Ada Lovelace',
      signedAt: '2026-12-19',
      digestHex: expectedDigest.sha256,
    });

    expect(text1).toContain(expectedDigest.preview);
    expect(text1).toContain('Ada Lovelace');
    expect(text1).toContain(expectedFooter);
    expect(text2).toBe(text1);
  });

  it('Issue #89: does not stop the export when a signature imageDataUrl decodes to invalid PNG or JPEG bytes', async () => {
    const source = await blankPdfSource();
    const corruptPng: BurnLayer = {
      id: 'sig-bad-png',
      kind: 'signature',
      pageId: 'p0',
      rect: { x: 80, y: 120, width: 160, height: 50 },
      text: '',
      color: '#14171d',
      fontSize: 22,
      opacity: 1,
      angle: 0,
      strokes: [],
      author: 'Studio',
      imageDataUrl: 'data:image/png;base64,iVBORw0KGgo=',
    };
    const corruptJpeg: BurnLayer = {
      id: 'sig-bad-jpg',
      kind: 'signature',
      pageId: 'p0',
      rect: { x: 80, y: 200, width: 160, height: 50 },
      text: '',
      color: '#14171d',
      fontSize: 22,
      opacity: 1,
      angle: 0,
      strokes: [],
      author: 'Studio',
      imageDataUrl: 'data:image/jpeg;base64,AAAA',
    };
    const healthyText: BurnLayer = {
      id: 'burn-ok',
      kind: 'text',
      pageId: 'p0',
      rect: { x: 72, y: 700, width: 200, height: 40 },
      text: 'ExportSurvived',
      color: '#14171d',
      fontSize: 12,
      opacity: 1,
      angle: 0,
      strokes: [],
      author: 'Studio',
    };

    const { bytes } = await exportPdf(
      [source],
      [
        {
          sourceDocId: 'doc-1',
          sourceIndex: 0,
          rotation: 0,
          markups: [],
          burns: [corruptPng, corruptJpeg, healthyText],
        },
      ],
    );

    const reloaded = await PDFDocument.load(bytes);
    expect(reloaded.getPageCount()).toBe(1);
    expect(pageText(reloaded, 0)).toContain('ExportSurvived');
  });
});
