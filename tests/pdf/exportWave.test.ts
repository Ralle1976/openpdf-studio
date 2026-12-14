import { PDFName, PDFNumber } from '@cantoo/pdf-lib';
import { describe, expect, it, vi } from 'vitest';

import type { BurnLayer } from '../../src/core/types';
import { exportPdf } from '../../src/pdf/export';
import type { BakeRequest } from '../../src/pdf/bakePlan';
import { specialKindsDocument, threePages, TINY_JPEG } from '../fixtures';
import { dictionaries } from './objectModel';
import { pixelProofOf } from './proofDouble';
import { exportPage, loadDocument, makeBurn, makePng, pageContent } from './support';

const PAINTED = { x: 60, y: 60, width: 100, height: 40 };
const PICTURE = {
  bytes: makePng(595, 842),
  format: 'png' as const,
  width: 595,
  height: 842,
  pixelWidth: 595,
  pixelHeight: 842,
  scale: 1,
  painted: [PAINTED],
};

function redaction(): BurnLayer {
  return makeBurn({ id: 'redact', kind: 'redaction', rect: { x: 60, y: 700, width: 100, height: 40 } });
}

describe('the Wave 19 export contract', () => {
  it('AT-V04 refuses a picture redaction when no pixel proof is available', async () => {
    const source = await loadDocument(await threePages());

    await expect(
      exportPdf([{ docId: 'plain', document: source }], [
        { ...exportPage('plain', 0, 0, [], [redaction()]), raster: PICTURE },
      ]),
    ).rejects.toThrow(/pixel proof|proof.*available/i);
  });

  it('AT-V01 returns the measured proof scale after a clean export', async () => {
    const source = await loadDocument(await threePages());

    const result = await exportPdf(
      [{ docId: 'plain', document: source }],
      [{ ...exportPage('plain', 0, 0, [], [redaction()]), raster: PICTURE }],
      { pixelProof: pixelProofOf(PAINTED) },
    );

    expect(result.proofs).toEqual([{ page: 0, scale: 1 }]);
  });

  it('AT-L02 writes coloured pen ink black and calls the verifier with the written bytes', async () => {
    const source = await loadDocument(await threePages());
    const signature = makeBurn({
      id: 'pen',
      kind: 'signature',
      color: '#ff0000',
      strokes: [[{ x: 80, y: 80 }, { x: 120, y: 120 }, { x: 160, y: 90 }]],
    });
    const verifyBake = vi.fn<(request: BakeRequest) => Promise<void>>(() => Promise.resolve());

    const result = await exportPdf(
      [{ docId: 'plain', document: source }],
      [exportPage('plain', 0, 0, [], [signature])],
      { blackInkOnly: true, pixelProof: { ...pixelProofOf(PAINTED), verifyBake } },
    );

    expect(verifyBake).toHaveBeenCalledOnce();
    expect(verifyBake.mock.calls[0]![0]!.bytes).toEqual(result.bytes);
    expect(verifyBake.mock.calls[0]![0]!.regions[0]!.strokes.length).toBeGreaterThan(0);
    const content = pageContent(await loadDocument(result.bytes), 0);
    expect(content).toContain('0 0 0 RG');
    expect(content).not.toContain('1 0 0 RG');
  });

  it('AT-L04 refuses black-only when its written-file verifier is missing', async () => {
    const source = await loadDocument(await threePages());

    await expect(
      exportPdf([{ docId: 'plain', document: source }], [exportPage('plain', 0)], {
        blackInkOnly: true,
        pixelProof: pixelProofOf(PAINTED),
      }),
    ).rejects.toThrow(/verifier|verify|cannot be verified/i);
  });

  it('AT-L03 measures a page that stayed a page exactly, whatever was asked of its pictures', async () => {
    const source = await loadDocument(await threePages());
    const verifyBake = vi.fn<(request: BakeRequest) => Promise<void>>(() => Promise.resolve());

    // The pictures of the pages are written again as JPEG. The page is not:
    // its ink is vector black, and the read-back of it is lossless.
    await exportPdf(
      [{ docId: 'plain', document: source }],
      [exportPage('plain', 0, 0, [], [redaction()])],
      {
        blackInkOnly: true,
        compressImages: { dpi: 150, quality: 0.8, pictureOfImage: async () => null },
        pixelProof: { ...pixelProofOf(PAINTED), verifyBake },
      },
    );

    expect(verifyBake.mock.calls[0]![0]!.regions.map((region) => region.tolerant)).toEqual([false]);
  });

  it('AT-L03 gives the tolerance of a JPEG to a page written as a JPEG picture alone', async () => {
    const source = await loadDocument(await threePages());
    const verifyBake = vi.fn<(request: BakeRequest) => Promise<void>>(() => Promise.resolve());

    for (const format of ['png', 'jpeg'] as const) {
      const raster = { ...PICTURE, format, bytes: format === 'jpeg' ? TINY_JPEG : PICTURE.bytes };
      await exportPdf(
        [{ docId: 'plain', document: source }],
        [{ ...exportPage('plain', 0, 0, [], [redaction()]), raster }],
        { blackInkOnly: true, pixelProof: { ...pixelProofOf(PAINTED), verifyBake } },
      );

      expect(verifyBake.mock.calls.at(-1)![0]!.regions[0]!.tolerant).toBe(format === 'jpeg');
    }
  });

  it('AT-V09 writes no file when the export is pulled while its pages are written', async () => {
    const source = await loadDocument(await threePages());
    const controller = new AbortController();

    const writing = exportPdf([{ docId: 'plain', document: source }], [exportPage('plain', 0)], {
      pixelProof: { ...pixelProofOf(PAINTED), signal: controller.signal },
    });
    controller.abort();

    await expect(writing).rejects.toMatchObject({ name: 'AbortError' });
  });

  it('AT-V09 writes no file when the export is pulled after its proof', async () => {
    const source = await loadDocument(await threePages());
    const controller = new AbortController();
    const verifyBake = vi.fn<(request: BakeRequest) => Promise<void>>(() => {
      controller.abort();
      return Promise.resolve();
    });

    await expect(
      exportPdf([{ docId: 'plain', document: source }], [exportPage('plain', 0)], {
        blackInkOnly: true,
        pixelProof: { ...pixelProofOf(PAINTED), verifyBake, signal: controller.signal },
      }),
    ).rejects.toMatchObject({ name: 'AbortError' });
  });

  it('AT-G01 / AT-G02 reports hidden annotations and strips them only on request', async () => {
    const source = await loadDocument(await threePages());
    const page = source.getPages()[0]!;
    for (const flag of [1, 2, 32]) {
      const annotation = source.context.obj({ Type: 'Annot', Subtype: 'Text', Rect: [10, 10, 20, 20], F: PDFNumber.of(flag) });
      page.node.addAnnot(source.context.register(annotation));
    }

    const options = [{ docId: 'plain', document: source }];
    const pages = [exportPage('plain', 0)];
    const reported = await exportPdf(options, pages);
    expect(reported.hiddenAnnotations).toBe(3);

    const stripped = await exportPdf(options, pages, { stripHiddenAnnotations: true });
    expect(stripped.hiddenAnnotations).toBe(0);
    const written = await loadDocument(stripped.bytes);
    expect(written.getPages()[0]!.node.Annots()?.size() ?? 0).toBe(0);
  });

  it('AT-G03 applies the same explicit strip to a hidden signature field without signing anything', async () => {
    const source = await loadDocument(await specialKindsDocument());
    const signature = dictionaries(source).find((dict) => dict.get(PDFName.of('FT'))?.toString() === '/Sig');
    expect(signature).toBeDefined();
    signature!.set(PDFName.of('F'), PDFNumber.of(2));

    const result = await exportPdf([{ docId: 'form', document: source }], [exportPage('form', 0)], {
      stripHiddenAnnotations: true,
    });

    const written = await loadDocument(result.bytes);
    expect(dictionaries(written).some((dict) => dict.get(PDFName.of('FT'))?.toString() === '/Sig')).toBe(false);
    expect(result.hiddenAnnotations).toBe(0);
  });
});
