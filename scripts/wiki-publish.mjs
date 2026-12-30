#!/usr/bin/env node
/**
 * Puts the pages of the wiki under `docs/wiki/` into the wiki repository of
 * the project on GitHub — `<repository>.wiki.git` — and refuses a page that
 * leads back into the code repository.
 *
 * GitHub makes the wiki repository with the first page, and the first page is
 * written in the web interface: no API writes into a wiki that has none, and a
 * push answers "Repository not found" until that page stands. A run that meets
 * such a wiki ends with a code of its own and the one address that opens the
 * form of the first page, and not with a failure nobody can read.
 *
 * The wiki keeps the pages of the tree and the pages a person wrote by hand:
 * the publisher writes down which pages it manages, and only those go when the
 * tree stops generating them.
 *
 * Exit codes: 0 the wiki carries the pages or carries them now, 1 a page
 * breaks the rule or git refused, 2 the wiki waits for its first page.
 */
import { spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const ROOT = process.cwd();
const MANIFEST_PATH = path.join(ROOT, 'docs', 'help-manifest.json');
const WIKI_DIR = path.join(ROOT, 'docs', 'wiki');

/** What git says of a repository that does not exist — on GitHub and on a disk. */
const NOT_FOUND = /repository not found|not appear to be a git repository|does not exist/i;

/** Shell metacharacters: nothing of it may travel into a command argument. */
const SHELL_META = /[ \t\n\r&;`|*()<>!{}\[\]$#~"'\\]/;

/** An address the browser may open: only https, never a shell fragment. */
const HTTPS_URL = /^https:\/\/[a-z0-9.-]+(:\d+)?(\/[^ \t\n\r]*)?$/i;

/** A target the publisher may open in a browser, or nothing. */
export function validHttpsUrl(url) {
  if (typeof url !== 'string' || !url) return null;
  if (SHELL_META.test(url)) return null;
  if (!HTTPS_URL.test(url)) return null;
  return url;
}

/** A git address the publisher may talk to: HTTPS or SSH, never an option. */
export function isSafeGitAddress(address) {
  if (typeof address !== 'string' || !address || address.startsWith('-')) return false;
  return (
    /^\/|^\.{1,2}\//.test(address) ||
    /^https:\/\/[^/]+\//i.test(address) ||
    /^git@[^/]+:/.test(address) ||
    /^ssh:\/\//i.test(address)
  );
}

/** The real address of a link, unwrapped from an HTML anchor or an angle autolink. */
export function linkTarget(text) {
  const anchor = text.match(/<a\s[^>]*?href=(["'])([^"'\s]+)\1/i);
  if (anchor) return anchor[2];
  const angle = text.match(/^<([^>]+)>$/);
  if (angle) return angle[1];
  return text;
}

/**
 * The pages the publisher wrote into the wiki, as the wiki remembers them.
 *
 * The file is not a page of the wiki: it names the pages the tree generates,
 * so a page a person wrote by hand is never taken away by a later run.
 */
const MANAGED_PAGES = '.openpdf-pages.json';

/**
 * The addresses of the wiki of a repository: its git repository, the form of
 * the web interface that writes the first page, and the home of the wiki.
 */
export function wikiAddresses(repository) {
  const base = String(repository).trim().replace(/\/+$/, '').replace(/\.git$/, '');
  return { git: `${base}.wiki.git`, bootstrap: `${base}/wiki/_new`, home: `${base}/wiki` };
}

/**
 * What is wrong with the target of a link, or nothing.
 *
 * A page of the wiki is rendered beside the code repository and never inside
 * it. A relative link to a file of the repository, and a link to a file under
 * `blob/<branch>/`, dangles at the first rename of a file or of a branch; the
 * wiki has pages of its own (`(Schnellstart)`, `[[Home]]`) and absolute
 * addresses.
 */
function linkProblem(target) {
  const url = linkTarget(target);
  const base = url.replace(/[?#].*$/, '');
  // <host>/<owner>/<repository>/blob/<branch>/<file> — also with a query string
  if (/^https?:\/\/[^/]+\/[^/]+\/[^/]+\/blob\/[^/]+\//i.test(base) && /\.md$/i.test(base)) {
    return 'a file of the code repository under blob/<branch>';
  }
  // a relative *.md file — also with a query string — of the code repository
  if (!/^[a-z][a-z0-9+.-]*:/i.test(base) && !base.startsWith('#') && /\.md$/i.test(base)) {
    return 'a relative file of the code repository';
  }
  return null;
}

/**
 * The links of the pages that lead back into the code repository.
 *
 * `pages` holds a page by its file name. A link in a code span is text and
 * is not read.
 */
export function wikiLinkFindings(pages) {
  const findings = [];
  for (const [page, text] of pages) {
    const lines = text.replace(/\r\n/g, '\n').split('\n');
    // Ein Fenced-Codeblock (` ``` ` ... ` ``` `) wird nicht gelesen: was darin
    // steht, ist Code, kein Text, und seine Links führen nirgendwohin.
    let insideFence = false;
    lines.forEach((line, index) => {
      const trimmed = line.trim();
      if (/^```/.test(trimmed)) insideFence = !insideFence;
      if (insideFence) return;
      const prose = line.replace(/`[^`]*`/g, '');
      for (const match of prose.matchAll(/\]\(\s*([^)\s]+)(?:\s+["'][^"']*["'])?\s*\)/g)) {
        const target = match[1];
        const problem = linkProblem(target);
        if (problem) findings.push({ page, line: index + 1, target, problem });
      }
    });
  }
  return findings;
}

/**
 * The pages of the wiki as the tree carries them, by file name, their lines
 * ended the way the wiki repository reads them. A checkout on Windows ends a
 * line with a carriage return and one on Linux does not; the wiki keeps one.
 */
export function readWikiPages(directory) {
  const pages = new Map();
  for (const name of readdirSync(directory).sort()) {
    const file = path.join(directory, name);
    if (!name.endsWith('.md') || !statSync(file).isFile()) continue;
    pages.set(name, readFileSync(file, 'utf8').replace(/\r\n/g, '\n'));
  }
  return pages;
}

function git(cwd, args) {
  // Die Zeilen eines Runs werden gelesen und geschrieben, wie sie sind —
  // LC_ALL=C macht die Ausgabe auf jeder Maschine gleich, und ein Host,
  // der nach einem Passwort fragt, muss den Run nicht hängen lassen.
  const run = spawnSync('git', ['-c', 'core.autocrlf=false', ...args], {
    cwd,
    encoding: 'utf8',
    maxBuffer: 16 * 1024 * 1024,
    timeout: 120_000,
    env: { ...process.env, GIT_TERMINAL_PROMPT: '0', LC_ALL: 'C' },
  });
  return { status: run.status, stdout: run.stdout ?? '', stderr: run.stderr ?? '', error: run.error };
}

/** What a run of git says when it did not do what it was asked. */
function gitMessage(run) {
  const spoken = run.stderr.trim() || run.stdout.trim();
  return spoken || run.error?.message || 'git refused without a word';
}

/** The pages a clone of the wiki repository carries. */
function pagesOf(clone) {
  return readdirSync(clone).filter((name) => {
    return name.endsWith('.md') && statSync(path.join(clone, name)).isFile();
  });
}

/**
 * The pages the publisher wrote into the wiki before, as the wiki remembers
 * them. A wiki that carries no such file carries pages nobody may take away.
 */
export function managedPages(clone) {
  const file = path.join(clone, MANAGED_PAGES);
  if (!existsSync(file)) return new Set();
  try {
    const written = JSON.parse(readFileSync(file, 'utf8'));
    const names = Array.isArray(written?.pages) ? written.pages : [];
    return new Set(names.filter((name) => typeof name === 'string'));
  } catch {
    return new Set();
  }
}

/**
 * Writes the pages into a clone of the wiki repository and commits what
 * changed.
 *
 * The pages are the business of the run and nothing else is: a page the tree
 * no longer generates goes, and a file the web interface stored — a picture, a
 * page a person wrote — stays. The push is left to the caller.
 *
 * A run that only looks (`dryRun`) writes nothing and says what it would do.
 */
export function mirrorWikiPages(clone, pages, options = {}) {
  const dryRun = options.dryRun === true;
  const before = new Set(pagesOf(clone));
  const managed = managedPages(clone);
  const added = [];
  const changed = [];
  for (const [name, text] of pages) {
    const file = path.join(clone, name);
    if (!before.has(name)) added.push(name);
    else if (readFileSync(file, 'utf8').replace(/\r\n/g, '\n') !== text) changed.push(name);
  }
  const removed = [...before].filter((name) => managed.has(name) && !pages.has(name));
  const ledger = `${JSON.stringify({ pages: [...pages.keys()].sort() }, null, 2)}\n`;
  const ledgerFile = path.join(clone, MANAGED_PAGES);
  const ledgerChanged = !existsSync(ledgerFile) || readFileSync(ledgerFile, 'utf8') !== ledger;

  if (added.length + changed.length + removed.length === 0 && !ledgerChanged) {
    return { status: 'current', added, changed, removed };
  }
  if (dryRun) return { status: 'outdated', added, changed, removed };

  for (const name of added) writeFileSync(path.join(clone, name), pages.get(name), 'utf8');
  for (const name of changed) writeFileSync(path.join(clone, name), pages.get(name), 'utf8');
  for (const name of removed) rmSync(path.join(clone, name));
  writeFileSync(ledgerFile, ledger, 'utf8');
  git(clone, ['add', '--all']);
  const commit = git(clone, ['commit', '--quiet', '-m', 'docs(wiki): mirror the pages of docs/wiki']);
  if (commit.status !== 0) return { status: 'failed', message: gitMessage(commit) };
  return { status: 'pushed', added, changed, removed };
}

/**
 * The command that opens an address in the browser of the machine.
 *
 * The form of the first page is written in the web interface of GitHub, and a
 * person who does not know its address cannot get there; the command opens it
 * on the machine that asks.
 */
export function browserCommand(url, platform) {
  if (platform === 'win32') {
    const safe = validHttpsUrl(url);
    if (!safe) throw new TypeError(`refusing to open a non-https or shell-laced address: ${url}`);
    return { command: 'rundll32.exe', args: ['url.dll,FileProtocolHandler', safe] };
  }
  if (platform === 'darwin') return { command: 'open', args: [url] };
  return { command: 'xdg-open', args: [url] };
}

/** Opens an address in the browser; a browser that does not open is not a failure. */
function openInBrowser(url) {
  const { command, args } = browserCommand(url, process.platform);
  const run = spawnSync(command, args, { stdio: 'ignore' });
  return run.status === 0;
}

/**
 * What a run ended with.
 *
 *   pushed     the wiki repository took the commit
 *   current    the wiki carries every page as the tree does
 *   outdated   the wiki carries other pages; a run that only looks says so
 *   bootstrap  the wiki has no page yet, so GitHub holds no wiki repository
 *   failed     a page breaks the rule, or git refused
 */
export function publishWiki({ repository, pages, dryRun = false }) {
  const findings = wikiLinkFindings(pages);
  if (findings.length > 0) return { status: 'failed', findings };
  const addresses = wikiAddresses(repository);
  if (!isSafeGitAddress(addresses.git)) {
    return { status: 'failed', message: `refusing to talk to an unsafe git address: ${addresses.git}` };
  }

  const remote = git(ROOT, [
    '-c', 'protocol.ext.allow=never', 'ls-remote', '--', addresses.git, 'HEAD',
  ]);
  if (remote.status !== 0 && NOT_FOUND.test(remote.stderr)) {
    // GitHub opens a wiki at its page Home, so Home is the page to write first.
    const firstPage = pages.has('Home.md') ? 'Home.md' : [...pages.keys()].sort()[0] ?? null;
    return { status: 'bootstrap', ...addresses, firstPage };
  }
  if (remote.status !== 0) return { status: 'failed', message: gitMessage(remote) };

  // Every run starts from the wiki as it stands, so its push is a fast-forward or nothing.
  const room = mkdtempSync(path.join(tmpdir(), 'openpdf-wiki-'));
  try {
    const clone = git(ROOT, [
      '-c', 'protocol.ext.allow=never', 'clone', '--quiet', '--', addresses.git, room,
    ]);
    if (clone.status !== 0) return { status: 'failed', message: gitMessage(clone) };
    const mirror = mirrorWikiPages(room, pages, { dryRun });
    if (mirror.status !== 'pushed') return mirror;
    const push = git(room, ['push', '--quiet', 'origin', 'HEAD']);
    if (push.status !== 0) {
      return {
        status: 'failed',
        message: gitMessage(push),
        hint: 'the wiki moved since it was cloned; a run is repeated and never forced',
      };
    }
    return mirror;
  } finally {
    rmSync(room, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
  }
}

if (process.argv[1]?.replace(/\\/g, '/').endsWith('wiki-publish.mjs')) {
  if (!existsSync(MANIFEST_PATH) || !existsSync(WIKI_DIR)) {
    console.error(
      '[wiki-publish] Run this in the tree of the project: docs/help-manifest.json and docs/wiki must stand there.',
    );
    process.exit(1);
  }
  const args = process.argv.slice(2);
  const check = args.includes('--check');
  const open = args.includes('--open');
  const manifest = JSON.parse(readFileSync(MANIFEST_PATH, 'utf8'));
  const pages = readWikiPages(WIKI_DIR);
  const result = publishWiki({ repository: manifest.repoUrl, pages, dryRun: check });
  const say = (line) => console.log(`[wiki-publish] ${line}`);
  const list = (names) => (names.length > 0 ? names.join(', ') : 'none');

  if (result.status === 'failed' && result.findings) {
    say('REFUSED — a page leads back into the code repository:');
    for (const finding of result.findings) {
      say(`  docs/wiki/${finding.page}:${finding.line} — ${finding.target} is ${finding.problem}`);
    }
  } else if (result.status === 'bootstrap') {
    say('The wiki has no page yet, so GitHub holds no wiki repository for it.');
    say(`Write the first page in the web interface: ${result.bootstrap}`);
    say(`  or start at ${result.home} and choose "Create the first page".`);
    say(`  Title it Home, paste docs/wiki/${result.firstPage} and save.`);
    if (open) {
      say(openInBrowser(result.bootstrap) ? 'The browser opened the form.' : 'The browser did not open; the address stands above.');
    }
    say('Then run this again: it mirrors every page of docs/wiki from there on.');
  } else if (result.status === 'failed') {
    say(`FAILED — ${result.message}`);
    if (result.hint) say(`  (${result.hint})`);
  } else if (result.status === 'current') {
    say(`CURRENT — the wiki carries the ${pages.size} pages of docs/wiki as they stand.`);
  } else if (result.status === 'outdated') {
    say(`OUT OF SYNC — added: ${list(result.added)}; changed: ${list(result.changed)}; removed: ${list(result.removed)}`);
    say('  Run `npm run wiki:publish` to write it.');
  } else {
    say(`PUSHED — added: ${list(result.added)}; changed: ${list(result.changed)}; removed: ${list(result.removed)}`);
  }
  process.exitCode = { pushed: 0, current: 0, outdated: 1, bootstrap: 2, failed: 1 }[result.status];
}
