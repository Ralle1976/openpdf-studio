import { PDFDocument, StandardFonts } from '@cantoo/pdf-lib';
import { describe, expect, it } from 'vitest';

import { DEFAULT_WATERMARK } from '../../src/core/watermark';
import type { PixelProofOptions } from '../../src/pdf/bakePlan';
import { exportPdf } from '../../src/pdf/export';
import { loadPdf } from '../../src/pdf/document';
import { verifyRestTextWith } from '../../src/pdf/restTextProof';
import { openDocument } from '../engine';
import { exportPage, makeBurn } from './support';

function fakeProof(verifyRestText: PixelProofOptions['verifyRestText']): PixelProofOptions {
  return {
    factory: async () => ({ recognize: async () => [], terminate: async () => undefined }),
    readPicture: () => async () => ({ bytes: new Uint8Array(8), width: 1, height: 1 }),
    verifyRestText,
  };
}

async function sampleDoc(): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const page = doc.addPage([595, 842]);
  page.drawText('PUBLIC LINE', { x: 72, y: 760, size: 20, font });
  page.drawText('SECRET LINE', { x: 72, y: 700, size: 20, font });
  return doc.save();
}

describe('runtime residual-text proof over exported PDFs', () => {
  it('passes when redacted text is cleanly cut out of the output PDF', async () => {
    const source = await loadPdf(await sampleDoc());
    let verified = false;
    await exportPdf(
      [{ docId: 'a', document: source }],
      [
        {
          ...exportPage('a', 0),
          burns: [makeBurn({ kind: 'redaction', rect: { x: 65, y: 690, width: 200, height: 32 } })],
        },
      ],
      {
        pixelProof: fakeProof(async (req) => {
          await verifyRestTextWith(req, openDocument);
          verified = true;
        }),
      },
    );

    expect(verified).toBe(true);
  });

  it('refuses export if getTextContent finds unredacted text inside a redaction box', async () => {
    const plainBytes = await sampleDoc();
    await expect(
      verifyRestTextWith(
        {
          bytes: plainBytes,
          regions: [{ page: 0, rects: [{ x: 65, y: 690, width: 200, height: 32 }] }],
        },
        openDocument,
      ),
    ).rejects.toMatchObject({
      code: 'unsupported',
      message: expect.stringContaining('residual text remained'),
    });
  });

  it('permits explicit overlay watermark text crossing a redacted area', async () => {
    const source = await loadPdf(await sampleDoc());
    await expect(
      exportPdf(
        [{ docId: 'a', document: source }],
        [
          {
            ...exportPage('a', 0),
            burns: [makeBurn({ kind: 'redaction', rect: { x: 200, y: 400, width: 200, height: 40 } })],
          },
        ],
        {
          watermark: { ...DEFAULT_WATERMARK, text: 'CONFIDENTIAL' },
          watermarkPages: [0],
          pixelProof: fakeProof(async (req) => verifyRestTextWith(req, openDocument)),
        },
      ),
    ).resolves.toMatchObject({ bytes: expect.any(Uint8Array) });
  });
});
