/**
 * The raster types a signature may carry, and what the export does with them
 * (#140): the vault keeps a WebP, a GIF, a BMP or an AVIF, the file knows PNG
 * and JPEG — and a signature that does not travel is named, never dropped
 * without a word. What a signature draws when its image is not in the file,
 * and what the black ink does with its picture, stands beside it (#158, #159).
 */
import { PDFDocument, PDFDict, PDFName } from '@cantoo/pdf-lib';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { BurnLayer } from '../../src/core/types';
import { PdfError } from '../../src/pdf/document';
import { exportPdf } from '../../src/pdf/export';
import type { ExportOptions, ExportResult } from '../../src/pdf/exportTypes';
import type { BakeRequest } from '../../src/pdf/bakePlan';
import { fontNames } from './inkSupport';
import { pixelProofOf } from './proofDouble';
import { pageContent } from './support';

/**
 * The XObjects of a page, however many there are.
 *
 * A page without an image has no XObject at all, and the helper of the suite
 * asks for one: the count of the images is what the case is about.
 */
function xObjectsOf(doc: PDFDocument, pageIndex: number): string[] {
  const page = doc.getPages()[pageIndex];
  const resources = page?.node.Resources();
  const xobjects = resources?.lookupMaybe(PDFName.of('XObject'), PDFDict);
  if (!xobjects) return [];
  return xobjects.keys().map((key) => key.asString().replace(/^\//, ''));
}

/** A PNG of one pixel — the file knows it. */
const PNG_1X1 =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
/** A WebP of one pixel — the vault keeps it, the file does not know it. */
const WEBP_1X1 = 'data:image/webp;base64,UklGRiQAAABXRUJQVlA4IBgAAAAwAQCdASoBAAEAAUAmJaQAA3AA/v89WAAAAA==';

const signature = (patch: Partial<BurnLayer> = {}): BurnLayer => ({
  id: 'sig-1',
  kind: 'signature',
  pageId: 'p0',
  rect: { x: 80, y: 120, width: 160, height: 50 },
  text: '',
  color: '#14171d',
  fontSize: 24,
  opacity: 1,
  angle: 0,
  strokes: [],
  author: 'Studio',
  ...patch,
});

async function aPage(): Promise<{ docId: string; document: PDFDocument }> {
  const source = await PDFDocument.create();
  source.addPage([595, 842]);
  return { docId: 'doc-1', document: source };
}

/** One page of the fixture with the given ink, exported in one go. */
async function exportOf(burns: BurnLayer[], options: ExportOptions = {}): Promise<ExportResult> {
  const source = await aPage();
  return exportPdf(
    [source],
    [{ sourceDocId: 'doc-1', sourceIndex: 0, rotation: 0, markups: [], burns }],
    options,
  );
}

/** The double of a browser that draws a raster and writes it again as a PNG. */
function withABrowserThatDraws(refuses = false): () => void {
  const canvas = {
    width: 0,
    height: 0,
    getContext: () => ({
      clearRect: () => {},
      drawImage: () => {},
      getImageData: () => ({ data: new Uint8ClampedArray(4) }),
      putImageData: () => {},
    }),
    toDataURL: () => {
      if (refuses) throw new Error('The canvas is too big to be read.');
      return PNG_1X1;
    },
  };
  const document_ = {
    createElement: () => canvas,
  };
  class ImageDouble {
    src = '';
    naturalWidth = 1;
    naturalHeight = 1;
    decode(): Promise<void> {
      return Promise.resolve();
    }
  }

  const before = {
    document: (globalThis as { document?: unknown }).document,
    Image: (globalThis as { Image?: unknown }).Image,
  };
  (globalThis as { document?: unknown }).document = document_;
  (globalThis as { Image?: unknown }).Image = ImageDouble;
  return () => {
    (globalThis as { document?: unknown }).document = before.document;
    (globalThis as { Image?: unknown }).Image = before.Image;
  };
}

afterEach(() => {
  (globalThis as { document?: unknown }).document = undefined;
  (globalThis as { Image?: unknown }).Image = undefined;
});

describe('AT-T68: a signature image of a raster type the file does not know (#140)', () => {
  it('is written into the file as a PNG when the browser can draw it', async () => {
    const restore = withABrowserThatDraws();
    try {
      const source = await aPage();

      const result = await exportPdf(
        [source],
        [
          {
            sourceDocId: 'doc-1',
            sourceIndex: 0,
            rotation: 0,
            markups: [],
            burns: [signature({ imageDataUrl: WEBP_1X1 })],
          },
        ],
      );

      const written = await PDFDocument.load(result.bytes);
      expect(xObjectsOf(written, 0).length).toBe(1);
      expect(result.losses).not.toContain('signature-images');
      expect(result.losses).not.toContain('signatures-without-ink');
    } finally {
      restore();
    }
  });

  it('is named in the report when no browser can draw it', async () => {
    const source = await aPage();

    const result = await exportPdf(
      [source],
      [
        {
          sourceDocId: 'doc-1',
          sourceIndex: 0,
          rotation: 0,
          markups: [],
          burns: [signature({ imageDataUrl: WEBP_1X1 })],
        },
      ],
    );

    const written = await PDFDocument.load(result.bytes);
    expect(xObjectsOf(written, 0).length).toBe(0);
    expect(result.losses).toContain('signature-images');
    expect(result.losses).toContain('signatures-without-ink');
  });

  it('a canvas that refuses its bytes does not hold the export up', async () => {
    const restore = withABrowserThatDraws(true);
    try {
      const source = await aPage();

      const result = await exportPdf(
        [source],
        [
          {
            sourceDocId: 'doc-1',
            sourceIndex: 0,
            rotation: 0,
            markups: [],
            burns: [signature({ imageDataUrl: WEBP_1X1 })],
          },
        ],
      );

      // The file is written, and the image that is not in it is named.
      const written = await PDFDocument.load(result.bytes);
      expect(written.getPageCount()).toBe(1);
      expect(result.losses).toContain('signature-images');
    } finally {
      restore();
    }
  });

  it('a PNG of the same layer is written into the file and names nothing', async () => {
    const source = await aPage();

    const result = await exportPdf(
      [source],
      [
        {
          sourceDocId: 'doc-1',
          sourceIndex: 0,
          rotation: 0,
          markups: [],
          burns: [signature({ imageDataUrl: PNG_1X1 })],
        },
      ],
    );

    const written = await PDFDocument.load(result.bytes);
    expect(xObjectsOf(written, 0).length).toBe(1);
    expect(result.losses).not.toContain('signature-images');
    expect(result.losses).not.toContain('signatures-without-ink');
  });

  it('a signature that carries no ink at all is named in the report', async () => {
    const source = await aPage();

    const result = await exportPdf(
      [source],
      [
        {
          sourceDocId: 'doc-1',
          sourceIndex: 0,
          rotation: 0,
          markups: [],
          burns: [signature({ imageDataUrl: undefined })],
        },
      ],
    );

    const written = await PDFDocument.load(result.bytes);
    expect(written.getPageCount()).toBe(1);
    expect(result.losses).toContain('signatures-without-ink');
    expect(result.losses).not.toContain('signature-images');
  });

  it('a signature with strokes keeps its ink and names nothing', async () => {
    const source = await aPage();

    const result = await exportPdf(
      [source],
      [
        {
          sourceDocId: 'doc-1',
          sourceIndex: 0,
          rotation: 0,
          markups: [],
          burns: [
            signature({
              imageDataUrl: undefined,
              strokes: [[{ x: 100, y: 130 }, { x: 160, y: 150 }]],
            }),
          ],
        },
      ],
    );

    expect(result.losses).not.toContain('signatures-without-ink');
  });

  it('a quick mark that draws a date keeps its ink and names nothing', async () => {
    const source = await aPage();

    const result = await exportPdf(
      [source],
      [
        {
          sourceDocId: 'doc-1',
          sourceIndex: 0,
          rotation: 0,
          markups: [],
          burns: [signature({ imageDataUrl: undefined, quickMark: 'date', text: '2026-12-19' })],
        },
      ],
    );

    expect(result.losses).not.toContain('signatures-without-ink');
  });

  it('a quick mark that draws nothing is named like a signature without ink', async () => {
    const source = await aPage();

    const result = await exportPdf(
      [source],
      [
        {
          sourceDocId: 'doc-1',
          sourceIndex: 0,
          rotation: 0,
          markups: [],
          burns: [signature({ imageDataUrl: undefined, quickMark: 'date', text: '' })],
        },
      ],
    );

    expect(result.losses).toContain('signatures-without-ink');
  });

  it('a layer whose numbers are not all numbers draws nothing and is named', async () => {
    const source = await aPage();

    const result = await exportPdf(
      [source],
      [
        {
          sourceDocId: 'doc-1',
          sourceIndex: 0,
          rotation: 0,
          markups: [],
          burns: [
            signature({
              imageDataUrl: undefined,
              strokes: [[{ x: 100, y: 130 }, { x: 160, y: 150 }]],
              rect: { x: 10, y: 10, width: Number.NaN, height: 40 },
            }),
          ],
        },
      ],
    );

    expect(result.losses).toContain('signatures-without-ink');
  });
});

describe('AT-T69: the words of a signature whose image is not in the file (#158)', () => {
  it('are drawn with a carried face when they carry a sign outside WinAnsi — never as ?', async () => {
    // No browser: the WebP is lost, and the drawing falls through to the words.
    const result = await exportOf([signature({ text: '张伟', imageDataUrl: WEBP_1X1 })]);

    const written = await PDFDocument.load(result.bytes);
    expect(xObjectsOf(written, 0).length).toBe(0);
    expect(result.losses).toContain('signature-images');
    expect(result.losses).not.toContain('signatures-without-ink');
    // The sign is drawn by the Chinese face, not as two question marks.
    const content = pageContent(written, 0);
    expect(content).toContain('<00010002> Tj');
    expect(content).not.toContain('<3F3F>');
    expect(fontNames(written).some((name) => name.includes('NotoSansSC'))).toBe(true);
  });

  it('are neither drawn nor asked for when the image is in the file', async () => {
    const restore = withABrowserThatDraws();
    try {
      const result = await exportOf([signature({ text: '张伟', imageDataUrl: WEBP_1X1 })]);

      const written = await PDFDocument.load(result.bytes);
      expect(xObjectsOf(written, 0).length).toBe(1);
      expect(result.losses).not.toContain('signature-images');
      // The picture draws; the words do not, and no face travels for them.
      expect(pageContent(written, 0)).not.toContain('Tj');
      expect(fontNames(written).some((name) => name.includes('NotoSansSC'))).toBe(false);
    } finally {
      restore();
    }
  });

  it('refuse the export by name when no carried face can draw them', async () => {
    const refusal = await exportOf([signature({ text: '文件 龘', imageDataUrl: WEBP_1X1 })]).catch(
      (error: unknown) => error,
    );

    expect(refusal).toBeInstanceOf(PdfError);
    expect((refusal as PdfError).message).toContain('龘');
  });
});

describe('AT-T70: a signature picture under the black ink (#159)', () => {
  const verifyBake = () => vi.fn<(request: BakeRequest) => Promise<void>>(() => Promise.resolve());

  it('is left out and named when it cannot be turned black, and the proof is handed no picture', async () => {
    const verify = verifyBake();

    // No browser: the picture cannot be turned black, and the file carries
    // no picture in its colours.
    const result = await exportOf([signature({ imageDataUrl: PNG_1X1 })], {
      blackInkOnly: true,
      pixelProof: { ...pixelProofOf(), verifyBake: verify },
    });

    const written = await PDFDocument.load(result.bytes);
    expect(xObjectsOf(written, 0).length).toBe(0);
    expect(result.losses).toContain('signature-images');
    expect(verify).toHaveBeenCalledOnce();
    expect(verify.mock.calls[0]![0]!.regions[0]!.pictures ?? []).toEqual([]);
  });

  it('is in the file in black, and the proof is handed the picture the file carries', async () => {
    const restore = withABrowserThatDraws();
    try {
      const verify = verifyBake();

      // The double writes every picture again as the PNG: what the file
      // carries is that picture, not the WebP the layer came with.
      const result = await exportOf([signature({ imageDataUrl: WEBP_1X1 })], {
        blackInkOnly: true,
        pixelProof: { ...pixelProofOf(), verifyBake: verify },
      });

      const written = await PDFDocument.load(result.bytes);
      expect(xObjectsOf(written, 0).length).toBe(1);
      expect(result.losses).not.toContain('signature-images');
      expect(verify.mock.calls[0]![0]!.regions[0]!.pictures).toEqual([PNG_1X1]);
    } finally {
      restore();
    }
  });
});
