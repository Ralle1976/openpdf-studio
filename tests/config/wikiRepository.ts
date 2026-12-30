/**
 * A wiki repository of a test, the way GitHub holds one.
 *
 * GitHub stores the wiki of a repository in a bare repository beside it —
 * `<repository>.wiki.git` — and makes it with the first page. The tests build
 * the same shape in a folder of their own, so a run of the publisher meets a
 * wiki that waits for its first page, one that carries pages, or one a file
 * was put into by hand, without asking GitHub for any of it.
 */
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { afterEach, expect } from 'vitest';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
export const PUBLISHER = join(ROOT, 'scripts', 'wiki-publish.mjs');

/** Who commits in a clone of a test: a machine may carry no identity of its own. */
const IDENTITY = {
  GIT_AUTHOR_NAME: 'Wiki Test',
  GIT_AUTHOR_EMAIL: 'wiki@example.com',
  GIT_COMMITTER_NAME: 'Wiki Test',
  GIT_COMMITTER_EMAIL: 'wiki@example.com',
};

const rooms: string[] = [];

export function git(cwd: string, args: string[]): { status: number | null; stdout: string; stderr: string } {
  const run = spawnSync('git', args, { cwd, encoding: 'utf8', env: { ...process.env, ...IDENTITY } });
  return { status: run.status, stdout: run.stdout, stderr: run.stderr };
}

/** A folder no test shares; it goes when the test is over. */
export function room(prefix: string): string {
  const made = mkdtempSync(join(tmpdir(), prefix));
  rooms.push(made);
  return made;
}

interface Place {
  /** The folder that holds the repository and its wiki. */
  base: string;
  /** The repository the wiki belongs to — a path, where the manifest names an address. */
  repository: string;
  /** The bare repository of the wiki. */
  bare: string;
}

/** The place of a wiki that does not exist yet: what a push refuses on GitHub. */
export function emptyWikiRepository(): Place {
  const base = room('openpdf-wiki-test-');
  return { base, repository: join(base, 'project'), bare: join(base, 'project.wiki.git') };
}

/** A wiki repository that exists and carries no page yet. */
export function wikiRepository(): Place {
  const place = emptyWikiRepository();
  expect(git(place.base, ['init', '--quiet', '--bare', place.bare]).status).toBe(0);
  return place;
}

/** A tree of the project as the publisher reads it: a manifest and the pages. */
export function tree(repository: string, pages: Record<string, string>): string {
  const base = room('openpdf-wiki-tree-');
  mkdirSync(join(base, 'docs', 'wiki'), { recursive: true });
  writeFileSync(join(base, 'docs', 'help-manifest.json'), JSON.stringify({ repoUrl: repository }));
  for (const [name, text] of Object.entries(pages)) writeFileSync(join(base, 'docs', 'wiki', name), text);
  return base;
}

/** Runs the publisher over a tree. */
export function run(treeDir: string, args: string[] = []): { status: number | null; output: string } {
  const spawned = spawnSync(process.execPath, [PUBLISHER, ...args], {
    cwd: treeDir,
    encoding: 'utf8',
    env: { ...process.env, ...IDENTITY },
    timeout: 60_000,
  });
  return { status: spawned.status, output: `${spawned.stdout}${spawned.stderr}` };
}

/** Puts a file into the wiki repository the way the web interface does: a commit on top. */
export function storeByHand(bare: string, name: string, text: string): void {
  const clone = join(room('openpdf-wiki-hand-'), 'clone');
  expect(git(join(clone, '..'), ['clone', '--quiet', bare, clone]).status).toBe(0);
  writeFileSync(join(clone, name), text);
  expect(git(clone, ['add', name]).status).toBe(0);
  expect(git(clone, ['commit', '--quiet', '-m', `a file by hand: ${name}`]).status).toBe(0);
  expect(git(clone, ['push', '--quiet', 'origin', 'HEAD']).status).toBe(0);
}

/** The folders a run of the publisher left in the temporary folder. */
export function publisherRooms(): string[] {
  return readdirSync(tmpdir()).filter((name) => name.startsWith('openpdf-wiki-'));
}

export const HOME = '# Home\n\nThe first page.\n';
export const SIDEBAR = '### Pages\n\n- [Home](Home)\n';

afterEach(() => {
  for (const made of rooms.splice(0)) rmSync(made, { recursive: true, force: true });
});
