import { PDFDocument } from '@cantoo/pdf-lib';
import { describe, expect, it } from 'vitest';

import { DEFAULT_BATES } from '../../src/core/bates';
import { exportPdf } from '../../src/pdf/export';
import { twoBlankPages } from '../fixtures';
import { exportPage, pageText } from './support';

async function stamped(
  bates: Partial<typeof DEFAULT_BATES>,
  batesPages: number[],
  pages = 2,
): Promise<PDFDocument> {
  const source = await PDFDocument.load(await twoBlankPages());
  const { bytes } = await exportPdf(
    [{ docId: 'doc', document: source }],
    Array.from({ length: pages }, (_value, index) => exportPage('doc', index)),
    { bates: { ...DEFAULT_BATES, ...bates }, batesPages },
  );
  return PDFDocument.load(bytes);
}

describe('the Bates stamp', () => {
  it('AT-N11 writes the number into the page', async () => {
    const written = await stamped({ prefix: 'INV-', start: 7, digits: 4 }, [0]);
    expect(pageText(written, 0)).toContain('INV-0007');
  });

  it('AT-N12 leaves a page without a stamp alone', async () => {
    const written = await stamped({ prefix: 'INV-' }, [0]);
    expect(pageText(written, 1)).not.toContain('INV-');
  });

  it('AT-N13 numbers the stamped pages one after another', async () => {
    const written = await stamped({ prefix: 'INV-', digits: 2 }, [0, 1]);
    expect(pageText(written, 0)).toContain('INV-01');
    expect(pageText(written, 1)).toContain('INV-02');
  });

  it('AT-N14 writes the footer line as well', async () => {
    const written = await stamped({ prefix: 'INV-', footer: 'Confidential' }, [0]);
    expect(pageText(written, 0)).toContain('Confidential');
  });

  it('AT-N15 stamps nothing when no page is stamped', async () => {
    const written = await stamped({ prefix: 'INV-' }, []);
    expect(pageText(written, 0)).not.toContain('INV-');
  });
});
