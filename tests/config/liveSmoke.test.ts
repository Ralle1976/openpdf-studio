/**
 * What the live smoke reads out of the bundles of a page.
 *
 * `scripts/live-smoke.mjs` asks the live target whether it works, and the
 * check of the reader worker CSP needs the path of that worker first. pdf.js
 * writes the path into a chunk of its own, not into the entry (#76), so the
 * smoke reads every bundle the page names until one carries it. These tests
 * hold the discovery to a chunk graph written down here and to the chunk
 * graph of a real build.
 */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { build } from 'vite';
import { describe, expect, it } from 'vitest';

import {
  assertNoServerVersion,
  assertRevalidatedCacheHeaders,
  bundlesOf,
  extractReaderWorkerPath,
  ocrAssetsOf,
  readerWorkerPathOf,
} from '../../scripts/live-smoke.mjs';

// The chunks of a page in the order the page names them.
const PAGE: Record<string, string> = {
  'assets/index-Ab12Cd34.js': 'import{r as reader}from"./pdfjs-Ef56Gh78.js";import{e as engine}from"./pdf-9f8e7d6c.js";',
  'assets/pdf-9f8e7d6c.js': '/* the engine of the export */',
  'assets/pdfjs-Ef56Gh78.js': 'const worker = new URL("assets/pdf.worker.min-C3d4E5f6.mjs", import.meta.url);',
  'assets/rolldown-C1d2E3f4.js': '/* the runtime of the bundler */',
};
const CACHED = { 'cache-control': 'public, max-age=31536000, immutable' };

/** The bundles as a host answers them, and the ones that were asked for. */
function served(cacheControl: Record<string, string> = CACHED) {
  const asked: string[] = [];
  const open = (name: string) => {
    asked.push(name);
    const code = PAGE[name];
    if (code === undefined) return Promise.resolve({ ok: false, status: 404, headers: {}, text: () => Promise.resolve('') });
    return Promise.resolve({ ok: true, status: 200, headers: cacheControl, text: () => Promise.resolve(code) });
  };
  return { asked, open };
}

describe('the live smoke finds the reader worker across the bundles of a page', () => {
  it('Issue #76: reads past the entry to the chunk of the reader, and stops at the one that names the worker', async () => {
    expect(extractReaderWorkerPath(PAGE['assets/index-Ab12Cd34.js']!)).toBeNull();

    const { asked, open } = served();

    await expect(readerWorkerPathOf(Object.keys(PAGE), open)).resolves.toBe('assets/pdf.worker.min-C3d4E5f6.mjs');
    expect(asked).toEqual(Object.keys(PAGE).slice(0, 3));
  });

  it('Issue #76: fails by name when no bundle names a worker', async () => {
    const names = ['assets/pdf-9f8e7d6c.js', 'assets/rolldown-C1d2E3f4.js'];

    await expect(readerWorkerPathOf(names, served().open)).rejects.toThrow(
      'could not locate hashed pdf.worker asset path in any bundle.',
    );
  });

  it('holds the caching of every bundle it reads, and the answer of one it cannot read', async () => {
    await expect(readerWorkerPathOf(Object.keys(PAGE), served({ 'cache-control': 'no-cache' }).open)).rejects.toThrow(
      'Asset Cache-Control is too short',
    );
    await expect(readerWorkerPathOf(['assets/missing.js'], served().open)).rejects.toThrow('assets/missing.js answered 404.');
  });

  // The bundle is built whole for this question, under a budget of its own (see
  // the packed faces): the chunk graph of a real build is what the smoke reads.
  it('Issue #76: over the chunk graph of a real build, finds the worker where the build put it', { timeout: 120_000 }, async () => {
    const outDir = mkdtempSync(join(tmpdir(), 'openpdf-smoke-'));
    try {
      const result = await build({ logLevel: 'silent', build: { write: false, outDir } });
      const outputs = Array.isArray(result) ? result : [result];
      const files = outputs.flatMap((output) => ('output' in output ? output.output : []));
      const code: Record<string, string> = Object.fromEntries(
        files.filter((file) => 'code' in file).map((file) => [file.fileName, file.code]),
      );
      const built = files.find((file) => file.type === 'asset' && file.fileName === 'index.html');
      const page = built?.type === 'asset' ? String(built.source) : '';
      const open = (name: string) =>
        Promise.resolve({ ok: true, status: 200, headers: CACHED, text: () => Promise.resolve(code[name] ?? '') });

      const worker = await readerWorkerPathOf(bundlesOf(page), open);

      // The path is a file this build made, and of the form the worker is named by.
      expect(files.map((file) => file.fileName)).toContain(worker);
      expect(worker).toMatch(/^assets\/pdf\.worker\.min-[A-Za-z0-9_-]+\.mjs$/);
    } finally {
      rmSync(outDir, { recursive: true, force: true });
    }
  });
});

describe('the live smoke holds the files that carry no hash in their name to the caching the host document names (AT-T85)', () => {
  const DAY = { 'cache-control': 'public, max-age=86400' };
  const MONTH = { 'cache-control': 'public, max-age=2592000, immutable' };

  it('Issue #174: lists the engine of the OCR and its languages as the page asks for them, and no notice', async () => {
    const assets = await ocrAssetsOf();
    expect(assets).toEqual([
      'ocr/engine/tesseract-core-lstm.wasm.js',
      'ocr/engine/tesseract-core-simd-lstm.wasm.js',
      'ocr/engine/worker.min.js',
      'ocr/lang/deu.traineddata.gz',
      'ocr/lang/eng.traineddata.gz',
    ]);
    // The names are the ones the page asks for: relative to it, with the slashes of an address.
    for (const name of assets) expect(name).toMatch(/^ocr\/[a-z0-9/.\-]+$/);
  });

  it('Issue #174: holds such a file to a day at most, and never as immutable', () => {
    expect(() => assertRevalidatedCacheHeaders('ocr/engine/worker.min.js', DAY)).not.toThrow();
    expect(() => assertRevalidatedCacheHeaders('ocr/lang/deu.traineddata.gz', { 'cache-control': 'no-cache' })).not.toThrow();
    expect(() => assertRevalidatedCacheHeaders('ocr/engine/worker.min.js', MONTH)).toThrow('ocr/engine/worker.min.js answered "public, max-age=2592000, immutable"');
    expect(() => assertRevalidatedCacheHeaders('ocr/engine/worker.min.js', { 'cache-control': 'public, max-age=2592000' })).toThrow(
      'a day at most',
    );
    expect(() => assertRevalidatedCacheHeaders('ocr/lang/eng.traineddata.gz', {})).toThrow('a day at most');
  });

  it('Issue #174: lets no version of the server stand in the Server header', () => {
    expect(() => assertNoServerVersion({ server: 'nginx' })).not.toThrow();
    expect(() => assertNoServerVersion({})).not.toThrow();
    expect(() => assertNoServerVersion({ server: 'nginx/1.24.0 (Ubuntu)' })).toThrow('Server header names a version: "nginx/1.24.0 (Ubuntu)".');
  });
});
