/**
 * The pages of the wiki reach the wiki repository of the project.
 *
 * Nothing carried the second layer of the handbook to GitHub: the script named
 * `wiki:sync` wrote the files of the tree and stopped, and a wiki that has no
 * page yet refused a push with words nobody could act on. Every test here runs
 * the publisher against a wiki repository of its own on the disk — one that
 * waits for its first page, one that carries pages, one a file was put into by
 * hand — and reads what the repository holds afterwards.
 */
import { existsSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

import { describe, expect, it } from 'vitest';

import { mirrorWikiPages, publishWiki, readWikiPages } from '../../scripts/wiki-publish.mjs';
import {
  emptyWikiRepository,
  git,
  HOME,
  ownTempFolder,
  publisherRooms,
  room,
  run,
  SIDEBAR,
  storeByHand,
  tree,
  wikiRepository,
} from './wikiRepository';

describe('AT-H20 a wiki without a first page', () => {
  it('is not written, and the run names the form of the first page', () => {
    const { repository } = emptyWikiRepository();
    expect(publishWiki({ repository, pages: new Map([['Home.md', HOME]]) })).toMatchObject({
      status: 'bootstrap',
      bootstrap: `${repository}/wiki/_new`,
      firstPage: 'Home.md',
    });
    expect(readdirSync(join(repository, '..'))).toEqual([]);
  });

  it('ends the command with 2 and says where the first page is written', () => {
    const { url } = emptyWikiRepository();
    const verdict = run(tree(url, { 'Home.md': HOME }));
    expect(verdict.status).toBe(2);
    expect(verdict.output).toContain(`${url}/wiki/_new`);
    expect(verdict.output).toContain('paste docs/wiki/Home.md');
  });
});

describe('AT-H20 the wiki repository of a project', () => {
  it('takes every page of the tree at the first run, and the command says so', () => {
    const { url, bare } = wikiRepository();
    const verdict = run(tree(url, { 'Home.md': HOME, '_Sidebar.md': SIDEBAR }));
    expect(verdict.status).toBe(0);
    expect(verdict.output).toContain('PUSHED — added: Home.md, _Sidebar.md; changed: none; removed: none');
    expect(git(bare, ['show', 'HEAD:Home.md']).stdout).toBe(HOME);
    expect(git(bare, ['show', 'HEAD:_Sidebar.md']).stdout).toBe(SIDEBAR);
  });

  it('is current when the wiki carries every page as the tree does', () => {
    const { repository } = wikiRepository();
    const pages = new Map([
      ['Home.md', HOME],
      ['_Sidebar.md', SIDEBAR],
    ]);
    expect(publishWiki({ repository, pages })).toMatchObject({ status: 'pushed', added: ['Home.md', '_Sidebar.md'] });
    expect(publishWiki({ repository, pages })).toMatchObject({ status: 'current', added: [], changed: [], removed: [] });
  });

  it('reads a checkout that ends its lines with a carriage return as the same page', () => {
    const { repository } = wikiRepository();
    const carriage = room('openpdf-suite-crlf-');
    writeFileSync(join(carriage, 'Home.md'), HOME.replace(/\n/g, '\r\n'));
    const pages = readWikiPages(carriage);

    expect(publishWiki({ repository, pages })).toMatchObject({ status: 'pushed', added: ['Home.md'] });
    expect(publishWiki({ repository, pages })).toMatchObject({ status: 'current' });
  });

  it('changes a page that moved on and removes one the tree no longer generates', () => {
    const { repository, bare } = wikiRepository();
    publishWiki({
      repository,
      pages: new Map([
        ['Home.md', HOME],
        ['_Sidebar.md', SIDEBAR],
      ]),
    });
    const next = '# Home\n\nThe second page.\n';

    expect(publishWiki({ repository, pages: new Map([['Home.md', next]]) })).toMatchObject({
      status: 'pushed',
      added: [],
      changed: ['Home.md'],
      removed: ['_Sidebar.md'],
    });
    expect(git(bare, ['show', 'HEAD:Home.md']).stdout).toBe(next);
    expect(git(bare, ['cat-file', '-e', 'HEAD:_Sidebar.md']).status).not.toBe(0);
    // The page that went stays in the history of the wiki.
    expect(git(bare, ['show', 'HEAD~1:_Sidebar.md']).stdout).toBe(SIDEBAR);
  });

  it('leaves a file the web interface stored alone', () => {
    const { repository, bare } = wikiRepository();
    publishWiki({ repository, pages: new Map([['Home.md', HOME]]) });
    storeByHand(bare, 'picture.png', 'the bytes of a picture');

    expect(publishWiki({ repository, pages: new Map([['Home.md', '# Home\n\nMoved on.\n']]) })).toMatchObject({
      status: 'pushed',
      changed: ['Home.md'],
      removed: [],
    });
    expect(git(bare, ['show', 'HEAD:picture.png']).stdout).toBe('the bytes of a picture');
  });

  it('leaves a page a person wrote alone', () => {
    const { repository, bare } = wikiRepository();
    publishWiki({ repository, pages: new Map([['Home.md', HOME]]) });
    storeByHand(bare, 'Notizen.md', 'a page by hand');

    // The tree no longer generates a page of its own name; the page of the person stands.
    expect(publishWiki({ repository, pages: new Map([['Home.md', '# Home\n\nMoved on.\n']]) })).toMatchObject({
      status: 'pushed',
      changed: ['Home.md'],
      removed: [],
    });
    expect(git(bare, ['show', 'HEAD:Notizen.md']).stdout).toBe('a page by hand');
  });

  it('takes a page away that the tree no longer generates', () => {
    const { repository, bare } = wikiRepository();
    publishWiki({
      repository,
      pages: new Map([
        ['Home.md', HOME],
        ['_Sidebar.md', SIDEBAR],
      ]),
    });

    expect(publishWiki({ repository, pages: new Map([['Home.md', HOME]]) })).toMatchObject({
      status: 'pushed',
      removed: ['_Sidebar.md'],
    });
    expect(git(bare, ['cat-file', '-e', 'HEAD:_Sidebar.md']).status).not.toBe(0);
  });

  it('refuses a page that breaks the rule before it touches the wiki', () => {
    const { repository, bare } = wikiRepository();
    const result = publishWiki({
      repository,
      pages: new Map([
        ['Home.md', HOME],
        ['Datenschutz.md', 'see [the policy](https://github.com/o/r/blob/main/SECURITY.md)'],
      ]),
    });
    expect(result).toMatchObject({
      status: 'failed',
      findings: [{ page: 'Datenschutz.md', line: 1, target: 'https://github.com/o/r/blob/main/SECURITY.md' }],
    });
    expect(git(bare, ['ls-remote', 'HEAD']).stdout).toBe('');
  });

  it('ends the command with 1 for such a page and names it', () => {
    const { url } = wikiRepository();
    const verdict = run(tree(url, { 'Home.md': 'see [x](../SECURITY.md)' }));
    expect(verdict.status).toBe(1);
    expect(verdict.output).toContain('REFUSED');
    expect(verdict.output).toContain('docs/wiki/Home.md:1 — ../SECURITY.md');
  });
});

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
  ])('rejects repository target with %s', (_label, badRepo) => {
    expect(publishWiki({ repository: badRepo, pages: new Map([['Home.md', HOME]]) })).toMatchObject({
      status: 'failed',
    });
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

describe('the mirror of the pages in a clone', () => {
  it('commits what it wrote and leaves nothing to stage', () => {
    const { repository } = wikiRepository();
    const clone = join(room('openpdf-suite-clone-'), 'clone');
    expect(git(join(clone, '..'), ['clone', '--quiet', `${repository}.wiki.git`, clone]).status).toBe(0);

    expect(mirrorWikiPages(clone, new Map([['Home.md', HOME]]))).toMatchObject({
      status: 'pushed',
      added: ['Home.md'],
    });
    expect(git(clone, ['status', '--porcelain']).stdout).toBe('');
    expect(git(clone, ['log', '-1', '--format=%s']).stdout.trim()).toBe('docs(wiki): mirror the pages of docs/wiki');
    expect(git(clone, ['show', 'HEAD:Home.md']).stdout).toBe(HOME);
  });

  it('writes nothing when it only looks', () => {
    const { repository } = wikiRepository();
    const clone = join(room('openpdf-suite-clone-'), 'clone');
    expect(git(join(clone, '..'), ['clone', '--quiet', `${repository}.wiki.git`, clone]).status).toBe(0);

    expect(mirrorWikiPages(clone, new Map([['Home.md', HOME]]), { dryRun: true })).toMatchObject({
      status: 'outdated',
      added: ['Home.md'],
    });
    expect(git(clone, ['status', '--porcelain']).stdout).toBe('');
    expect(git(clone, ['log', '--format=%s']).stdout.trim()).toBe('');
  });
});

describe('a run of the publisher', () => {
  it('leaves no room behind', async () => {
    const { repository } = wikiRepository();

    const rooms = await ownTempFolder(() => {
      expect(publishWiki({ repository, pages: new Map([['Home.md', HOME]]) })).toMatchObject({ status: 'pushed' });
      return publisherRooms();
    });

    expect(rooms).toEqual([]);
  });
});
