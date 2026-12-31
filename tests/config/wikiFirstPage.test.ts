/**
 * `AT-H20`: the first page of the wiki in one run.
 *
 * GitHub makes the wiki repository with the first page, and that page is
 * written in the web interface by a person who is signed in. No command of the
 * tree can stand in for that, and until the page stands every push answers
 * "Repository not found". The run does everything beside it: the page goes
 * onto the clipboard, the form opens, and the run looks until GitHub has made
 * the repository and then goes on by itself.
 *
 * The tools of the desktop are stubs the test writes, asked through a PATH of
 * their own: a Linux desktop differs from one machine to the next, and the
 * machine of a test carries none of them.
 */
import { existsSync, mkdirSync, readFileSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { clipboardCommands, copyToClipboard, openInBrowser, waitForWiki, wikiState } from '../../scripts/wiki-publish.mjs';
import type { WikiState } from '../../scripts/wiki-publish.mjs';
import {
  desktopRoom,
  emptyWikiRepository,
  firstPageStands,
  HOME,
  ownTempFolder,
  pathWithStubs,
  stubTool,
  wikiRepository,
} from './wikiRepository';

/** The stubs are scripts of the shell: only a Linux machine runs them. */
const linux = process.platform === 'linux';

/** A page with a sign of every kind the handbook carries: an umlaut, a dash, an arrow, a sign beyond the basic plane. */
const PAGE = '# Home\n\nÄÖÜ ß — → · 🌐\n';

/** The rooms the clipboard left in the temporary folder. */
function clipboardRooms(): string[] {
  return readdirSync(tmpdir()).filter((name) => name.startsWith('openpdf-clipboard-'));
}

/** Waits until a file stands: a stub writes in its own time. */
async function untilExists(file: string): Promise<void> {
  for (let looked = 0; looked < 250 && !existsSync(file); looked++) {
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  expect(existsSync(file)).toBe(true);
}

describe('AT-H20 the wait for the first page', () => {
  it('looks again until the wiki repository stands, and hears of every look', async () => {
    const answers: WikiState[] = [{ state: 'absent' }, { state: 'absent' }, { state: 'stands' }];
    const looksHeard: number[] = [];

    const result = await waitForWiki('https://github.com/o/r.wiki.git', {
      seconds: 5,
      interval: 0.01,
      probe: () => answers.shift() ?? { state: 'stands' },
      onWait: ({ looks }) => looksHeard.push(looks),
    });

    expect(result).toEqual({ status: 'ready', looks: 3 });
    expect(looksHeard).toEqual([1, 2]);
  });

  it('ends with the time it was given and says how often it looked', async () => {
    let looks = 0;

    const result = await waitForWiki('https://github.com/o/r.wiki.git', {
      seconds: 0.2,
      interval: 0.02,
      probe: () => {
        looks++;
        return { state: 'absent' };
      },
    });

    expect(result).toMatchObject({ status: 'timeout', looks });
    expect(looks).toBeGreaterThanOrEqual(2);
  });

  it('looks once, and not again, when no time was given', async () => {
    const result = await waitForWiki('x', { seconds: 0, interval: 0.01, probe: () => ({ state: 'absent' }) });
    expect(result).toEqual({ status: 'timeout', looks: 1 });
  });

  it('stops at once when a look fails for a reason other than a repository that is not there', async () => {
    let looks = 0;

    const result = await waitForWiki('x', {
      seconds: 5,
      interval: 0.01,
      probe: () => {
        looks++;
        return { state: 'failed', message: 'Could not resolve host: github.com' };
      },
    });

    expect(result).toEqual({ status: 'failed', message: 'Could not resolve host: github.com' });
    expect(looks).toBe(1);
  });

  it('Issue #116: stops at once when a look receives an authentication challenge', async () => {
    let looks = 0;

    const result = await waitForWiki('x', {
      seconds: 5,
      interval: 0.01,
      probe: () => {
        looks++;
        return {
          state: 'auth',
          message: "fatal: could not read Username for 'https://github.com': terminal prompts disabled",
        };
      },
    });

    expect(result).toEqual({
      status: 'auth',
      message: "fatal: could not read Username for 'https://github.com': terminal prompts disabled",
    });
    expect(looks).toBe(1);
  });

  it('reads a repository that is not there as absent, as git says of it', () => {
    const { repository } = emptyWikiRepository();
    expect(wikiState(`${repository}.wiki.git`)).toEqual({ state: 'absent' });
  });

  it.skipIf(!linux)('Issue #116: reads a git credential prompt failure as auth state', () => {
    const dir = desktopRoom();
    stubTool(dir, 'git', [
      "printf \"fatal: could not read Username for 'https://github.com': terminal prompts disabled\\n\" >&2",
      'exit 128',
    ]);
    const beforePath = process.env.PATH;
    process.env.PATH = pathWithStubs(dir);
    try {
      expect(wikiState('https://github.com/o/r.wiki.git')).toEqual({
        state: 'auth',
        message: "fatal: could not read Username for 'https://github.com': terminal prompts disabled",
      });
    } finally {
      process.env.PATH = beforePath;
    }
  });

  it('reads a repository that stands as standing, with a page and without one', () => {
    expect(wikiState(wikiRepository().bare)).toEqual({ state: 'stands' });

    const { bare } = emptyWikiRepository();
    firstPageStands(bare, 'Home.md', HOME);
    expect(wikiState(bare)).toEqual({ state: 'stands' });
  });

  it('rejects --upload-pack=..., dangerous protocols, and control characters in wikiState before git runs', () => {
    const dir = desktopRoom();
    const marker = join(dir, 'pwned');
    expect(wikiState(`--upload-pack=touch ${marker}`)).toMatchObject({ state: 'failed' });
    expect(wikiState(`ext::sh -c touch ${marker}`)).toMatchObject({ state: 'failed' });
    expect(existsSync(marker)).toBe(false);
    expect(wikiState(' -o')).toMatchObject({ state: 'failed' });
    expect(wikiState('fd::17/repo.wiki.git')).toMatchObject({ state: 'failed' });
    expect(wikiState('ssh://-oProxyCommand=id/repo.wiki.git')).toMatchObject({ state: 'failed' });
    expect(wikiState('https://github.com/o/r\nfoo.wiki.git')).toMatchObject({ state: 'failed' });
  });
});

describe('the clipboard of the machine', () => {
  it('passes the file path to PowerShell via OPENPDF_CLIPBOARD_FILE without interpolating quotes or smart quotes', () => {
    const trickyPath = "Temp\\O\u2019Brien's; calc.exe\\page.md";
    const commands = clipboardCommands('win32', trickyPath);
    expect(commands).toEqual([
      {
        command: 'powershell.exe',
        args: [
          '-NoProfile',
          '-NonInteractive',
          '-Command',
          'Set-Clipboard -Value (Get-Content -Raw -LiteralPath $env:OPENPDF_CLIPBOARD_FILE -Encoding UTF8)',
        ],
        env: { OPENPDF_CLIPBOARD_FILE: trickyPath },
        serves: false,
      },
    ]);
    expect(commands[0]?.args.join(' ')).not.toContain('Brien');
    expect(commands[0]?.args.join(' ')).not.toContain('calc.exe');
  });

  it('asks pbcopy on macOS', () => {
    expect(clipboardCommands('darwin', 'page.md')).toEqual([{ command: 'pbcopy', args: [], serves: false }]);
  });

  it('asks the tools of a Linux desktop in turn, each of which stays alive to serve what it took', () => {
    expect(clipboardCommands('linux', 'page.md')).toEqual([
      { command: 'wl-copy', args: [], serves: true },
      { command: 'xclip', args: ['-selection', 'clipboard'], serves: true },
      { command: 'xsel', args: ['--clipboard', '--input'], serves: true },
    ]);
  });

  describe.skipIf(!linux)('a Linux desktop', () => {
    it('gives the page to the first tool that takes it, with every sign of it', async () => {
      const dir = desktopRoom();
      // A desktop under X11: wl-copy goes, and xclip stands for it.
      stubTool(dir, 'wl-copy', ['exit 1']);
      stubTool(dir, 'xclip', [`cat > "${dir}/xclip.stdin"`]);

      expect(await copyToClipboard(PAGE, { env: { PATH: pathWithStubs(dir) } })).toBe('copied');
      expect(readFileSync(join(dir, 'xclip.stdin'), 'utf8')).toBe(PAGE);
    });

    it('leaves a tool alone that stays to serve the clipboard, and the page is on it', async () => {
      const dir = desktopRoom();
      stubTool(dir, 'wl-copy', [`cat > "${dir}/wl-copy.stdin"`, `touch "${dir}/served"`, 'sleep 5']);

      const copied = copyToClipboard(PAGE, { env: { PATH: pathWithStubs(dir) }, patience: 300 });
      await untilExists(join(dir, 'served'));

      expect(await copied).toBe('copied');
      expect(readFileSync(join(dir, 'wl-copy.stdin'), 'utf8')).toBe(PAGE);
    });

    it.each([
      ['a machine that names no locale', {}, '|C.UTF-8'],
      ['a machine whose LC_ALL is UTF-8', { LC_ALL: 'de_DE.UTF-8' }, 'de_DE.UTF-8|'],
      ['a machine whose LC_ALL bends a sign', { LC_ALL: 'C' }, 'C.UTF-8|'],
      ['a machine whose LC_CTYPE bends one', { LC_CTYPE: 'C' }, '|C.UTF-8'],
    ])('asks in UTF-8 on %s, so a sign outside ASCII stands', async (_machine, locale, asked) => {
      const dir = desktopRoom();
      stubTool(dir, 'wl-copy', ['exit 1']);
      stubTool(dir, 'xclip', [
        `printf '%s|%s' "$LC_ALL" "$LC_CTYPE" > "${dir}/locale"`,
        `cat > "${dir}/xclip.stdin"`,
      ]);

      expect(await copyToClipboard(PAGE, { env: { PATH: pathWithStubs(dir), ...locale } })).toBe('copied');
      expect(readFileSync(join(dir, 'locale'), 'utf8')).toBe(asked);
      expect(readFileSync(join(dir, 'xclip.stdin'), 'utf8')).toBe(PAGE);
    });

    it('says that no tool took it when the desktop carries none', async () => {
      expect(await copyToClipboard(PAGE, { env: { PATH: desktopRoom() } })).toBe('none');
    });

    it('ends a tool that should step aside and does not, so the run is not hung up', async () => {
      const dir = desktopRoom();
      // pbcopy takes the page and goes; one that stays is out of place.
      stubTool(dir, 'pbcopy', ['sleep 5']);

      const copied = await copyToClipboard(PAGE, { platform: 'darwin', env: { PATH: pathWithStubs(dir) }, patience: 300 });

      expect(copied).toBe('none');
    });

    it('writes no file with the page on a desktop whose tools take it from their input', async () => {
      const dir = desktopRoom();
      stubTool(dir, 'xclip', [`cat > "${dir}/xclip.stdin"`]);

      const [copied, rooms] = await ownTempFolder(async () => {
        const copied = await copyToClipboard(PAGE, { env: { PATH: pathWithStubs(dir) } });
        return [copied, clipboardRooms()] as const;
      });

      expect(copied).toBe('copied');
      expect(rooms).toEqual([]);
    });
  });

  describe.skipIf(!linux)('the browser of a Linux desktop', () => {
    it('opens the form with the tool the desktop names', () => {
      const dir = desktopRoom();
      stubTool(dir, 'xdg-open', [`printf '%s\\n' "$@" > "${dir}/opened"`]);

      expect(openInBrowser('https://github.com/o/r/wiki/_new', { env: { PATH: pathWithStubs(dir) } })).toBe(true);
      expect(readFileSync(join(dir, 'opened'), 'utf8')).toBe('https://github.com/o/r/wiki/_new\n');
    });

    it('says when no browser opened', () => {
      expect(openInBrowser('https://github.com/o/r/wiki/_new', { env: { PATH: desktopRoom() } })).toBe(false);
    });

    it('passes the validated URL via OPENPDF_OPEN_URL on Windows without shell interpolation', () => {
      const dir = desktopRoom();
      stubTool(dir, 'powershell.exe', [
        `printf '%s\\n' "$@" > "${dir}/ps.args"`,
        `printf '%s' "$OPENPDF_OPEN_URL" > "${dir}/ps.url"`,
      ]);
      const url = 'https://github.com/o/r/wiki/_new?a=1&b=2';
      expect(openInBrowser(url, { platform: 'win32', env: { PATH: pathWithStubs(dir) } })).toBe(true);
      expect(readFileSync(join(dir, 'ps.url'), 'utf8')).toBe(url);
      const passedArgs = readFileSync(join(dir, 'ps.args'), 'utf8');
      expect(passedArgs).toContain('Start-Process -FilePath $env:OPENPDF_OPEN_URL');
      expect(passedArgs).not.toContain('github.com');
    });

    it.each([
      ['file URI', 'file:///etc/passwd'],
      ['javascript URI', 'javascript:alert(1)'],
      ['ms-msdt URI', 'ms-msdt:/id%20PCWDiagnostic'],
      ['leading dash', '-https://github.com/o/r'],
      ['control char newline', 'https://github.com/o/r\ncalc.exe'],
      ['control char tab', 'https://github.com/o/r\t/wiki'],
      ['local path', '/tmp/project/wiki/_new'],
    ])('refuses %s in openInBrowser without spawning a process', (_label, badUrl) => {
      const dir = desktopRoom();
      stubTool(dir, 'xdg-open', [`touch "${dir}/ran"`]);
      stubTool(dir, 'powershell.exe', [`touch "${dir}/ran"`]);

      expect(openInBrowser(badUrl, { platform: 'linux', env: { PATH: pathWithStubs(dir) } })).toBe(false);
      expect(openInBrowser(badUrl, { platform: 'win32', env: { PATH: pathWithStubs(dir) } })).toBe(false);
      expect(existsSync(join(dir, 'ran'))).toBe(false);
    });

    it('passes OPENPDF_CLIPBOARD_FILE to powershell.exe on Windows even with Unicode smart quotes in TMPDIR', async () => {
      const dir = desktopRoom();
      stubTool(dir, 'powershell.exe', [
        `printf '%s\\n' "$@" > "${dir}/ps.args"`,
        `cat "$OPENPDF_CLIPBOARD_FILE" > "${dir}/ps.page"`,
      ]);
      const copied = await ownTempFolder(async () => {
        const smartDir = join(tmpdir(), "O\u2019Brien's-tmp");
        mkdirSync(smartDir, { recursive: true });
        process.env.TMPDIR = smartDir;
        return copyToClipboard(PAGE, { platform: 'win32', env: { PATH: pathWithStubs(dir) } });
      });

      expect(copied).toBe('copied');
      expect(readFileSync(join(dir, 'ps.page'), 'utf8')).toBe(PAGE);
      const passedArgs = readFileSync(join(dir, 'ps.args'), 'utf8');
      expect(passedArgs).toContain('$env:OPENPDF_CLIPBOARD_FILE');
      expect(passedArgs).not.toContain('Brien');
    });
  });
});
