/**
 * The split of the bundle and the promise that stands behind it.
 *
 * `docs/QA_GATE.md` names the decision of the second wave: the two PDF engines
 * are imported statically, so that no chunk of an engine is asked for when the
 * first document opens — the engines travel in chunks of their own, but the
 * page names every chunk at its load. `AT-U06` has promised since wave 19
 * that no request goes to a host outside the origin; the static import is the
 * decision of that earlier wave, kept here because the page names the chunks.
 *
 * These tests guard both halves: the config that splits the engines, and the
 * imports that stay static. A change to either should carry a change to
 * `docs/ACCEPTANCE_TESTS.md` first.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));

/** Every TypeScript source file of the application. */
function sourceFiles(directory: string): string[] {
  const found: string[] = [];
  for (const entry of readdirSync(directory)) {
    const path = join(directory, entry);
    if (statSync(path).isDirectory()) {
      found.push(...sourceFiles(path));
    } else if (/\.tsx?$/.test(entry)) {
      found.push(path);
    }
  }
  return found;
}

describe('the split of the bundle', () => {
  it('AT-U06 loads no engine with a lazy import', () => {
    // A lazy import would move an engine into a chunk of its own that is only
    // requested when the first document opens. The page names every chunk at
    // its load; the static import keeps it so (the decision of the second wave
    // in `docs/QA_GATE.md`, under `AT-U06` as amended).
    for (const file of sourceFiles(join(ROOT, 'src'))) {
      const source = readFileSync(file, 'utf8');
      for (const engine of ['pdfjs-dist', 'pdf-lib', '@cantoo/pdf-lib']) {
        const lazy = new RegExp(`import\\s*\\(\\s*['"]${engine}['"]`);
        expect(source, relative(ROOT, file)).not.toMatch(lazy);
      }
    }
  });

  it('gives each engine a chunk of its own in the build', () => {
    const config = readFileSync(join(ROOT, 'vite.config.ts'), 'utf8');
    // Only the part after `manualChunks` counts: the font plugin names
    // `pdfjs-dist` for its own business, and the split must name both engines
    // itself.
    const split = config.slice(config.indexOf('manualChunks'));
    expect(split).toMatch(/node_modules\/pdfjs-dist/);
    expect(split).toMatch(/node_modules\/@cantoo/);
  });
});
