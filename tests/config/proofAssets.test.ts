/**
 * What the proof ships beside the bundle, what it may weigh, and that nothing
 * of it was written by hand.
 *
 * The engine of the proof is not bundled: its worker, its WebAssembly cores
 * and its language data travel as files of the origin and the build copies
 * them as they stand (`public/ocr`). The review of the blueprint set a trip
 * wire — a build grown past 15 MB by the assets of the proof is a rejection,
 * not a shrug — and a number nothing reads is no trip wire: the budget stood
 * in the constants with a comment promising a test of the tree.
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { PROOF_ASSET_BUDGET_BYTES, PROOF_LANGUAGES } from '../../src/pdf/ocr/constants';
import {
  ASSET_SHA256,
  assertSha256,
  correctWorker,
  LANGUAGES,
  sha256Hex,
  TESSDATA_FAST_COMMIT,
} from '../../scripts/fetch-ocr-assets.mjs';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const ASSETS = join(ROOT, 'public', 'ocr');

/** Every file under a folder, by its path from the folder and its size. */
function filesUnder(directory: string): { path: string; bytes: number }[] {
  const found: { path: string; bytes: number }[] = [];
  for (const entry of readdirSync(directory)) {
    const path = join(directory, entry);
    if (statSync(path).isDirectory()) found.push(...filesUnder(path));
    else found.push({ path: relative(ASSETS, path).split(sep).join('/'), bytes: statSync(path).size });
  }
  return found;
}

/** A text as the script writes it: a checkout may end its lines with a carriage return. */
function withoutCarriageReturns(path: string): string {
  return readFileSync(path, 'utf8').replaceAll('\r\n', '\n');
}

describe('the assets of the proof', () => {
  it('AT-P2-D03 the worker, a core and the language data of every language of the proof are in the tree', () => {
    const paths = filesUnder(ASSETS).map((file) => file.path);
    expect(paths).toContain('engine/worker.min.js');
    expect(paths).toContain('engine/tesseract-core-simd-lstm.wasm.js');
    for (const code of PROOF_LANGUAGES) {
      expect(paths).toContain(`lang/${code}.traineddata.gz`);
    }
  });

  it('they weigh less than the budget the review set', () => {
    const files = filesUnder(ASSETS);
    // The sizes travel with the failure: a budget overrun names what grew.
    const weighed = files.map((file) => `${file.path} ${file.bytes}`).join(', ');
    expect(files.reduce((sum, file) => sum + file.bytes, 0), weighed).toBeLessThan(PROOF_ASSET_BUDGET_BYTES);
  });

  it('the worker in the tree is the installed worker with the corrections of the script', () => {
    const worker = join(ASSETS, 'engine', 'worker.min.js');
    const installed = join(ROOT, 'node_modules', 'tesseract.js', 'dist', 'worker.min.js');

    // The notice says that nothing here was written by hand. Whoever edits
    // the worker, or renews the package without reading the script, is told.
    expect(withoutCarriageReturns(worker)).toBe(correctWorker(withoutCarriageReturns(installed)));
  });

  it('the worker names no host it could ask for a file, not even by default', () => {
    // Started without the address of its core or of its language data, the
    // worker of upstream asks a public CDN for them. The workbench always
    // hands both (AT-V05), and the copy in the tree has nowhere else to look.
    // The one address left is the repository the notice at the head names.
    const addresses = withoutCarriageReturns(join(ASSETS, 'engine', 'worker.min.js')).match(
      /https?:\/\/[^"'\s)]+/g,
    );
    expect(addresses).toEqual(['https://github.com/naptha/tesseract.js']);
  });

  it('a worker whose line moved is refused by name, not corrected by a guess', () => {
    expect(() => correctWorker('var moved = true;\n')).toThrow(
      /appears 0 times in the worker of tesseract\.js \(expected 1\)/,
    );
  });

  it('the notice in the tree is the notice the script writes', () => {
    expect(withoutCarriageReturns(join(ASSETS, 'NOTICE.md'))).toBe(
      withoutCarriageReturns(join(ROOT, 'scripts', 'visual-proof', 'ocr-notice-template.md')),
    );
  });

  it('Issue #59: OCR language downloads are pinned to a commit SHA and every shipped asset matches its SHA-256 in NOTICE.md', () => {
    expect(TESSDATA_FAST_COMMIT).toMatch(/^[0-9a-f]{40}$/);
    for (const lang of LANGUAGES) {
      expect(lang.url).toContain(`/raw/${TESSDATA_FAST_COMMIT}/${lang.code}.traineddata`);
      expect(lang.url).not.toContain('/raw/main/');
      expect(lang.rawSha256).toMatch(/^[0-9a-f]{64}$/);
    }

    const notice = withoutCarriageReturns(join(ASSETS, 'NOTICE.md'));
    const recorded = new Map<string, string>();
    for (const match of notice.matchAll(/^\|\s*`([^`]+)`\s*\|[^|]*\|[^|]*\|[^|]*\|\s*`([0-9a-f]{64})`\s*\|/gm)) {
      recorded.set(match[1]!, match[2]!);
    }

    const shipped = filesUnder(ASSETS).filter((f) => f.path !== 'NOTICE.md');
    expect(recorded.size).toBe(shipped.length);
    for (const file of shipped) {
      const expectedInNotice = recorded.get(file.path);
      expect(expectedInNotice, `NOTICE.md SHA-256 for ${file.path}`).toBeDefined();
      expect(ASSET_SHA256[file.path], `ASSET_SHA256 for ${file.path}`).toBe(expectedInNotice);
      const content = file.path.endsWith('.js')
        ? withoutCarriageReturns(join(ASSETS, file.path))
        : readFileSync(join(ASSETS, file.path));
      const actual = sha256Hex(content);
      expect(actual, `actual SHA-256 for ${file.path}`).toBe(expectedInNotice);
    }

    // Swapped bytes are refused by name.
    expect(() =>
      assertSha256(Buffer.from('tampered'), ASSET_SHA256['lang/eng.traineddata.gz']!, 'lang/eng.traineddata.gz'),
    ).toThrow(/SHA-256 mismatch/);
  });
});
