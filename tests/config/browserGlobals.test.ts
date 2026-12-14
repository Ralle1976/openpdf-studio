/**
 * The globals of Node are not the globals of a page.
 *
 * The tests run under Node, where `Buffer`, `process` and `require` are simply
 * there; the application runs in a browser, where none of them is. A module of
 * `src/` that reaches for one of them passes every test and breaks the page
 * the first time the line runs. The tests cannot see that, so this one reads
 * the sources and refuses the names: a module of the application that needs
 * bytes has `Uint8Array` and the encoders of the platform.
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

describe('the application keeps to the globals of a page', () => {
  it('no module of src names a global of Node', () => {
    const globals = [/\bBuffer\b/, /\bprocess\b/, /\brequire\(/, /['"]node:/];
    for (const file of sourceFiles(join(ROOT, 'src'))) {
      const source = readFileSync(file, 'utf8');
      for (const global of globals) {
        expect(source, relative(ROOT, file)).not.toMatch(global);
      }
    }
  });
});
