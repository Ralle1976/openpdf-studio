// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';

import { PdfError } from '../../src/pdf/document';
import { assetUrl } from '../../src/pdf/ocr/assets';
import { loadLanguageData } from '../../src/pdf/ocr/languageData';

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('OCR asset origin guard and language data floors (#98)', () => {
  it('resolves same-origin OCR asset URLs on the workbench origin', () => {
    const url = assetUrl('lang/eng.traineddata.gz');
    const expectedOrigin = new URL(globalThis.location.href).origin;
    expect(new URL(url).origin).toBe(expectedOrigin);
    expect(url).toContain('/ocr/lang/eng.traineddata.gz');
  });

  it('keeps path traversal on the same origin', () => {
    const url = assetUrl('../engine/worker.min.js');
    const expectedOrigin = new URL(globalThis.location.href).origin;
    expect(new URL(url).origin).toBe(expectedOrigin);
  });

  it('throws PdfError(unsupported) when BASE_URL points to a foreign host', () => {
    vi.stubEnv('BASE_URL', 'https://evil.example/');
    expect(() => assetUrl('lang/eng.traineddata.gz')).toThrow(PdfError);
    try {
      assetUrl('lang/eng.traineddata.gz');
    } catch (error) {
      expect(error).toBeInstanceOf(PdfError);
      expect((error as PdfError).code).toBe('unsupported');
    }
  });

  it('rejects language data below MIN_LANGUAGE_BYTES', async () => {
    const tooSmall = new Uint8Array([0x1f, 0x8b, 0x08, 0x00, 1, 2, 3, 4]);
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(tooSmall, { status: 200, headers: { 'content-length': String(tooSmall.length) } })),
    );
    await expect(loadLanguageData('eng')).rejects.toThrow(/not what it claims to be/);
  });

  it('rejects language data whose declared content-length lies', async () => {
    const payload = new Uint8Array(250_000);
    payload[0] = 0x1f;
    payload[1] = 0x8b;
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(payload, { status: 200, headers: { 'content-length': '12345' } })),
    );
    await expect(loadLanguageData('eng')).rejects.toThrow(/declared length does not match/);
  });
});
