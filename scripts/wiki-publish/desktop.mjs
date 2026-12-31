/**
 * What the machine of a person offers for the first page of the wiki: a
 * clipboard that holds the page and a browser that opens the form GitHub
 * writes it in.
 *
 * The tools of the desktop are asked by name, because a Linux desktop carries
 * them from one machine to the next differently, and the first tool that takes
 * the page ends the search. A tool that stays alive serves the clipboard — the
 * X11 and Wayland clipboards hold what a living process answers with — and is
 * left alone to do so.
 */
import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/** Control characters (ASCII C0, DEL, C1) are stripped by WHATWG URL parsing unless rejected first. */
const CONTROL_CHARS = /[\u0000-\u001f\u007f-\u009f]/;

/**
 * Validates an https address strictly: no control characters, no leading `-`
 * and no password in it. The address is given back as the URL parser reads it,
 * a query and a fragment included: the browser is handed what was validated.
 */
export function validateHttpUrl(raw) {
  if (typeof raw !== 'string' || CONTROL_CHARS.test(raw)) return null;
  const trimmed = raw.trim();
  if (trimmed === '' || raw.startsWith('-') || trimmed.startsWith('-')) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return null;
    if (parsed.username !== '' || parsed.password !== '') return null;
    return parsed.href;
  } catch {
    return null;
  }
}

/**
 * The root of an address of a repository: the address without its query and
 * its fragment. The wiki is reached from the root, and a query or a fragment
 * would else stand in the middle of the address of the form of the first page.
 */
export function repositoryRoot(address) {
  const parsed = new URL(address);
  return `${parsed.origin}${parsed.pathname}`;
}

/**
 * The command that opens an address in the browser of the machine.
 *
 * The form of the first page is written in the web interface of GitHub, and a
 * person who does not know its address cannot get there; the command opens it
 * on the machine that asks. On Windows the URL travels exclusively through
 * `OPENPDF_OPEN_URL` so neither cmd.exe nor PowerShell parses URL metacharacters.
 */
export function browserCommand(url, platform) {
  const validUrl = validateHttpUrl(url);
  if (validUrl === null) {
    throw new Error('browser URL must be a valid http(s) URL without control characters');
  }
  if (platform === 'win32') {
    return {
      command: 'powershell.exe',
      args: ['-NoProfile', '-NonInteractive', '-Command', 'Start-Process -FilePath $env:OPENPDF_OPEN_URL'],
      env: { OPENPDF_OPEN_URL: validUrl },
    };
  }
  if (platform === 'darwin') return { command: 'open', args: [validUrl] };
  return { command: 'xdg-open', args: [validUrl] };
}

/** Opens an address in the browser; a browser that does not open is not a failure. */
export function openInBrowser(url, { platform = process.platform, env = process.env } = {}) {
  const validUrl = validateHttpUrl(url);
  if (validUrl === null) return false;
  const { command, args, env: extraEnv } = browserCommand(validUrl, platform);
  const run = spawnSync(command, args, {
    stdio: 'ignore',
    env: extraEnv ? { ...env, ...extraEnv } : env,
    windowsHide: true,
  });
  return run.status === 0;
}

/**
 * The commands that put the page on a clipboard, in the order they are asked;
 * `serves` says whether the tool stays alive to answer the clipboard. Only the
 * tool of Windows reads the page from `file`; the others take it from their
 * input.
 *
 * Windows reads the page as UTF-8 in PowerShell: `clip` reads the bytes in the
 * code page of the console and bends a sign outside it. The file path travels
 * exclusively through `OPENPDF_CLIPBOARD_FILE` so Unicode smart quotes or
 * PowerShell metacharacters in the temp path cannot break out of `-Command`.
 */
export function clipboardCommands(platform, file) {
  if (platform === 'win32') {
    if (typeof file !== 'string' || file === '' || CONTROL_CHARS.test(file)) {
      throw new Error('clipboard file path must be a non-empty string without control characters');
    }
    return [
      {
        command: 'powershell.exe',
        args: [
          '-NoProfile',
          '-NonInteractive',
          '-Command',
          'Set-Clipboard -Value (Get-Content -Raw -LiteralPath $env:OPENPDF_CLIPBOARD_FILE -Encoding UTF8)',
        ],
        env: { OPENPDF_CLIPBOARD_FILE: file },
        serves: false,
      },
    ];
  }
  if (platform === 'darwin') return [{ command: 'pbcopy', args: [], serves: false }];
  return [
    { command: 'wl-copy', args: [], serves: true },
    { command: 'xclip', args: ['-selection', 'clipboard'], serves: true },
    { command: 'xsel', args: ['--clipboard', '--input'], serves: true },
  ];
}

/** How long a tool may take to step aside; it starts in a few milliseconds, and a cold PowerShell in a few seconds. */
const PATIENCE = 5000;

/**
 * Runs a tool, feeds it the page and says what became of it: `copied`,
 * `missing`, `refused`, or `kept` — a tool of the clipboard that stayed to
 * serve it. A tool that is still there when the patience is over is one of the
 * two by its kind: left alone to serve, or ended.
 */
function feed(tool, env, text, patience) {
  return new Promise((resolve) => {
    const child = spawn(tool.command, tool.args, { env, stdio: ['pipe', 'ignore', 'ignore'], windowsHide: true });
    let timer = null;
    const verdict = (what) => {
      clearTimeout(timer);
      resolve(what);
    };
    timer = setTimeout(() => {
      if (tool.serves) {
        child.unref();
        verdict('kept');
      } else {
        // A tool that was to step aside and did not is ended, and must not hold the run either.
        child.kill();
        child.unref();
        verdict('refused');
      }
    }, patience);
    // A tool that went before the page arrived closes its input; its exit names the refusal.
    child.stdin.on('error', () => null);
    child.once('error', (error) => verdict(error.code === 'ENOENT' ? 'missing' : 'refused'));
    child.once('exit', (status) => verdict(status === 0 ? 'copied' : 'refused'));
    child.stdin.end(text);
  });
}

const UTF8 = /utf-?8$/i;

/**
 * The environment a tool that serves the clipboard is asked in: the one of the
 * machine, in UTF-8 when that names no UTF-8 locale — a sign outside ASCII is
 * bent otherwise. `LC_ALL` covers every category, so it is the one to name
 * UTF-8 when the machine set it.
 */
function inUtf8(env) {
  if (UTF8.test(env.LC_ALL ?? env.LC_CTYPE ?? '')) return env;
  return env.LC_ALL === undefined ? { ...env, LC_CTYPE: 'C.UTF-8' } : { ...env, LC_ALL: 'C.UTF-8' };
}

/**
 * Puts a text on the clipboard of the machine and says whether a tool took
 * it.
 *
 * Only Windows reads the page from a file; it lies in a room of its own that
 * goes when the tool was asked.
 */
export async function copyToClipboard(text, { platform = process.platform, env = process.env, patience = PATIENCE } = {}) {
  const room = platform === 'win32' ? mkdtempSync(join(tmpdir(), 'openpdf-clipboard-')) : null;
  try {
    const file = room === null ? null : join(room, 'page.md');
    if (file !== null) writeFileSync(file, text, 'utf8');
    for (const tool of clipboardCommands(platform, file)) {
      // The tools of a Linux desktop read the page by their locale; the others are told how to read it, or know it.
      const baseEnv = tool.serves ? inUtf8(env) : env;
      const toolEnv = tool.env ? { ...baseEnv, ...tool.env } : baseEnv;
      const verdict = await feed(tool, toolEnv, text, patience);
      if (verdict === 'copied' || verdict === 'kept') return 'copied';
    }
    return 'none';
  } finally {
    if (room !== null) rmSync(room, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
  }
}
