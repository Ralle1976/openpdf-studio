/**
 * tests/config/bookViewProof.test.ts — the proof of the book view.
 *
 * The suite names the place of every page while two pages are shown, but it
 * names classes: the tree it runs in lays nothing out, and no line of two
 * pages stands behind the names. The proof of the book view
 * (`scripts/book-view-proof.mjs`) builds the workbench, opens a document in a
 * real browser and measures where the pages lie — at a desk, on a phone, and
 * among pages of two shapes — and fails on a page that does not lie as the
 * specification says. This file runs it twice: a proof that drew another
 * picture every time could not tell a buyer whether the book view changed.
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { readPicture, visibleDifferences } from './picture';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const PROOF = join(ROOT, 'scripts', 'book-view-proof.mjs');
const PICTURES = join(ROOT, 'docs', 'visual-proof-book');

/** The pictures the proof writes, with the size of the window each is taken in. */
const PICTURES_TAKEN: Record<string, [number, number]> = {
  'book-desktop.png': [1440, 900],
  'book-desktop-cover.png': [1440, 900],
  'book-mixed.png': [1440, 900],
  'book-phone.png': [390, 844],
};

/** Every picture of a directory, as it stands. */
function picturesIn(directory: string): Map<string, Buffer> {
  const found = new Map<string, Buffer>();
  for (const name of readdirSync(directory)) {
    if (name.endsWith('.png')) found.set(name, readFileSync(join(directory, name)));
  }
  return found;
}

/** Runs the proof into a directory outside the tree and returns what it printed. */
function runProof(out: string): string {
  try {
    // The proof builds the workbench and opens three windows; beside the rest
    // of the suite it needs a good part of its budget.
    return execFileSync(process.execPath, [PROOF, '--out', out], {
      cwd: ROOT,
      timeout: 300_000,
      encoding: 'utf8',
    });
  } catch (cause) {
    const printed = cause instanceof Error ? cause.message : String(cause);
    throw new Error(`the proof of the book view failed: ${printed}`);
  }
}

describe('the proof of the book view', () => {
  it('AT-Y10 measures the pages in a real browser at a desk and on a phone, the same way twice', { timeout: 600_000 }, () => {
    const tree = picturesIn(PICTURES);
    expect([...tree.keys()].sort()).toEqual(Object.keys(PICTURES_TAKEN).sort());

    const first = mkdtempSync(join(tmpdir(), 'openpdf-book-proof-'));
    const second = mkdtempSync(join(tmpdir(), 'openpdf-book-proof-'));
    try {
      const printed = runProof(first);
      runProof(second);

      // What was measured is said: the three places the proof opens. The
      // widest spread of a document fills the room, whichever spread the
      // document opens on.
      expect(printed).toMatch(/at the desk: the spread is \d+ px wide in a room of \d+ px/);
      expect(printed).toMatch(
        /among pages of two shapes: every spread shares a top edge, the widest spread fills the room in \d+ px of \d+ px, and the canvas scrolls 0 px sideways/,
      );
      expect(printed).toMatch(/on the phone: the spread is \d+ px wide in a room of \d+ px/);
      // What the ribbon needs: the two buttons leave it its lines, at the
      // desk and on the phone.
      expect(printed.match(/the two buttons leave the ribbon its \d+ lines/g)).toHaveLength(2);

      // The build takes no command lock of Vite: the suite runs the proof of
      // the tree beside this one, and a second build for a tree is refused.
      expect(readFileSync(PROOF, 'utf8')).toMatch(/'build',[^\]]*'--bypass-lock'/);

      const one = picturesIn(first);
      const two = picturesIn(second);
      expect([...one.keys()].sort()).toEqual(Object.keys(PICTURES_TAKEN).sort());
      expect([...two.keys()].sort()).toEqual(Object.keys(PICTURES_TAKEN).sort());

      for (const [name, [width, height]] of Object.entries(PICTURES_TAKEN)) {
        // Taken at the size of the desk and of the phone the specification names.
        const picture = readPicture(one.get(name)!);
        expect([picture.width, picture.height], name).toEqual([width, height]);

        // The pictures are compared as what they show, the way the proof of
        // the tree compares its own.
        expect(visibleDifferences(one.get(name)!, two.get(name)!), name).toBe(0);
      }

      // The tree carries the pictures it carried before the runs.
      const after = picturesIn(PICTURES);
      for (const [name, bytes] of tree) {
        expect(bytes.equals(after.get(name)!), name).toBe(true);
      }
    } finally {
      rmSync(first, { recursive: true, force: true });
      rmSync(second, { recursive: true, force: true });
    }
  });
});
