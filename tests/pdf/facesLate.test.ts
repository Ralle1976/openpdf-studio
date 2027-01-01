/**
 * The faces that are asked for late.
 *
 * The faces of the export travel in a chunk of their own, and the page does
 * not name it at its load: the first export that draws a sign outside the
 * standard fonts asks for it. A chunk that is asked for late can fail to
 * arrive — the line went away, or the site was built anew while the tab stood
 * open. These tests stand in for such a line: the module of the faces does
 * not load, and the export is read for what it says and for what it never
 * asked.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';

afterEach(() => {
  vi.doUnmock('../../src/pdf/unicodeFont');
  vi.resetModules();
});

describe('the chunk of the faces on a line that went away', () => {
  it('AT-X69 AT-U157 refuses the export of a foreign alphabet with a word, and never asks for the faces while the ink stays Latin', async () => {
    vi.resetModules();
    vi.doMock('../../src/pdf/unicodeFont', () => {
      throw new TypeError('Failed to fetch dynamically imported module');
    });
    const { burned } = await import('./inkSupport');
    const { PdfError } = await import('../../src/pdf/document');

    // The ink of the standard fonts is written without the chunk: nothing asked for it.
    expect(await burned('Approved')).toBeInstanceOf(Uint8Array);

    const refusal = await burned('Привет').catch((error: unknown) => error);
    expect(refusal).toBeInstanceOf(PdfError);
    expect((refusal as InstanceType<typeof PdfError>).code).toBe('unsupported');
    // The word names what did not come and what mends it.
    expect((refusal as Error).message).toMatch(/fonts/);
    expect((refusal as Error).message).toMatch(/anew/);
  });
});
