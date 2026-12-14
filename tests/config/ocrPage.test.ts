/**
 * What the workbench takes from the OCR engine.
 *
 * The proof speaks to the engine through the worker file of its own origin and
 * through nothing else. The page of tesseract.js — the module a bundler would
 * take for one of its values — knows a CDN as the place of its worker and a
 * blob as the way to start it. Neither may travel in the bundle, asked for or
 * not: the sources of the workbench are read for what they import, and the
 * page is imported by nothing (AT-V05, §8 of the wall).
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

describe('the page of the engine', () => {
  it('AT-V05 the workbench imports nothing from the page of tesseract.js', () => {
    for (const file of sourceFiles(join(ROOT, 'src'))) {
      const source = readFileSync(file, 'utf8');
      expect(source, relative(ROOT, file)).not.toMatch(/from\s+['"]tesseract\.js['"]/);
      expect(source, relative(ROOT, file)).not.toMatch(/import\s*\(\s*['"]tesseract\.js['"]\s*\)/);
    }
  });
});
