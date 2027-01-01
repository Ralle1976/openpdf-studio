/**
 * What the live smoke reads out of the bundles of a page, and out of the
 * headers of a host.
 *
 * `scripts/live-smoke.mjs` asks the live target whether it works, and the
 * check of the worker CSP needs the paths of the worker scripts first. pdf.js
 * writes the path of its worker into a chunk of its own, not into the entry
 * (#76), and the entry names the crop worker (#150): the smoke reads every
 * bundle the page names. These tests hold the discovery to a chunk graph
 * written down here and to the chunk graph of a real build, and hold the
 * page header check to the headers the reference host answers.
 */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { build } from 'vite';
import { describe, expect, it } from 'vitest';

import { assertPageSecurityHeaders, bundlesOf, extractWorkerPaths, workerPathsOf } from '../../scripts/live-smoke.mjs';

// The chunks of a page in the order the page names them.
const CROP = 'assets/ocrCrop.worker-9z8Y7x6w.js';
const READER = 'assets/pdf.worker.min-C3d4E5f6.mjs';
const PAGE: Record<string, string> = {
  'assets/index-Ab12Cd34.js':
    'import{r as reader}from"./pdfjs-Ef56Gh78.js";new Worker(new URL(`/assets/ocrCrop.worker-9z8Y7x6w.js`,``+import.meta.url),{type:`classic`});',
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

describe('the live smoke finds every worker script across the bundles of a page (AT-H25)', () => {
  it('Issue #76 and #150: reads past the entry to the chunk of the reader, and the crop worker out of the entry', async () => {
    const { asked, open } = served();

    await expect(workerPathsOf(Object.keys(PAGE), open)).resolves.toEqual([CROP, READER]);
    expect(asked).toEqual(Object.keys(PAGE));
  });

  it('names a worker once where a bundle names it twice, and none where a bundle names none', () => {
    expect(extractWorkerPaths(`${READER} ${READER} ./pdf.worker.mjs`)).toEqual([READER]);
    expect(extractWorkerPaths(PAGE['assets/pdf-9f8e7d6c.js']!)).toEqual([]);
  });

  it('holds the caching of every bundle it reads, and the answer of one it cannot read', async () => {
    await expect(workerPathsOf(Object.keys(PAGE), served({ 'cache-control': 'no-cache' }).open)).rejects.toThrow(
      'Asset Cache-Control is too short',
    );
    await expect(workerPathsOf(['assets/missing.js'], served().open)).rejects.toThrow('assets/missing.js answered 404.');
  });

  // The bundle is built whole for this question, under a budget of its own (see
  // the packed faces): the chunk graph of a real build is what the smoke reads.
  it('Issue #150: over the chunk graph of a real build, finds every worker script the build made', { timeout: 120_000 }, async () => {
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

      const workers = (await workerPathsOf(bundlesOf(page), open)).sort();

      // Every worker script this build made is found, and nothing that is not one.
      const made = files
        .map((file) => file.fileName)
        .filter((name) => /^assets\/[A-Za-z0-9._-]*worker[A-Za-z0-9._-]*\.m?js$/.test(name))
        .sort();
      expect(workers).toEqual(made);
      expect(workers).toEqual([
        expect.stringMatching(/^assets\/ocrCrop\.worker-[A-Za-z0-9_-]+\.js$/),
        expect.stringMatching(/^assets\/pdf\.worker\.min-[A-Za-z0-9_-]+\.mjs$/),
      ]);
    } finally {
      rmSync(outDir, { recursive: true, force: true });
    }
  });
});

describe('the page header check of the live smoke (AT-H25)', () => {
  /** The headers the reference host answers the page with (`docs/HOST_SECURITY_HEADERS.md`). */
  const HOST = {
    'strict-transport-security': 'max-age=31536000; includeSubDomains',
    'x-content-type-options': 'nosniff',
    'referrer-policy': 'no-referrer',
    'permissions-policy': 'camera=(), microphone=(), geolocation=()',
    'cross-origin-opener-policy': 'same-origin',
    'content-security-policy': "frame-ancestors 'none'; upgrade-insecure-requests",
    'cache-control': 'no-cache',
  };

  it('passes the headers of the reference host', () => {
    expect(() => assertPageSecurityHeaders(HOST, true)).not.toThrow();
  });

  it('Issue #150: names a permissions policy that leaves a device open, and an opener policy that is not same-origin', () => {
    expect(() =>
      assertPageSecurityHeaders({ ...HOST, 'permissions-policy': 'camera=(self), microphone=(), geolocation=()' }, true),
    ).toThrow("missing/invalid Permissions-Policy closing camera.");
    // An opener policy of another value is refused as a missing one is.
    expect(() =>
      assertPageSecurityHeaders({ ...HOST, 'cross-origin-opener-policy': 'unsafe-none' }, true),
    ).toThrow('missing/invalid Cross-Origin-Opener-Policy: same-origin.');
  });
});
