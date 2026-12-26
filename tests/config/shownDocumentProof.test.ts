/**
 * tests/config/shownDocumentProof.test.ts — the proof of the shown document.
 *
 * The suites prove the deletion of a page, the redaction, the merge, the OCR
 * and the jump to a page one by one, on trees that lay nothing out and write
 * no file. The proof of the shown document
 * (`scripts/shown-document-proof.mjs`) walks them in order in a real browser
 * and reads back every file the workbench writes. This file runs it once and
 * reads what it said: no file carries a page that is not shown, the jump to
 * the first page arrives, the version of the build is reached, and the lines
 * of the help are as tall as a finger.
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { readPicture } from './picture';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const PROOF = join(ROOT, 'scripts', 'shown-document-proof.mjs');

/** What a finger reaches, in pixels: the target the theme names. */
const FINGER = 44;

/** The pictures the proof takes, with the size of the window each is taken in. */
const PICTURES_TAKEN: Record<string, [number, number]> = {
  'desk-covered.png': [1440, 900],
  'desk-ocr.png': [1440, 900],
  'phone-first-page.png': [390, 844],
  'version-852x393.png': [852, 393],
  'version-393x852.png': [393, 852],
  'version-800x600-document.png': [800, 600],
  'version-1024x768-document.png': [1024, 768],
  'help-desk.png': [1440, 900],
  'help-phone.png': [393, 852],
  'help-landscape.png': [852, 393],
};

/** Runs the proof into a directory outside the tree and returns what it printed. */
function runProof(out: string): string {
  try {
    // The proof builds the workbench, opens fifteen windows and lets the OCR read
    // two pages; beside the rest of the suite it needs a good part of its budget.
    return execFileSync(process.execPath, [PROOF, '--out', out], { cwd: ROOT, timeout: 480_000, encoding: 'utf8' });
  } catch (cause) {
    const printed = cause instanceof Error ? cause.message : String(cause);
    throw new Error(`the proof of the shown document failed: ${printed}`);
  }
}

describe('the proof of the shown document', () => {
  it('writes the document as it is shown into every file, and brings the view to where it is sent', { timeout: 600_000 }, () => {
    const out = mkdtempSync(join(tmpdir(), 'openpdf-shown-proof-'));
    try {
      const printed = runProof(out);

      // Every check of the walk is green: the walk says so itself, and a check
      // that failed leaves a line of its own above this one.
      expect(printed).toMatch(/^\s*9 of 9 checks are green\.$/m);
      expect(printed).not.toMatch(/^\s*FAILED\s/m);

      // What was read back: the pages that are shown, in the file, in the merge
      // and in what the OCR read — and neither the covered word nor the deleted
      // page; the merge carries the header and the bookmark.
      expect(printed).toContain(
        'at the desk: the file, the merge and the searchable file carry the 2 pages that are shown, ' +
          'and neither the covered word nor the deleted page; the merge carries the header and the bookmark',
      );

      // The jump to the first page arrives at the canvas from a page above the
      // top, at the desk and on the phone, and takes the workbench along nowhere.
      expect(printed.match(/the jump to page 1 brought the canvas from [1-9]\d* px to 0 px/g)).toHaveLength(2);
      expect(printed).toMatch(/on the phone: .*the workbench stands at \d+ px, and the bar reads "Page 1 \/ 6"/);

      // The version of the build is read and reached on the start screen at
      // every width, and with a document wherever the zones lie beside each other.
      expect(printed).toContain(
        'the version of the build is read and hit at 852x393, 393x852, 820x1180, 1180x820, 1920x1080, 2560x1440, ' +
          '800x600 with a document, 1024x768 with a document, 1180x820 with a document',
      );

      // The lines of the help that open a narration and an answer are as tall
      // as a finger at the desk, on the phone and on a phone lying on its side:
      // six lines are measured, and the wrapper judges the numbers it reads
      // itself rather than trusting the walk to have judged them.
      const lines = printed.match(/the lines of the help are as tall as a finger: (.*)/)?.[1] ?? '';
      const measured = [...lines.matchAll(/(\d+)\/(\d+) px/g)].flatMap((px) => px.slice(1).map(Number));
      expect(measured).toHaveLength(6);
      expect(measured.filter((px) => px < FINGER)).toEqual([]);

      // The build takes no command lock of Vite: the suite runs the proof of the
      // tree beside this one, and a second build for a tree is refused.
      expect(readFileSync(PROOF, 'utf8')).toMatch(/'build',[^\]]*'--bypass-lock'/);

      // Every picture is taken, at the size of the window it is taken in.
      expect([...readdirSync(out)].sort()).toEqual(Object.keys(PICTURES_TAKEN).sort());
      for (const [name, [width, height]] of Object.entries(PICTURES_TAKEN)) {
        const picture = readPicture(readFileSync(join(out, name)));
        expect([picture.width, picture.height], name).toEqual([width, height]);
      }
    } finally {
      rmSync(out, { recursive: true, force: true });
    }
  });
});
