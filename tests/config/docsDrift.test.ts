/**
 * `AT-H17`: the drift guard digests a watched file over its text.
 * `AT-H21`: its JSON report names the digests it took.
 *
 * The videos of the academy were stamped on a desk that ends the lines of a
 * text file with a carriage return, and the same tree reads as six stale
 * videos on a desk that does not. The guard ran the way it was written against
 * nothing, so a digest that followed the checkout and not the content stood
 * green where it was made. Every test here makes a small tree, stamps it, and
 * reads what the guard says after the endings changed and after a word did.
 *
 * A video that is to be made again for a changed source keeps its spoken track
 * when the narration is the same. The producer tells the two apart by the
 * digest of the narration, and it takes that digest from the report of the
 * guard and not from a reckoning of its own — so the report has to name it.
 */
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { afterEach, describe, expect, it } from 'vitest';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const GUARD = join(ROOT, 'scripts', 'docs-video-drift.mjs');

const rooms: string[] = [];

/** What the guard said: how it ended and what it wrote. */
interface Verdict {
  status: null | number;
  output: string;
}

interface Tree {
  /** Writes a file into the tree, with the folders it needs, exactly as given. */
  write(path: string, text: string): void;
  /** Reads a file of the tree as the guard left it. */
  read(path: string): string;
  /** Runs the guard over this tree, with the flags named. */
  drift(...flags: string[]): Verdict;
}

/** A tree with one video that watches one file, in a folder that no test shares. */
function tree(): Tree {
  const room = mkdtempSync(join(tmpdir(), 'openpdf-drift-'));
  rooms.push(room);
  return {
    write(path, text) {
      const file = join(room, path);
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(file, text);
    },
    read: (path) => readFileSync(join(room, path), 'utf8'),
    drift: (...flags) => {
      const run = spawnSync(process.execPath, [GUARD, ...flags], {
        cwd: room,
        encoding: 'utf8',
        timeout: 60_000,
      });
      return { status: run.status, output: `${run.stdout}${run.stderr}` };
    },
  };
}

afterEach(() => {
  for (const room of rooms.splice(0)) {
    try {
      rmSync(room, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    } catch {
      // nothing to save: the folder is not part of the tree
    }
  }
});

const MANIFEST = JSON.stringify({
  appName: 'The suite',
  videos: [
    {
      id: '01',
      slug: 'one-step',
      titleDe: 'Ein Schritt',
      summaryDe: 'Ein Schritt im Werkbank.',
      narrationDe: 'Ein Schritt.',
      watchedSourcePaths: ['src/step.ts'],
    },
  ],
});

const STEP = (ending: string, word = 'first') => [`// The ${word} step.`, 'export const step = 1;', ''].join(ending);

describe('the drift guard of the help', () => {
  it('AT-H17 reads a file as the same over the endings of its lines, and as changed over a word', () => {
    const suite = tree();
    suite.write('docs/help-manifest.json', MANIFEST);
    suite.write('docs/wiki/Home.md', '# Home\n');
    suite.write('src/step.ts', STEP('\n'));

    expect(suite.drift('--stamp-docs').status, 'the docs were not stamped').toBe(0);
    expect(suite.drift('--stamp-video', '01').status, 'the video was not stamped').toBe(0);
    expect(suite.drift().status, 'a stamped tree reads as stale').toBe(0);

    // The same file, checked out with a carriage return at the end of a line.
    suite.write('src/step.ts', STEP('\r\n'));
    suite.write('docs/wiki/Home.md', '# Home\r\n');
    const endings = suite.drift();
    expect(endings.status, endings.output).toBe(0);
    expect(endings.output).toContain('Docs=OK');
    expect(endings.output).toContain('Video 01 (one-step): OK');

    // Another word in the file the video was made from.
    suite.write('src/step.ts', STEP('\r\n', 'last'));
    const changed = suite.drift();
    expect(changed.status).toBe(1);
    expect(changed.output).toContain('Video 01 (one-step): STALE [watched_source_changed]');
  });

  it('AT-H21 names the digests it took in its JSON report, and stamps the same ones', () => {
    const suite = tree();
    suite.write('docs/help-manifest.json', MANIFEST);
    suite.write('src/step.ts', STEP('\n'));
    const said = (output: string) => JSON.parse(output).videos[0];

    const row = said(suite.drift('--json', '--warn-only').output);
    expect(row).toMatchObject({ id: '01', slug: 'one-step', status: 'STALE', reasons: ['not_recorded'] });

    // The digest of a narration is taken over what the voice says and what names the video.
    const video = JSON.parse(MANIFEST).videos[0];
    const spoken = JSON.stringify({
      id: video.id,
      slug: video.slug,
      titleDe: video.titleDe,
      summaryDe: video.summaryDe,
      narrationDe: video.narrationDe,
      targetAction: '',
    });
    expect(row.narrationHash).toBe(createHash('sha256').update(spoken, 'utf8').digest('hex'));
    expect(row.sourceHash).toMatch(/^[0-9a-f]{64}$/);
    expect(row.sourceHash).not.toBe(row.narrationHash);

    // The stamp keeps both, so the report of a tree can be read against the stamp of a release.
    expect(suite.drift('--stamp-video', '01').status).toBe(0);
    const stamped = JSON.parse(suite.read('docs/help-sync-state.json')).videos['01'];
    expect(stamped.narrationHash).toBe(row.narrationHash);
    expect(stamped.sourceHash).toBe(row.sourceHash);

    // Another word in the narration moves its digest and leaves the digest of the source.
    suite.write('docs/help-manifest.json', MANIFEST.replace('"Ein Schritt."', '"Noch ein Schritt."'));
    const retold = said(suite.drift('--json', '--warn-only').output);
    expect(retold.narrationHash).not.toBe(row.narrationHash);
    expect(retold.sourceHash).toBe(row.sourceHash);
    expect(retold.reasons).toEqual(['narration_or_title_changed']);
  });
});
