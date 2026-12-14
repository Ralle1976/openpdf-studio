import { PDFDocument } from '@cantoo/pdf-lib';
import { describe, expect, it } from 'vitest';

import { DEFAULT_WATERMARK } from '../../src/core/watermark';
import { exportPdf } from '../../src/pdf/export';
import { twoBlankPages } from '../fixtures';
import { exportPage, pageContent, pageOpacities, pageText } from './support';

async function marked(
  watermark: Partial<typeof DEFAULT_WATERMARK>,
  watermarkPages: number[],
  pages = 2,
): Promise<PDFDocument> {
  const source = await PDFDocument.load(await twoBlankPages());
  const { bytes } = await exportPdf(
    [{ docId: 'doc', document: source }],
    Array.from({ length: pages }, (_value, index) => exportPage('doc', index)),
    { watermark: { ...DEFAULT_WATERMARK, ...watermark }, watermarkPages },
  );
  return PDFDocument.load(bytes);
}

describe('the watermark of an export', () => {
  it('AT-W13 writes the text into the marked page', async () => {
    const written = await marked({ text: 'ENTWURF' }, [0]);
    expect(pageText(written, 0)).toContain('ENTWURF');
  });

  it('AT-W14 leaves a page that is not marked alone', async () => {
    const written = await marked({ text: 'ENTWURF' }, [0]);
    expect(pageText(written, 1)).not.toContain('ENTWURF');
  });

  it('AT-W15 writes the opacity into the graphics state', async () => {
    const written = await marked({ opacity: 0.25 }, [0]);
    expect(pageOpacities(written, 0)).toContain(0.25);
  });

  it('AT-W16 turns the text by the angle of the mark', async () => {
    const written = await marked({ angle: -45 }, [0]);
    // The text matrix of a line at -45° carries the sine and the cosine.
    expect(pageContent(written, 0)).toMatch(/0\.70710/);
  });

  it('AT-W17 writes nothing when the text is empty', async () => {
    const written = await marked({ text: '   ' }, [0]);
    expect(pageText(written, 0)).toBe('');
  });

  it('AT-W18 marks every page of the export', async () => {
    const written = await marked({ text: 'ENTWURF' }, [0, 1]);
    expect(pageText(written, 0)).toContain('ENTWURF');
    expect(pageText(written, 1)).toContain('ENTWURF');
  });
});
