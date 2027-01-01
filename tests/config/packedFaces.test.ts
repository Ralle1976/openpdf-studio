/**
 * The faces the bundle carries, packed.
 *
 * The faces of the export are the better part of what the workbench ships, and
 * a font gzips to a little over half of itself. So they travel gzipped, in a
 * chunk of their own inside the bundle: `vite.config.ts` packs them when the
 * bundle is built, the browser unpacks them, and the page does not name their
 * chunk at its load — the first export that draws a sign outside the standard
 * fonts asks for it. These tests ask the unpacker and the bundle itself,
 * because a face that is packed and not unpacked is a face the export lacks,
 * and a face the first screen waits for is a screen that waits for nothing.
 */
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gunzipSync, gzipSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';

import { build } from 'vite';
import { describe, expect, it, vi } from 'vitest';

import { PdfError } from '../../src/pdf/document';
import arabicPacked from '../../src/pdf/fonts/OpenPDFArabic-Regular.ttf?gzip';
import notoSansBoldPacked from '../../src/pdf/fonts/NotoSans-Bold.ttf?gzip';
import notoSansItalicPacked from '../../src/pdf/fonts/NotoSans-Italic.ttf?gzip';
import notoSansPacked from '../../src/pdf/fonts/NotoSans-Regular.ttf?gzip';
import notoSansScPacked from '../../src/pdf/fonts/NotoSansSC-Regular.ttf?gzip';
import { unpack } from '../../src/pdf/packed';
import { firstMissInFamily } from '../../src/pdf/unicodeFont';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));

/** The faces of the workbench, with the place each is packed into. */
const FACES = [
  ['OpenPDFArabic-Regular.ttf', arabicPacked],
  ['NotoSans-Bold.ttf', notoSansBoldPacked],
  ['NotoSans-Italic.ttf', notoSansItalicPacked],
  ['NotoSans-Regular.ttf', notoSansPacked],
  ['NotoSansSC-Regular.ttf', notoSansScPacked],
] as const;

/** The bytes of a face, the way they are kept in the source. */
function sourceOf(name: string): Buffer {
  return readFileSync(join(ROOT, 'src', 'pdf', 'fonts', name));
}

interface Chunk {
  fileName: string;
  code: string;
  /** Whether the page names the chunk at its load. */
  isEntry: boolean;
}

/** The chunks of a built bundle, and the page that names what it loads first. */
async function builtBundle(): Promise<{ chunks: Chunk[]; html: string }> {
  // The bundle is built the way the workbench ships it, only without being
  // written: the chunks are asked of the build itself. The suite runs in the
  // test environment, and a bundle built in it keeps the development branches
  // of its libraries — a quarter heavier than the one that ships.
  const outDir = mkdtempSync(join(tmpdir(), 'openpdf-faces-'));
  const nodeEnv = process.env.NODE_ENV;
  process.env.NODE_ENV = 'production';
  try {
    const result = await build({ logLevel: 'silent', build: { write: false, outDir } });
    const outputs = Array.isArray(result) ? result : [result];
    const assets = outputs.flatMap((output) => ('output' in output ? output.output : []));
    return {
      chunks: assets.flatMap((asset) =>
        'code' in asset ? [{ fileName: asset.fileName, code: asset.code, isEntry: asset.isEntry }] : [],
      ),
      html: assets
        .filter((asset) => 'source' in asset && asset.fileName.endsWith('.html'))
        .map((asset) => String((asset as { source: string | Uint8Array }).source))
        .join('\n'),
    };
  } finally {
    if (nodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = nodeEnv;
    rmSync(outDir, { recursive: true, force: true });
  }
}

describe('the packed faces of the bundle', () => {
  it('AT-X68 a packed face comes back as the bytes of its source', async () => {
    for (const [name, packed] of FACES) {
      const unpacked = await unpack(packed);
      expect(Buffer.from(unpacked).equals(sourceOf(name)), name).toBe(true);
    }
  });

  it('AT-X69 a packed face that is damaged refuses the export with a word', async () => {
    const refusal = await unpack('data:application/gzip;base64,AAAA').catch(
      (error: unknown) => error,
    );

    expect(refusal).toBeInstanceOf(PdfError);
    expect((refusal as PdfError).code).toBe('unsupported');
    // The word names what mends it.
    expect((refusal as PdfError).message).toMatch(/font/);
    expect((refusal as PdfError).message).toMatch(/anew/);
  });

  it('AT-X69 a browser without the unpacker refuses the export with a word', async () => {
    vi.stubGlobal('DecompressionStream', undefined);
    try {
      // The gate asks the face before anything is embedded, so the refusal
      // comes before a file is written.
      const refusal = await firstMissInFamily('arabic', 'regular', 'أحمد').catch(
        (error: unknown) => error,
      );

      expect(refusal).toBeInstanceOf(PdfError);
      expect((refusal as PdfError).code).toBe('unsupported');
      expect((refusal as PdfError).message).toMatch(/font/);
      expect((refusal as PdfError).message).toMatch(/newer browser/);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  // The bundle is built whole for this question, and under the parallelism of
  // the suite — one worker per file — the build lost the race against the five
  // seconds the suite gives a test. The budget of the gate grows; the
  // parallelism of the suite stays.
  it('AT-U157 the built bundle carries every face gzipped, in a chunk of its own, and the entry chunk within its budget', {
    timeout: 120_000,
  }, async () => {
    const { chunks, html } = await builtBundle();
    const code = chunks.map((chunk) => chunk.code).join('\n');

    // No chunk carries the bytes of a face as they are.
    expect(code).not.toContain('data:font/ttf;base64');
    const packed = [...code.matchAll(/data:application\/gzip;base64,([A-Za-z0-9+/=]+)/g)].map(
      (match) => match[1]!,
    );

    // Every face of the source is in the bundle, and nothing else is.
    const sources = FACES.map(([name]) => sourceOf(name));
    for (const payload of packed) {
      const bytes = Buffer.from(gunzipSync(Buffer.from(payload, 'base64')));
      const known = sources.findIndex((source) => source.equals(bytes));
      expect(known, `a payload of ${payload.length} signs is no face of the source`).toBeGreaterThan(-1);
    }
    expect(packed).toHaveLength(FACES.length);

    // And the packing earns its keep: the packed faces are clearly smaller than
    // the faces would be inside a chunk, where they travel as base64.
    const raw = sources.reduce((sum, source) => sum + Math.ceil(source.length / 3) * 4, 0);
    const size = packed.reduce((sum, payload) => sum + payload.length, 0);
    expect(size).toBeLessThan(raw * 0.7);

    // The faces travel in one chunk that the page does not name at its load:
    // the entry asks for it, and only when the export needs a face.
    const carrying = chunks.filter((chunk) => chunk.code.includes('data:application/gzip;base64,'));
    expect(carrying).toHaveLength(1);
    expect(carrying[0]!.isEntry).toBe(false);
    expect(html).not.toContain(carrying[0]!.fileName);
    const entry = chunks.find((chunk) => chunk.isEntry)!;
    expect(entry.code).not.toContain('data:application/gzip;base64,');
    expect(entry.code).not.toMatch(/from\s*["'`]\.\/unicodeFont-/);
    expect(entry.code).toMatch(/import\(\s*["'`]\.\/unicodeFont-/);

    // The first screen waits for the entry chunk and for nothing of the faces:
    // on a line of 1.6 Mbit/s its budget is under two seconds, where the
    // faces alone would take seven.
    expect(gzipSync(Buffer.from(entry.code)).length).toBeLessThan(340_000);
  });
});
