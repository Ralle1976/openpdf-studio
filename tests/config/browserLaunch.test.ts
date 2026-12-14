/**
 * How the scripts start their browser.
 *
 * The proofs run on desks people work at. A browser that opens a window takes
 * the desk over, and one that plays a sound is heard in a call. So every script
 * that starts Chromium starts it without a window and without a voice. This test
 * holds the rule against every start in `scripts` — against the ones nobody has
 * written yet.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

const SCRIPTS = fileURLToPath(new URL('../../scripts/', import.meta.url));
const START = 'chromium.launch(';

/** Every module of the scripts, below every folder. */
function modules(directory: string): string[] {
  const found: string[] = [];
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) found.push(...modules(path));
    else if (entry.name.endsWith('.mjs')) found.push(path);
  }
  return found;
}

/** What stands between the brackets of every start of a browser in a module. */
function startsOf(source: string): string[] {
  const options = [];
  for (const match of source.matchAll(/chromium\.launch\(/g)) {
    let depth = 1;
    let end = match.index! + START.length;
    for (; end < source.length && depth > 0; end += 1) {
      if (source[end] === '(') depth += 1;
      else if (source[end] === ')') depth -= 1;
    }
    options.push(source.slice(match.index! + START.length, end - 1));
  }
  return options;
}

describe('the starts of the browser', () => {
  it('start every browser without a window and without a voice', () => {
    const starts = modules(SCRIPTS).flatMap((path) =>
      startsOf(readFileSync(path, 'utf8')).map((options) => ({ path, options })),
    );
    expect(starts.length).toBeGreaterThan(0);
    for (const { path, options } of starts) {
      expect(options, path).toContain('headless: true');
      expect(options, path).toContain('...SILENT');
    }
  });

  it('names the flag that takes the voice of the browser once', () => {
    const pictures = readFileSync(join(SCRIPTS, 'visual-proof', 'pictures.mjs'), 'utf8');
    expect(pictures).toContain("'--mute-audio'");
  });
});
