/**
 * A wiki repository of a test, the way GitHub holds one.
 *
 * GitHub stores the wiki of a repository in a bare repository beside it —
 * `<repository>.wiki.git` — and makes it with the first page. The tests build
 * the same shape in a folder of their own, so a run of the publisher meets a
 * wiki that waits for its first page, one that carries pages, or one a file
 * was put into by hand, without asking GitHub for any of it.
 *
 * The rooms of the suite carry the prefix `openpdf-suite-`; only the publisher
 * makes rooms under `openpdf-wiki-`. A test that counts the rooms of the
 * publisher is not moved by a test in another worker.
 */
import { spawn, spawnSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, delimiter, dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import type { ChildProcess } from 'node:child_process';

import { afterEach, beforeEach, expect } from 'vitest';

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
const children: ChildProcess[] = [];
const urlToGitEnv = new Map<string, Record<string, string>>();
const treeToGitEnv = new Map<string, Record<string, string>>();
const savedIdentity = new Map<string, string | undefined>();

// In-process publishWiki/mirrorWikiPages calls inherit process.env; CI runners carry no global git identity.
beforeEach(() => {
  savedIdentity.clear();
  for (const [key, value] of Object.entries(IDENTITY)) {
    savedIdentity.set(key, process.env[key]);
    process.env[key] = value;
  }
});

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

/**
 * Lets `work` run with a temporary folder of its own. A test that counts the
 * rooms a run made then sees only its own, and not the rooms of a run in
 * another worker.
 */
export async function ownTempFolder<T>(work: () => T | Promise<T>): Promise<T> {
  const before = process.env.TMPDIR;
  process.env.TMPDIR = room('openpdf-suite-tmp-');
  try {
    return await work();
  } finally {
    if (before === undefined) delete process.env.TMPDIR;
    else process.env.TMPDIR = before;
  }
}

interface Place {
  /** The folder that holds the repository and its wiki. */
  base: string;
  /** The repository the wiki belongs to — a local path for direct unit calls. */
  repository: string;
  /** The https address of the repository, mapped to `base` via git insteadOf in CLI runs. */
  url: string;
  /** The bare repository of the wiki. */
  bare: string;
}

/** The place of a wiki that does not exist yet: what a push refuses on GitHub. */
export function emptyWikiRepository(): Place {
  const base = room('openpdf-suite-place-');
  const urlPrefix = `https://github.com/openpdf-test/${basename(base)}/`;
  const url = `${urlPrefix}project`;
  const fileBase = pathToFileURL(base).href.replace(/\/?$/, '/');
  urlToGitEnv.set(url, {
    GIT_CONFIG_COUNT: '1',
    GIT_CONFIG_KEY_0: `url.${fileBase}.insteadOf`,
    GIT_CONFIG_VALUE_0: urlPrefix,
  });
  return { base, repository: join(base, 'project'), url, bare: join(base, 'project.wiki.git') };
}

/** A wiki repository that exists and carries no page yet. */
export function wikiRepository(): Place {
  const place = emptyWikiRepository();
  expect(git(place.base, ['init', '--quiet', '--bare', place.bare]).status).toBe(0);
  return place;
}

/** A tree of the project as the publisher reads it: a manifest and the pages. */
export function tree(repository: string, pages: Record<string, string>): string {
  const base = room('openpdf-suite-tree-');
  mkdirSync(join(base, 'docs', 'wiki'), { recursive: true });
  writeFileSync(join(base, 'docs', 'help-manifest.json'), JSON.stringify({ repoUrl: repository }));
  for (const [name, text] of Object.entries(pages)) writeFileSync(join(base, 'docs', 'wiki', name), text);
  const gitEnv = urlToGitEnv.get(repository);
  if (gitEnv) treeToGitEnv.set(base, gitEnv);
  return base;
}

interface Verdict {
  status: number | null;
  output: string;
}

/** The environment of a run the publisher starts: the environment of the test, and what the test adds. */
function environment(treeDir: string, env: Record<string, string>): NodeJS.ProcessEnv {
  return { ...process.env, ...IDENTITY, ...(treeToGitEnv.get(treeDir) ?? {}), ...env };
}

/** Runs the publisher over a tree; `env` stands beside the environment of the test, a PATH with stubs for instance. */
export function run(treeDir: string, args: string[] = [], env: Record<string, string> = {}): Verdict {
  const spawned = spawnSync(process.execPath, [PUBLISHER, ...args], {
    cwd: treeDir,
    encoding: 'utf8',
    env: environment(treeDir, env),
    timeout: 60_000,
  });
  return { status: spawned.status, output: `${spawned.stdout}${spawned.stderr}` };
}

export interface Started {
  /** What the run said once a line carries the words given; the run goes on. */
  until(words: string): Promise<string>;
  /** The verdict of the run, once it ended. */
  end(): Promise<Verdict>;
}

/** Starts the publisher and lets the test act while the run goes on. */
export function start(treeDir: string, args: string[], env: Record<string, string> = {}): Started {
  const child = spawn(process.execPath, [PUBLISHER, ...args], { cwd: treeDir, env: environment(treeDir, env) });
  children.push(child);
  let output = '';
  const hear = (text: string) => {
    output += text;
  };
  child.stdout?.setEncoding('utf8');
  child.stderr?.setEncoding('utf8');
  child.stdout?.on('data', hear);
  child.stderr?.on('data', hear);

  const end = () =>
    new Promise<Verdict>((resolve) => {
      child.once('close', (status) => resolve({ status, output }));
    });
  const until = (words: string) =>
    new Promise<string>((resolve, reject) => {
      const listen = () => {
        if (output.includes(words)) {
          child.stdout?.off('data', listen);
          resolve(output);
        }
      };
      child.stdout?.on('data', listen);
      // A run that ends without the words names what it said.
      end().then((verdict) => reject(new Error(`the run ended with ${verdict.status} before it said "${words}":\n${verdict.output}`)));
    });
  return { until, end };
}

/** A room of stubs: tools of the desktop, written by the test, asked before the tools of the machine. */
export function desktopRoom(): string {
  return room('openpdf-suite-desktop-');
}

/** Writes a tool into a room of stubs: a script of the shell that runs the lines given. */
export function stubTool(dir: string, name: string, lines: string[]): void {
  const file = join(dir, name);
  writeFileSync(file, `#!/bin/sh\n${lines.join('\n')}\n`);
  chmodSync(file, 0o755);
}

/** The PATH that asks the stubs of a room before the tools of the machine. */
export function pathWithStubs(dir: string): string {
  return `${dir}${delimiter}${process.env.PATH ?? ''}`;
}

/** Puts a file into the wiki repository the way the web interface does: a commit on top. */
export function storeByHand(bare: string, name: string, text: string): void {
  const clone = join(room('openpdf-suite-hand-'), 'clone');
  expect(git(join(clone, '..'), ['clone', '--quiet', bare, clone]).status).toBe(0);
  writeFileSync(join(clone, name), text);
  expect(git(clone, ['add', name]).status).toBe(0);
  expect(git(clone, ['commit', '--quiet', '-m', `a file by hand: ${name}`]).status).toBe(0);
  expect(git(clone, ['push', '--quiet', 'origin', 'HEAD']).status).toBe(0);
}

/**
 * Makes a wiki repository that does not exist stand with a first page in it,
 * the way GitHub does when a person saves one.
 *
 * The repository is made beside its place and moves there in one step: a run
 * that waits for the page would otherwise meet a repository before it carries
 * the page.
 */
export function firstPageStands(bare: string, name: string, text: string): void {
  const arriving = `${bare}-arriving`;
  expect(git(dirname(arriving), ['init', '--quiet', '--bare', arriving]).status).toBe(0);
  storeByHand(arriving, name, text);
  renameSync(arriving, bare);
}

/** The folders a run of the publisher left in the temporary folder. */
export function publisherRooms(): string[] {
  return readdirSync(tmpdir()).filter((name) => name.startsWith('openpdf-wiki-'));
}

export const HOME = '# Home\n\nThe first page.\n';
export const SIDEBAR = '### Pages\n\n- [Home](Home)\n';

afterEach(() => {
  for (const child of children.splice(0)) child.kill();
  for (const made of rooms.splice(0)) rmSync(made, { recursive: true, force: true });
  urlToGitEnv.clear();
  treeToGitEnv.clear();
  for (const [key, previous] of savedIdentity) {
    if (previous === undefined) delete process.env[key];
    else process.env[key] = previous;
  }
  savedIdentity.clear();
});
