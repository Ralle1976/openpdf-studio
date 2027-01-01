/**
 * The publisher against what a repository, an environment or a line of the
 * command can bring.
 *
 * The pages of the wiki are written by git into a clone, and git reads what it
 * is given: a target that starts with a dash is an option, an address with a
 * password is printed by every refusal, a link in the wiki is a door out of
 * the clone, and the `GIT_DIR` of a hook names a repository the run never
 * meant to touch. Every test here hands the publisher one of these and reads
 * what the wiki and the other folders hold afterwards.
 */
import { existsSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

import { describe, expect, it } from 'vitest';

import { publishWiki, readWikiPages } from '../../scripts/wiki-publish.mjs';
import { git, HOME, room, wikiRepository } from './wikiRepository';

describe('CWE-88 git option injection defense', () => {
  it('rejects --upload-pack=... in publishWiki before git runs', () => {
    const marker = join(room('openpdf-suite-cwe88-'), 'pwned');
    const result = publishWiki({
      repository: `--upload-pack=touch ${marker}`,
      pages: new Map([['Home.md', HOME]]),
    });
    expect(result).toMatchObject({ status: 'failed' });
    expect(existsSync(marker)).toBe(false);
  });

  it.each([
    ['leading dash with spaces', ' --upload-pack=id'],
    ['newline control char', 'https://github.com/o/r\n--upload-pack=id'],
    ['nul byte', 'https://github.com/o/r\0'],
    ['git ext remote helper', 'ext::sh -c touch /tmp/should-not-exist'],
    ['git fd remote helper', 'fd::17/repo'],
    ['ssh URL with option injection', 'ssh://-oProxyCommand=id/repo'],
    ['SCP-style ssh target', 'git@example.com:o/r'],
    ['javascript scheme', 'javascript:alert(1)'],
    ['data scheme', 'data:text/plain,hello'],
    ['remote file host', 'file://evil.example/share/repo'],
    ['a file on a named host, which git reads as a network path', 'file://localhost/tmp/repo'],
    ['a password in the address', 'https://user:hunter2@example.com/o/r'],
  ])('rejects repository target with %s', (_label, badRepo) => {
    expect(publishWiki({ repository: badRepo, pages: new Map([['Home.md', HOME]]) })).toMatchObject({
      status: 'failed',
    });
  });

  it('AT-H24: a password in the address is refused by the publisher itself, before git can print it', () => {
    const dir = room('openpdf-suite-password-');
    const trace = join(dir, 'git.trace');
    // Git writes this file as soon as it runs, and inherits the variable from the publisher.
    process.env.GIT_TRACE2_EVENT = trace;
    let result: unknown;
    try {
      result = publishWiki({ repository: 'https://user:hunter2@example.com/o/r', pages: new Map([['Home.md', HOME]]) });
    } finally {
      delete process.env.GIT_TRACE2_EVENT;
    }

    expect(result).toEqual({ status: 'failed', message: 'repository address must not carry a password' });
    expect(JSON.stringify(result)).not.toContain('hunter2');
    expect(existsSync(trace)).toBe(false);
  });

  it('publishes to a local bare repository referenced via file:// URL', () => {
    const { repository, bare } = wikiRepository();
    const fileUrl = pathToFileURL(repository).href;
    expect(publishWiki({ repository: fileUrl, pages: new Map([['Home.md', HOME]]) })).toMatchObject({
      status: 'pushed',
      added: ['Home.md'],
    });
    expect(git(bare, ['show', 'HEAD:Home.md']).stdout).toBe(HOME);
  });
});

describe('a run that starts inside another repository', () => {
  it('asks the clone as it stands, and not the repository a hook named in the environment', () => {
    const { repository, bare } = wikiRepository();
    const other = room('openpdf-suite-other-');
    expect(git(other, ['init', '--quiet']).status).toBe(0);
    writeFileSync(join(other, 'README.md'), 'another repository\n');
    expect(git(other, ['add', '.']).status).toBe(0);
    expect(git(other, ['commit', '--quiet', '-m', 'another repository']).status).toBe(0);
    const before = git(other, ['rev-parse', 'HEAD']).stdout;

    // A hook exports the repository it runs in; with it standing, git would stage the clone into that repository.
    process.env.GIT_DIR = join(other, '.git');
    process.env.GIT_WORK_TREE = other;
    try {
      expect(publishWiki({ repository, pages: new Map([['Home.md', HOME]]) })).toMatchObject({ status: 'pushed' });
    } finally {
      delete process.env.GIT_DIR;
      delete process.env.GIT_WORK_TREE;
    }

    expect(git(bare, ['show', 'HEAD:Home.md']).stdout).toBe(HOME);
    expect(git(other, ['rev-parse', 'HEAD']).stdout).toBe(before);
    expect(git(other, ['status', '--porcelain']).stdout).toBe('');
  });
});

describe.skipIf(process.platform !== 'linux')('a link in the wiki', () => {
  it('is written over as a page, and nothing is written through it', () => {
    const { repository, bare } = wikiRepository();
    publishWiki({ repository, pages: new Map([['Home.md', HOME]]) });
    // A person with push access stores a link where a page goes, and one where the ledger goes.
    const outside = join(room('openpdf-suite-outside-'), 'precious.txt');
    writeFileSync(outside, 'a file of another folder\n');
    const clone = join(room('openpdf-suite-link-'), 'clone');
    expect(git(join(clone, '..'), ['clone', '--quiet', bare, clone]).status).toBe(0);
    rmSync(join(clone, 'Home.md'));
    symlinkSync(outside, join(clone, 'Home.md'));
    rmSync(join(clone, '.openpdf-pages.json'), { force: true });
    symlinkSync(join(clone, '..', 'made-by-a-link.txt'), join(clone, '.openpdf-pages.json'));
    expect(git(clone, ['add', '--all']).status).toBe(0);
    expect(git(clone, ['commit', '--quiet', '-m', 'a link by hand']).status).toBe(0);
    expect(git(clone, ['push', '--quiet', 'origin', 'HEAD']).status).toBe(0);
    const next = '# Home\n\nMoved on.\n';

    expect(publishWiki({ repository, pages: new Map([['Home.md', next]]) })).toMatchObject({
      status: 'pushed',
      changed: ['Home.md'],
    });
    expect(readFileSync(outside, 'utf8')).toBe('a file of another folder\n');
    expect(existsSync(join(clone, '..', 'made-by-a-link.txt'))).toBe(false);
    // The page and the ledger stand as files of their own in the wiki, and no longer as links.
    expect(git(bare, ['show', 'HEAD:Home.md']).stdout).toBe(next);
    expect(git(bare, ['ls-tree', 'HEAD', 'Home.md']).stdout).toMatch(/^100644 blob /);
    expect(git(bare, ['ls-tree', 'HEAD', '.openpdf-pages.json']).stdout).toMatch(/^100644 blob /);
  });

  it('is not a page of the tree: a link under docs/wiki publishes nothing from outside', () => {
    const base = room('openpdf-suite-tree-link-');
    mkdirSync(join(base, 'docs', 'wiki'), { recursive: true });
    const outside = join(room('openpdf-suite-secret-'), 'secret.txt');
    writeFileSync(outside, 'a file nobody publishes\n');
    symlinkSync(outside, join(base, 'docs', 'wiki', 'Home.md'));
    writeFileSync(join(base, 'docs', 'wiki', 'Imprint.md'), '# Imprint\n');

    expect([...readWikiPages(join(base, 'docs', 'wiki')).keys()]).toEqual(['Imprint.md']);
  });
});
