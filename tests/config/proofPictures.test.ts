/**
 * tests/config/proofPictures.test.ts — the pictures of the proof.
 *
 * The proof writes twenty-three pictures, and the tree carries them. This file asks
 * the two questions that matter about them: does a run write the same picture
 * twice, and does a run leave the pictures of the tree alone?
 */
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { platformDirectory } from '../../scripts/visual-proof/pictures.mjs';
import { visibleDifferences } from './picture';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const PROOF = join(ROOT, 'scripts', 'visual-proof.mjs');
const PICTURES_ROOT = join(ROOT, 'docs', 'visual-proof');
const PICTURES = join(PICTURES_ROOT, platformDirectory());

/**
 * Every picture of a directory of the proof, as it stands.
 */
function picturesIn(directory: string): Map<string, Buffer> {
  const found = new Map<string, Buffer>();
  for (const name of readdirSync(directory)) {
    if (!name.endsWith('.png')) continue;
    found.set(name, readFileSync(join(directory, name)));
  }
  return found;
}

/**
 * Runs the proof and, when it fails, says what it printed.
 *
 * A gate that went red and cannot say why is a comment: under the parallelism
 * of the full suite the proof lost time to a hundred other workers, and the
 * plain `Command failed` of `execFileSync` hid the cause. The output of the
 * run is carried into the error, so the failure names its own cause.
 */
function runProof(out: string): void {
  try {
    // The proof takes about forty seconds on a quiet machine; beside a hundred
    // workers it has been seen to take several times that. The budget of a run
    // is five minutes, and the budget of the test covers two runs beside the
    // suite.
    execFileSync(process.execPath, [PROOF, '--out', out], {
      cwd: ROOT,
      timeout: 300_000,
      encoding: 'utf8',
    });
  } catch (cause) {
    const printed = cause instanceof Error ? cause.message : String(cause);
    throw new Error(`the proof run failed: ${printed}`);
  }
}

describe('the pictures of the proof', () => {
  // The import of the comparison was left at the five seconds the suite gives
  // every test, and under the parallelism of the full suite — one worker per
  // file — it lost the race and the gate went red with a timeout. The gate
  // grows the budget of the import rather than lowering the parallelism of the
  // suite: a suite that runs this gate beside a hundred other files stays
  // whole.
  it('AT-H14 names the pictures that differ and how far they differ', { timeout: 120_000 }, async () => {
    const { comparePictures } = await import('../../scripts/visual-proof/pictures.mjs');

    // The pictures of the tree compared with themselves: nothing differs.
    expect(comparePictures(PICTURES, PICTURES)).toEqual([]);

    const scratch = mkdtempSync(join(tmpdir(), 'openpdf-compare-'));
    try {
      // A picture of another page under the name of a picture of the tree: the
      // comparison names the picture and counts the pixels that differ.
      copyFileSync(join(PICTURES, 'first-run.png'), join(scratch, 'as-opened.png'));
      const differences = comparePictures(scratch, PICTURES);
      const named = differences.find((difference) => difference.name === 'as-opened.png');
      expect(named).toBeDefined();
      expect(named!.count).toBeGreaterThan(0);

      // A picture that the tree does not hold is named as well.
      const missing = differences.find((difference) => difference.name === 'first-run.png');
      expect(missing?.count).toBe(-1);
    } finally {
      rmSync(scratch, { recursive: true, force: true });
    }
  });

  it(
    'AT-H08 and AT-H14 write the same pictures twice and leave the tree clean',
    () => {
      // A proof that writes a different picture every time cannot tell a buyer
      // whether the product changed, so two runs are compared with each other.
      //
      // Neither run writes into the tree. A gate that rewrites the pictures it
      // compares itself with would pass the second time it runs, whatever the
      // tree holds: the first run left its own drawings behind, and the second
      // found them and called them the pictures of the tree. The pictures of
      // the tree are renewed by `npm run proof:commit` and by nothing else.
      const tree = picturesIn(PICTURES);
      expect(tree.size).toBe(23);

      // Every platform that carries pictures carries the same twenty-three
      // names: a renewal that drops a picture of one platform is named here,
      // and so is the one that carries a picture of its own invention.
      for (const entry of readdirSync(PICTURES_ROOT, { withFileTypes: true })) {
        if (!entry.isDirectory()) continue;
        const others = picturesIn(join(PICTURES_ROOT, entry.name));
        expect([...others.keys()].sort(), entry.name).toEqual([...tree.keys()].sort());
      }

      // The root of the pictures holds directories only: a set of pictures
      // that wandered out of its platform directory would stand here.
      expect(readdirSync(PICTURES_ROOT).filter((name) => name.endsWith('.png'))).toEqual([]);

      const first = mkdtempSync(join(tmpdir(), 'openpdf-proof-test-'));
      const second = mkdtempSync(join(tmpdir(), 'openpdf-proof-test-'));
      try {
        runProof(first);
        runProof(second);

        const one = picturesIn(first);
        const two = picturesIn(second);
        expect(one.size).toBe(23);
        expect(two.size).toBe(23);
        expect([...two.keys()].sort()).toEqual([...one.keys()].sort());

        // The pictures are compared as what they show: a tile boundary rounds
        // the antialiasing of a border a little differently from one run to the
        // next, and that is not a change of the tree. A changed word or a moved
        // panel is.
        for (const [name, bytes] of two) {
          expect(visibleDifferences(one.get(name)!, bytes), name).toBe(0);
        }

        // The tree carries the same pictures it carried before the runs.
        const after = picturesIn(PICTURES);
        expect(after.size).toBe(23);
        for (const [name, bytes] of tree) {
          expect(visibleDifferences(bytes, after.get(name)!), name).toBe(0);
        }
      } finally {
        rmSync(first, { recursive: true, force: true });
        rmSync(second, { recursive: true, force: true });
      }
    },
    720_000,
  );
});
