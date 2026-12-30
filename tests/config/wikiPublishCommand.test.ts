/**
 * The command of the publisher and what it says.
 *
 * The command carries two flags: `--check` looks at the wiki and writes
 * nothing, `--open` opens the form of the first page in the browser of the
 * machine. The exit code of the command is what a gate reads, so every state
 * of a run has its own.
 */
import { describe, expect, it } from 'vitest';

import {
  browserCommand,
  isSafeGitAddress,
  linkTarget,
  publishWiki,
  validHttpsUrl,
} from '../../scripts/wiki-publish.mjs';
import {
  emptyWikiRepository,
  git,
  HOME,
  room,
  run,
  tree,
  wikiRepository,
} from './wikiRepository';

describe('AT-H20 a run that only looks', () => {
  it('names the pages of the wiki that differ and writes nothing', () => {
    const { repository, bare } = wikiRepository();
    publishWiki({ repository, pages: new Map([['Home.md', HOME]]) });
    const before = git(bare, ['rev-parse', 'HEAD']).stdout;

    const verdict = run(tree(repository, { 'Home.md': '# Home\n\nMoved on.\n' }), ['--check']);
    expect(verdict.status).toBe(1);
    expect(verdict.output).toContain('OUT OF SYNC');
    expect(verdict.output).toContain('changed: Home.md');
    expect(git(bare, ['rev-parse', 'HEAD']).stdout).toBe(before);
  });

  it('is quiet when the wiki carries every page as the tree does', () => {
    const { repository } = wikiRepository();
    publishWiki({ repository, pages: new Map([['Home.md', HOME]]) });

    const verdict = run(tree(repository, { 'Home.md': HOME }), ['--check']);
    expect(verdict.status).toBe(0);
    expect(verdict.output).toContain('CURRENT');
  });

  it('waits for the first page like a run that publishes does', () => {
    const { repository } = emptyWikiRepository();

    const verdict = run(tree(repository, { 'Home.md': HOME }), ['--check']);
    expect(verdict.status).toBe(2);
    expect(verdict.output).toContain(`${repository}/wiki/_new`);
  });
});

describe('the command outside the tree of the project', () => {
  it('says where it belongs instead of failing with a stack of errors', () => {
    const empty = room('openpdf-wiki-nowhere-');

    const verdict = run(empty);
    expect(verdict.status).toBe(1);
    expect(verdict.output).toContain('Run this in the tree of the project');
    expect(verdict.output).not.toContain('at Object.');
  });
});

describe('the browser of the machine', () => {
  it.each([
    ['win32', 'rundll32.exe', ['url.dll,FileProtocolHandler', 'https://github.com/o/r/wiki/_new']],
    ['darwin', 'open', ['https://github.com/o/r/wiki/_new']],
    ['linux', 'xdg-open', ['https://github.com/o/r/wiki/_new']],
  ])('opens an address on %s', (platform, command, args) => {
    expect(browserCommand('https://github.com/o/r/wiki/_new', platform)).toEqual({ command, args });
  });

  it('refuses an address that is not a clean https URL on win32', () => {
    expect(() => browserCommand('https://example.com/&calc', 'win32')).toThrow(TypeError);
    expect(() => browserCommand('file:///C:/x', 'win32')).toThrow(TypeError);
    expect(() => browserCommand('https://example.com/ ', 'win32')).toThrow(TypeError);
    expect(() => browserCommand('', 'win32')).toThrow(TypeError);
  });
});

describe('a URL a browser may open', () => {
  it.each([
    ['https://github.com/o/r/wiki/_new', 'https://github.com/o/r/wiki/_new'],
    ['https://example.com/path?q=1', 'https://example.com/path?q=1'],
  ])('accepts %s', (url, expected) => {
    expect(validHttpsUrl(url)).toBe(expected);
  });

  it.each([
    ['http://example.com/x'],
    ['ftp://example.com/x'],
    ['https://example.com/&calc'],
    ['https://example.com/ ;calc'],
    ['https://example.com/ |calc'],
    ['https://example.com/`calc`'],
    ['https://example.com/$(calc)'],
    ['https://example.com/ ${calc}'],
    ['https://example.com/\ncalc'],
    [''],
    [null as unknown as string],
  ])('rejects %s', (url) => {
    expect(validHttpsUrl(url)).toBeNull();
  });
});

describe('a git address the publisher may talk to', () => {
  it.each([
    ['https://github.com/Ralle1976/openpdf-studio.wiki.git', true],
    ['git@git.example.org:o/r.wiki.git', true],
    ['ssh://git@git.example.org/o/r.wiki.git', true],
    ['/abs/path/to/repo.wiki.git', true],
    ['../relative/repo.wiki.git', true],
    ['./relative/repo.wiki.git', true],
    ['-oProxyCommand=evil', false],
    ['--help', false],
    ['', false],
    [null as unknown as string, false],
  ])('treats %s as %s', (address, expected) => {
    expect(isSafeGitAddress(address)).toBe(expected);
  });
});

describe('the real address of a link', () => {
  it.each([
    ['<a href="SECURITY.md">the policy</a>', 'SECURITY.md'],
    ['<a href=\'https://github.com/o/r/blob/main/SECURITY.md\'>the policy</a>', 'https://github.com/o/r/blob/main/SECURITY.md'],
    ['<https://github.com/o/r/blob/main/SECURITY.md>', 'https://github.com/o/r/blob/main/SECURITY.md'],
    ['a plain URL', 'a plain URL'],
  ])('unwraps %s to %s', (text, expected) => {
    expect(linkTarget(text)).toBe(expected);
  });
});
