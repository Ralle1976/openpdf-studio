import { PDFDocument } from '@cantoo/pdf-lib';
import { describe, expect, it, vi } from 'vitest';

import { openDocument } from '../../src/state/opening';

// The viewer refuses every file: the engine reads one, the viewer shows none.
vi.mock('../../src/pdf/render', () => ({
  openViewer: () => Promise.reject(new Error('Invalid PDF structure.')),
}));

/** A document of one page, as the engine writes it. */
async function onePage(): Promise<File> {
  const pdf = await PDFDocument.create();
  pdf.addPage([595, 842]);
  return new File([new Uint8Array(await pdf.save())], 'one-page.pdf', { type: 'application/pdf' });
}

describe('opening a document', () => {
  it('AT-U109 reports a file the viewer cannot show as a damaged file, not with the words of the library', async () => {
    // The sentence of the banner is chosen by the code of the failure; a plain
    // error would put "Invalid PDF structure." on the screen.
    await expect(openDocument('doc-1', await onePage())).rejects.toMatchObject({ code: 'corrupt' });
  });

  it('AT-E04 refuses a file that is larger than the limit and names the limit', async () => {
    // The file is read into the memory of the tab twice, so a file beyond the
    // limit is refused before it is read.
    const file = await onePage();
    Object.defineProperty(file, 'size', { value: 250 * 1024 * 1024 });

    const failure: unknown = await openDocument('doc-1', file).catch((error: unknown) => error);
    expect(failure).toMatchObject({ code: 'too-large' });
    expect((failure as Error).message).toMatch(/200 MB/);
  });
});
