/**
 * What the publisher refuses before it touches anything.
 *
 * The manifest names the repository of the wiki, and the line of the command
 * names what the run is to do. Both are read before git is asked and before a
 * browser opens: an address with a password in it would be printed by every
 * refusal, a flag nobody reads would be a run that waits past what was meant,
 * and a `--wait` without an end is a run that never comes back.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { desktopRoom, emptyWikiRepository, HOME, run, stubTool, pathWithStubs, tree } from './wikiRepository';

describe('the address the manifest names', () => {
  it.each([
    ['git --upload-pack option injection', '--upload-pack=touch /tmp/should-not-exist'],
    ['file scheme', 'file:///etc/passwd'],
    ['javascript scheme', 'javascript:alert(1)'],
    ['local path', '/tmp/local-repo'],
    ['control character newline', 'https://github.com/o/r\n--upload-pack=id'],
    ['a password in the address', 'https://user:hunter2@example.com/o/r'],
    ['plain http', 'http://github.com/o/r'],
  ])('refuses manifest repoUrl with %s before touching git or browser', (_label, badRepoUrl) => {
    const base = tree(badRepoUrl, { 'Home.md': HOME });
    const dir = desktopRoom();
    stubTool(dir, 'xdg-open', [`touch "${dir}/ran"`]);

    const verdict = run(base, ['--open', '--wait=0'], { PATH: pathWithStubs(dir) });

    expect(verdict.status).toBe(1);
    expect(verdict.output).toContain('FAILED —');
    expect(existsSync(join(dir, 'ran'))).toBe(false);
  });

  it('names the form of the first page without the query and the fragment of the address', () => {
    const { url } = emptyWikiRepository();
    const base = tree(url, { 'Home.md': HOME });
    writeFileSync(join(base, 'docs', 'help-manifest.json'), JSON.stringify({ repoUrl: `${url}?next=1#top` }));

    const verdict = run(base, ['--check']);

    expect(verdict.status).toBe(2);
    expect(verdict.output).toContain(`Write the first page in the web interface: ${url}/wiki/_new`);
    expect(verdict.output).not.toContain('?next=1');
    expect(verdict.output).not.toContain('#top');
  });
});

describe('the flags of the run', () => {
  it('refuses a flag the run does not know, instead of looking or waiting past it', () => {
    const { url } = emptyWikiRepository();

    const verdict = run(tree(url, { 'Home.md': HOME }), ['--wiat=300']);

    expect(verdict.status).toBe(1);
    expect(verdict.output).toContain('FAILED — the run knows --check, --open and --wait=<seconds>, and not --wiat=300.');
    expect(verdict.output).not.toContain('wiki/_new');
  });

  it.each([['an hour and a second', '--wait=3601'], ['more seconds than a machine counts', '--wait=9007199254740991']])(
    'refuses --wait that names %s',
    (_label, flag) => {
      const { url } = emptyWikiRepository();

      const verdict = run(tree(url, { 'Home.md': HOME }), [flag]);

      expect(verdict.status).toBe(1);
      expect(verdict.output).toContain('FAILED — --wait names a number of seconds up to 3600');
    },
  );
});

describe.skipIf(process.platform !== 'linux')('the line git is asked with', () => {
  it('ends every option before the repository, so a target is never read as an option', () => {
    const { url } = emptyWikiRepository();
    const dir = desktopRoom();
    stubTool(dir, 'git', [`printf '%s\\n' "$@" > "${dir}/git.args"`, 'exit 1']);

    const verdict = run(tree(url, { 'Home.md': HOME }), ['--check'], { PATH: pathWithStubs(dir) });

    expect(verdict.status).toBe(1);
    const asked = readFileSync(join(dir, 'git.args'), 'utf8').split('\n').filter((arg) => arg !== '');
    const endOfOptions = asked.indexOf('--');
    expect(endOfOptions).toBeGreaterThan(0);
    expect(asked.slice(endOfOptions + 1)).toEqual([`${url}.wiki.git`, 'HEAD']);
  });
});
