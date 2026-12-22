/**
 * tests/config/bandsProof.test.ts — the bands of the ribbon and the room of
 * the status bar.
 *
 * The bands of window widths in which the two buttons of the book view cost
 * the ribbon a line were written down as prose, in English only, and drifted
 * from the tree; the room of the status bar was measured on one sample. This
 * file runs `scripts/bands-proof.mjs` once: it counts the lines of the ribbon
 * at every width in both tongues and compares the bands with the ones §12
 * names, and it measures the bar at the windows where it was too narrow and
 * while a file is written. The proof fails on a band that moved and on a
 * reading that leaves the bar; the test reads what the proof said.
 */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const PROOF = join(ROOT, 'scripts', 'bands-proof.mjs');

/** Runs the proof and, when it fails, says what it printed. */
function runProof(): string {
  try {
    // The proof builds the workbench and opens thirty windows and six sweeps;
    // beside the rest of the suite it needs a good part of its budget.
    return execFileSync(process.execPath, [PROOF], { cwd: ROOT, timeout: 480_000, encoding: 'utf8' });
  } catch (cause) {
    const printed = cause instanceof Error ? cause.message : String(cause);
    throw new Error(`the proof of the bands failed: ${printed}`);
  }
}

describe('the bands of the ribbon and the room of the status bar', () => {
  it('AT-Y13 and AT-Y14 measure both in a real browser, in English and in German', { timeout: 600_000 }, () => {
    const printed = runProof();

    // The bands are the ones §12 names: in English the desk band lies under
    // the common widths, in German it moved off 1920 px.
    expect(printed).toMatch(
      /en-US, 440 px high: two pages cost the ribbon a line in 396–397 \(3 -> 4\), 546–575 \(2 -> 3\), 1016–1023 \(1 -> 2\), 1593–1700 \(1 -> 2\)\./,
    );
    expect(printed).toMatch(
      /en-US, 900 px high: two pages cost the ribbon a line in 408–409 \(3 -> 4\), 547–591 \(3 -> 4\), 1593–1700 \(1 -> 2\)\./,
    );
    expect(printed).toMatch(
      /de-DE, 900 px high: two pages cost the ribbon a line in 408–409 \(3 -> 4\), 492–539 \(4 -> 5\), 1857–1904 \(1 -> 2\)\./,
    );

    // The bar fits at every window the proof opens, and the way out of an
    // export is reached and works at all three sizes, in both tongues.
    expect(printed).toContain('nothing leaves the bar at 6 windows in both tongues');
    expect(
      printed.match(/the export at \d+ x \d+ in (en-US|de-DE): the progress lies in the bar, and its button is reached and ends the export\./g),
    ).toHaveLength(6);
    expect(printed).toContain('the bands of the ribbon are the ones §12 names, in both tongues and at three heights.');

    // The build takes no command lock of Vite: the suite runs the proof of the
    // tree beside this one, and a second build for a tree is refused.
    expect(readFileSync(PROOF, 'utf8')).toMatch(/'build',[^\]]*'--bypass-lock'/);
  });
});
