import { PDFDocument, StandardFonts } from '@cantoo/pdf-lib';
import { describe, expect, it, vi } from 'vitest';

import * as renderMod from '../../src/pdf/render';
import { exportText } from '../../src/state/delivery';
import { snapshot } from '../../src/state/document';
import type { DocumentState } from '../../src/state/types';
import { openDocument } from '../engine';

async function buildSecretPdf(): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  const page = pdf.addPage([595, 842]);
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  page.drawText('QUARTERLY SECRET REPORT', { x: 60, y: 760, size: 16, font });
  page.drawText('Original body line', { x: 60, y: 700, size: 12, font });
  return pdf.save();
}

describe('Issue #26: exportText redaction safety and inline text edits', () => {
  it('removes redacted words and includes inline text edits in both TXT and Markdown exports', async () => {
    const bytes = await buildSecretPdf();
    const pdf = await PDFDocument.load(bytes);
    const viewer = await openDocument(bytes);
    const openViewerSpy = vi
      .spyOn(renderMod, 'openViewer')
      .mockImplementation((data) => openDocument(data));
    try {
      const file = new File([bytes as unknown as BlobPart], 'secret-report.pdf', {
        type: 'application/pdf',
      });
      const order = [
        {
          id: 'page-0',
          sourceIndex: 0,
          rotation: 0 as const,
          deleted: false,
          markups: [],
          burns: [
            {
              id: 'burn-redact-1',
              kind: 'redaction' as const,
              pageId: 'page-0',
              rect: { x: 50, y: 745, width: 120, height: 30 },
              text: '',
              color: '#000000',
              fontSize: 12,
              opacity: 1,
              angle: 0,
              strokes: [],
              author: '',
            },
          ],
          textEdits: [
            {
              id: 'te-1',
              pageId: 'page-0',
              rect: { x: 55, y: 695, width: 150, height: 18 },
              sourceRect: { x: 55, y: 695, width: 150, height: 18 },
              anchor: { x: 60, y: 700 },
              text: 'EDITED_LINE_MARKER_XYZ',
              originalText: 'Original body line',
              fontSize: 12,
              color: '#000000',
              bgColor: '#ffffff',
              fontFamily: 'sans' as const,
              bold: false,
              italic: false,
              angle: 0,
            },
          ],
        },
      ];
      const base: Omit<DocumentState, 'initial'> = {
        id: 'doc-secret',
        name: 'secret-report.pdf',
        sizeBytes: bytes.byteLength,
        source: file,
        pdf,
        viewer,
        pageCount: 1,
        pageSizes: [{ width: 595, height: 842 }],
        order,
        active: 0,
        selection: [],
        anchor: null,
        formFields: [],
        formValues: {},
        metadata: { title: '', author: '', subject: '', keywords: '', creator: '', producer: '' },
        stripMetadata: false,
        outline: [],
        past: [],
        future: [],
      };
      const doc: DocumentState = { ...base, initial: snapshot(base) };

      const txt = await exportText(doc, 'txt');
      const md = await exportText(doc, 'md');

      expect(txt).not.toBeNull();
      expect(md).not.toBeNull();
      for (const output of [txt!, md!]) {
        expect(output).not.toContain('QUARTERLY');
      }
      expect(txt).toContain('EDITED_LINE_MARKER_XYZ');
      // In the Markdown the signs of the language stand escaped (#173); the words of the edit are all there.
      expect(md).toContain('EDITED\\_LINE\\_MARKER\\_XYZ');
    } finally {
      openViewerSpy.mockRestore();
      await (viewer as { destroy?: () => Promise<void> }).destroy?.();
    }
  });
});
