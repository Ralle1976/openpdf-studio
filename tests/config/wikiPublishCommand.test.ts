/**
 * The command of the publisher and what it says.
 *
 * The command carries three flags: `--check` looks at the wiki and writes
 * nothing, `--open` leads a person to the first page in one run — the page on
 * the clipboard, the form in the browser, and a wait until the page stands —
 * and `--wait=<seconds>` says how long that run may wait. The exit code of the
 * command is what a gate reads, so every state of a run has its own.
 *
 * The desktop the one run asks is a room of stubs: the tools are scripts the
 * test writes, and the machine of a test carries none of them.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { browserCommand, publishWiki } from '../../scripts/wiki-publish.mjs';
import {
  desktopRoom,
  emptyWikiRepository,
  firstPageStands,
  git,
  HOME,
  room,
  run,
  SIDEBAR,
  start,
  storeByHand,
  stubTool,
  pathWithStubs,
  tree,
  wikiRepository,
} from './wikiRepository';

describe('AT-H20 a run that only looks', () => {
  it('names the pages of the wiki that differ and writes nothing', () => {
    const { repository, url, bare } = wikiRepository();
    expect(publishWiki({ repository, pages: new Map([['Home.md', HOME]]) })).toMatchObject({ status: 'pushed' });
    const before = git(bare, ['rev-parse', 'HEAD']).stdout;

    const verdict = run(tree(url, { 'Home.md': '# Home\n\nMoved on.\n' }), ['--check']);
    expect(verdict.status).toBe(1);
    expect(verdict.output).toContain('OUT OF SYNC');
    expect(verdict.output).toContain('changed: Home.md');
    expect(git(bare, ['rev-parse', 'HEAD']).stdout).toBe(before);
  });

  it('is quiet when the wiki carries every page as the tree does', () => {
    const { repository, url } = wikiRepository();
    expect(publishWiki({ repository, pages: new Map([['Home.md', HOME]]) })).toMatchObject({ status: 'pushed' });

    const verdict = run(tree(url, { 'Home.md': HOME }), ['--check']);
    expect(verdict.status).toBe(0);
    expect(verdict.output).toContain('CURRENT');
  });

  it('waits for the first page like a run that publishes does', () => {
    const { url } = emptyWikiRepository();

    const verdict = run(tree(url, { 'Home.md': HOME }), ['--check']);
    expect(verdict.status).toBe(2);
    expect(verdict.output).toContain(`${url}/wiki/_new`);
  });
});

describe('AT-H20 a wiki without a first page', () => {
  it('names the run in one go to a person who meets it without --open', () => {
    const { url } = emptyWikiRepository();

    const verdict = run(tree(url, { 'Home.md': HOME }));
    expect(verdict.status).toBe(2);
    expect(verdict.output).toContain(`${url}/wiki/_new`);
    expect(verdict.output).toContain('paste docs/wiki/Home.md');
    expect(verdict.output).toContain('npm run wiki:publish -- --open');
  });
});

describe('the command outside the tree of the project', () => {
  it('says where it belongs instead of failing with a stack of errors', () => {
    const empty = room('openpdf-suite-nowhere-');

    const verdict = run(empty);
    expect(verdict.status).toBe(1);
    expect(verdict.output).toContain('Run this in the tree of the project');
    expect(verdict.output).not.toContain('at Object.');
  });

  it('says what is wrong with a manifest it cannot read, names the file, and prints no stack', () => {
    const { url } = emptyWikiRepository();
    const base = tree(url, { 'Home.md': HOME });
    writeFileSync(join(base, 'docs', 'help-manifest.json'), '{ not json');

    const verdict = run(base);
    expect(verdict.status).toBe(1);
    expect(verdict.output).toContain('FAILED — docs/help-manifest.json is not valid JSON:');
    expect(verdict.output).not.toContain('    at ');
  });

  it.each([
    ['--dry-run', ['--dry-run']],
    ['--chek typo', ['--chek']],
    ['--force', ['--force']],
    ['positional argument', ['Home.md']],
  ])('Issue #113: refuses unknown option %s before touching the wiki', (_label, badArgs) => {
    const { url, bare } = wikiRepository();
    storeByHand(bare, 'Home.md', HOME);
    const before = git(bare, ['rev-parse', 'HEAD']).stdout;

    const verdict = run(tree(url, { 'Home.md': HOME, '_Sidebar.md': SIDEBAR }), badArgs);
    expect(verdict.status).toBe(1);
    expect(verdict.output).toContain('FAILED — unknown option');
    expect(verdict.output).toContain(badArgs[0]!);
    expect(git(bare, ['rev-parse', 'HEAD']).stdout).toBe(before);
  });

  it('Issue #114: names .openpdf-pages.json explicitly when only the managed-pages ledger differs', () => {
    const { url, bare } = wikiRepository();
    storeByHand(bare, 'Home.md', HOME);

    const checkVerdict = run(tree(url, { 'Home.md': HOME }), ['--check']);
    expect(checkVerdict.status).toBe(1);
    expect(checkVerdict.output).toContain('OUT OF SYNC — managed-pages ledger (.openpdf-pages.json)');
    expect(checkVerdict.output).not.toContain('added: none; changed: none; removed: none');

    const pushVerdict = run(tree(url, { 'Home.md': HOME }));
    expect(pushVerdict.status).toBe(0);
    expect(pushVerdict.output).toContain('PUSHED — updated managed-pages ledger (.openpdf-pages.json)');
    expect(pushVerdict.output).not.toContain('added: none; changed: none; removed: none');
  });

  it('refuses a manifest that names no repository, before it opens a browser anywhere', () => {
    const { url } = emptyWikiRepository();
    const base = tree(url, { 'Home.md': HOME });
    writeFileSync(join(base, 'docs', 'help-manifest.json'), '{}');
    const dir = desktopRoom();
    stubTool(dir, 'xdg-open', [`printf '%s\\n' "$@" > "${dir}/xdg-open.args"`]);

    const verdict = run(base, ['--open', '--wait=0'], { PATH: pathWithStubs(dir) });

    expect(verdict.status).toBe(1);
    expect(verdict.output).toContain('FAILED — docs/help-manifest.json names no repoUrl.');
    expect(readdirSync(dir)).toEqual(['xdg-open']);
  });

  it.each([
    ['git --upload-pack option injection', '--upload-pack=touch /tmp/should-not-exist'],
    ['file scheme', 'file:///etc/passwd'],
    ['javascript scheme', 'javascript:alert(1)'],
    ['local path', '/tmp/local-repo'],
    ['control character newline', 'https://github.com/o/r\n--upload-pack=id'],
  ])('refuses manifest repoUrl with %s before touching git or browser', (_label, badRepoUrl) => {
    const base = tree(badRepoUrl, { 'Home.md': HOME });
    const dir = desktopRoom();
    stubTool(dir, 'xdg-open', [`touch "${dir}/ran"`]);

    const verdict = run(base, ['--open', '--wait=0'], { PATH: pathWithStubs(dir) });

    expect(verdict.status).toBe(1);
    expect(verdict.output).toContain('FAILED —');
    expect(existsSync(join(dir, 'ran'))).toBe(false);
  });
});

describe('the browser of the machine', () => {
  it('uses powershell.exe with OPENPDF_OPEN_URL on Windows instead of cmd /c start', () => {
    const url = 'https://github.com/o/r/wiki/_new';
    expect(browserCommand(url, 'win32')).toEqual({
      command: 'powershell.exe',
      args: ['-NoProfile', '-NonInteractive', '-Command', 'Start-Process -FilePath $env:OPENPDF_OPEN_URL'],
      env: { OPENPDF_OPEN_URL: url },
    });
  });

  it.each([
    ['darwin', 'open', ['https://github.com/o/r/wiki/_new']],
    ['linux', 'xdg-open', ['https://github.com/o/r/wiki/_new']],
  ])('opens an address on %s', (platform, command, args) => {
    expect(browserCommand('https://github.com/o/r/wiki/_new', platform)).toEqual({ command, args });
  });

  it.each(['file:///etc/passwd', 'javascript:alert(1)', '-flag', 'https://github.com/o/r\ncalc'])(
    'rejects invalid URL %s in browserCommand',
    (badUrl) => {
      expect(() => browserCommand(badUrl, 'win32')).toThrow();
      expect(() => browserCommand(badUrl, 'linux')).toThrow();
    },
  );
});

describe.skipIf(process.platform !== 'linux')('AT-H20 the first page in one run', () => {
  /** A desktop under X11 whose tools write down what they were given. */
  function desktop(): string {
    const dir = desktopRoom();
    stubTool(dir, 'wl-copy', ['exit 1']);
    stubTool(dir, 'xclip', [`cat > "${dir}/xclip.stdin"`]);
    stubTool(dir, 'xdg-open', [`printf '%s\\n' "$@" > "${dir}/xdg-open.args"`]);
    return dir;
  }

  it('hands the page to the clipboard and the form to the browser, waits for the page and goes on by itself', async () => {
    const { url, bare } = emptyWikiRepository();
    const dir = desktop();
    const started = start(tree(url, { 'Home.md': HOME, '_Sidebar.md': SIDEBAR }), ['--open'], {
      PATH: pathWithStubs(dir),
    });

    const said = await started.until('This run waits');
    expect(said).toContain(`Write the first page in the web interface: ${url}/wiki/_new`);
    expect(readFileSync(join(dir, 'xclip.stdin'), 'utf8')).toBe(HOME);
    expect(readFileSync(join(dir, 'xdg-open.args'), 'utf8')).toBe(`${url}/wiki/_new\n`);

    // The person saves the first page in the form, and GitHub makes the wiki repository with it.
    firstPageStands(bare, 'Home.md', HOME);

    const verdict = await started.end();
    expect(verdict.status).toBe(0);
    expect(verdict.output).toContain('The first page stands.');
    expect(verdict.output).toContain('PUSHED — added: _Sidebar.md; changed: none; removed: none');
    expect(git(bare, ['show', 'HEAD:_Sidebar.md']).stdout).toBe(SIDEBAR);
  }, 30_000);

  it('ends with 2 when the page does not stand within the time given', () => {
    const { url } = emptyWikiRepository();
    const dir = desktop();

    const verdict = run(tree(url, { 'Home.md': HOME }), ['--open', '--wait=0'], { PATH: pathWithStubs(dir) });

    expect(verdict.status).toBe(2);
    expect(verdict.output).toContain('The wiki still has no page after 0:00');
    expect(verdict.output).toContain('Title it Home, paste the page into it and save it.');
    // The page stood on the clipboard before the run gave up.
    expect(readFileSync(join(dir, 'xclip.stdin'), 'utf8')).toBe(HOME);
  });

  it('opens no form and touches no clipboard when it only looks, though --open stands beside --check', () => {
    const { url } = emptyWikiRepository();
    const dir = desktop();

    const verdict = run(tree(url, { 'Home.md': HOME }), ['--check', '--open'], { PATH: pathWithStubs(dir) });

    expect(verdict.status).toBe(2);
    expect(verdict.output).not.toContain('This run waits');
    // Only the stubs stand in the room: neither was asked.
    expect(readdirSync(dir).sort()).toEqual(['wl-copy', 'xclip', 'xdg-open']);
  });

  it('refuses a --wait that names no number of seconds, before it asks the wiki or the desktop', () => {
    const { url } = emptyWikiRepository();
    const dir = desktop();

    const verdict = run(tree(url, { 'Home.md': HOME }), ['--open', '--wait=soon'], { PATH: pathWithStubs(dir) });

    expect(verdict.status).toBe(1);
    expect(verdict.output).toContain('FAILED — --wait names a number of seconds');
    expect(readdirSync(dir).sort()).toEqual(['wl-copy', 'xclip', 'xdg-open']);
  });

  it('hands over nothing when the tree carries no page: no form, no clipboard, no wait', () => {
    const { url } = emptyWikiRepository();
    const dir = desktop();

    const verdict = run(tree(url, {}), ['--open'], { PATH: pathWithStubs(dir) });

    expect(verdict.status).toBe(2);
    expect(verdict.output).toContain('docs/wiki carries no page: `npm run wiki:sync` writes them.');
    expect(verdict.output).not.toContain('This run waits');
    expect(readdirSync(dir).sort()).toEqual(['wl-copy', 'xclip', 'xdg-open']);
  });

  it('Issue #116: reports AUTH REQUIRED with sign-in guidance when git receives a credential prompt failure', () => {
    const dir = desktopRoom();
    stubTool(dir, 'git', [
      "printf \"fatal: could not read Username for 'https://github.com': terminal prompts disabled\\n\" >&2",
      'exit 128',
    ]);
    const base = tree('https://github.com/o/r', { 'Home.md': HOME });

    const verdict = run(base, ['--check'], { PATH: pathWithStubs(dir) });

    expect(verdict.status).toBe(1);
    expect(verdict.output).toContain('AUTH REQUIRED —');
    expect(verdict.output).toContain('Sign in to GitHub on this machine');
    expect(verdict.output).toContain('https://github.com/o/r/wiki/_new');
  });

  it('Issue #116: classifies a git push credential prompt failure as AUTH REQUIRED instead of a race hint', () => {
    const { url } = wikiRepository();
    const realGit = execFileSync('which', ['git'], { encoding: 'utf8' }).trim();
    const dir = desktopRoom();
    stubTool(dir, 'git', [
      'for arg in "$@"; do',
      '  if [ "$arg" = "push" ]; then',
      "    printf \"fatal: could not read Username for 'https://github.com': terminal prompts disabled\\n\" >&2",
      '    exit 128',
      '  fi',
      'done',
      `exec "${realGit}" "$@"`,
    ]);
    const base = tree(url, { 'Home.md': HOME });

    const verdict = run(base, [], { PATH: pathWithStubs(dir) });

    expect(verdict.status).toBe(1);
    expect(verdict.output).toContain('AUTH REQUIRED —');
    expect(verdict.output).not.toContain('the wiki moved since it was cloned');
  });
});
