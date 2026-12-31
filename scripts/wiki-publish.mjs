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
 * With `--open` one run leads a person through that page and goes on by
 * itself: the page stands on the clipboard, the form opens in the browser, and
 * the run looks again until GitHub has made the repository — then it
 * publishes. `--wait=<seconds>` says how long that run may look.
 *
 * The wiki keeps the pages of the tree and the pages a person wrote by hand:
 * the publisher writes down which pages it manages, and only those go when the
 * tree stops generating them.
 *
 * Exit codes: 0 the wiki carries the pages or carries them now, 1 a page
 * breaks the rule or git refused, 2 the wiki waits for its first page.
 */
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { validateHttpUrl } from './wiki-publish/desktop.mjs';
import { WAIT_SECONDS, clock, firstPageRun } from './wiki-publish/first-page.mjs';
import { wikiLinkFindings } from './wiki-publish/links.mjs';
import { git, gitMessage, isAuthFailure, validateRepositoryTarget, wikiState } from './wiki-publish/repository.mjs';

export { browserCommand, clipboardCommands, copyToClipboard, openInBrowser } from './wiki-publish/desktop.mjs';
export { WAIT_SECONDS, clock, waitForWiki } from './wiki-publish/first-page.mjs';
export { wikiLinkFindings } from './wiki-publish/links.mjs';
export { wikiState } from './wiki-publish/repository.mjs';

const ROOT = process.cwd();
const MANIFEST_PATH = path.join(ROOT, 'docs', 'help-manifest.json');
const WIKI_DIR = path.join(ROOT, 'docs', 'wiki');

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
  const target = validateRepositoryTarget(repository);
  if (target === null) {
    throw new Error('repository must not be empty, start with "-", or contain control characters');
  }
  const base = target.replace(/\/+$/, '').replace(/\.git$/, '');
  if (base === '' || base.startsWith('-')) {
    throw new Error('repository must not be empty, start with "-", or contain control characters');
  }
  return { git: `${base}.wiki.git`, bootstrap: `${base}/wiki/_new`, home: `${base}/wiki` };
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
    return { status: 'current', added, changed, removed, ledgerChanged: false };
  }
  if (dryRun) return { status: 'outdated', added, changed, removed, ledgerChanged };

  for (const name of added) writeFileSync(path.join(clone, name), pages.get(name), 'utf8');
  for (const name of changed) writeFileSync(path.join(clone, name), pages.get(name), 'utf8');
  for (const name of removed) rmSync(path.join(clone, name));
  writeFileSync(ledgerFile, ledger, 'utf8');
  git(clone, ['add', '--all']);
  const commit = git(clone, ['commit', '--quiet', '-m', 'docs(wiki): mirror the pages of docs/wiki']);
  if (commit.status !== 0) return { status: 'failed', message: gitMessage(commit) };
  return { status: 'pushed', added, changed, removed, ledgerChanged };
}

/**
 * What a run ended with.
 *
 *   pushed     the wiki repository took the commit
 *   current    the wiki carries every page as the tree does
 *   outdated   the wiki carries other pages; a run that only looks says so
 *   bootstrap  the wiki has no page yet, so GitHub holds no wiki repository
 *   auth       the remote asked for credentials; without them the state is unknown
 *   failed     a page breaks the rule, or git refused
 */
export function publishWiki({ repository, pages, dryRun = false }) {
  const findings = wikiLinkFindings(pages);
  if (findings.length > 0) return { status: 'failed', findings };
  let addresses;
  try {
    addresses = wikiAddresses(repository);
  } catch (error) {
    return { status: 'failed', message: error.message };
  }

  const state = wikiState(addresses.git);
  if (state.state === 'absent') {
    // GitHub opens a wiki at its page Home, so Home is the page to write first.
    const firstPage = pages.has('Home.md') ? 'Home.md' : [...pages.keys()].sort()[0] ?? null;
    return { status: 'bootstrap', ...addresses, firstPage };
  }
  if (state.state === 'auth') return { status: 'auth', message: state.message, ...addresses };
  if (state.state === 'failed') return { status: 'failed', message: state.message };

  // Every run starts from the wiki as it stands, so its push is a fast-forward or nothing.
  const room = mkdtempSync(path.join(tmpdir(), 'openpdf-wiki-'));
  try {
    const safeRoom = validateRepositoryTarget(room);
    if (safeRoom === null) return { status: 'failed', message: 'invalid temporary clone directory' };
    const clone = git(ROOT, ['clone', '--quiet', '--', addresses.git, safeRoom]);
    if (clone.status !== 0) {
      if (isAuthFailure(clone)) return { status: 'auth', message: gitMessage(clone), ...addresses };
      return { status: 'failed', message: gitMessage(clone) };
    }
    const mirror = mirrorWikiPages(safeRoom, pages, { dryRun });
    if (mirror.status !== 'pushed') return mirror;
    const push = git(safeRoom, ['push', '--quiet', 'origin', 'HEAD']);
    if (push.status !== 0) {
      if (isAuthFailure(push)) return { status: 'auth', message: gitMessage(push), ...addresses };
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

/**
 * Parses and validates CLI flags so unknown options or typos (such as
 * `--dry-run` or `--chek`) refuse the run before touching git or the desktop.
 */
function parseArgs(args) {
  let check = false;
  let open = false;
  let seconds = WAIT_SECONDS;
  const unknown = [];
  for (const arg of args) {
    if (arg === '--check') {
      check = true;
    } else if (arg === '--open') {
      open = true;
    } else if (arg === '--wait' || arg.startsWith('--wait=')) {
      const value = arg.replace(/^--wait=?/, '');
      if (!/^\d+$/.test(value) || !Number.isSafeInteger(Number(value))) {
        return {
          ok: false,
          message: '--wait names a number of seconds: --wait=300, or --wait=0 for a run that does not wait.',
        };
      }
      seconds = Number(value);
    } else {
      unknown.push(arg);
    }
  }
  if (unknown.length > 0) {
    return {
      ok: false,
      message: `unknown option${unknown.length > 1 ? 's' : ''}: ${unknown.join(', ')} (supported: --check, --open, --wait=<seconds>).`,
    };
  }
  // A run that only looks opens no form and touches no clipboard, whatever else stands on the line.
  return { ok: true, check, open: !check && open, seconds };
}

/** Reads the line of the command and says what became of the pages. */
async function command() {
  if (!existsSync(MANIFEST_PATH) || !existsSync(WIKI_DIR)) {
    console.error(
      '[wiki-publish] Run this in the tree of the project: docs/help-manifest.json and docs/wiki must stand there.',
    );
    process.exitCode = 1;
    return;
  }
  const say = (line) => console.log(`[wiki-publish] ${line}`);
  const list = (names) => (names.length > 0 ? names.join(', ') : 'none');
  const parsed = parseArgs(process.argv.slice(2));
  if (!parsed.ok) {
    say(`FAILED — ${parsed.message}`);
    process.exitCode = 1;
    return;
  }
  const { check, open, seconds } = parsed;
  let manifest;
  try {
    manifest = JSON.parse(readFileSync(MANIFEST_PATH, 'utf8'));
  } catch (error) {
    say(`FAILED — docs/help-manifest.json is not valid JSON: ${error.message}`);
    process.exitCode = 1;
    return;
  }
  if (manifest === null || typeof manifest !== 'object' || Array.isArray(manifest)) {
    say('FAILED — docs/help-manifest.json must be a JSON object.');
    process.exitCode = 1;
    return;
  }
  // A run that opens a browser opens it at the repository the manifest names, and at nothing else.
  if (typeof manifest.repoUrl !== 'string' || manifest.repoUrl.trim() === '') {
    say('FAILED — docs/help-manifest.json names no repoUrl.');
    process.exitCode = 1;
    return;
  }
  const repoUrl = validateHttpUrl(manifest.repoUrl);
  if (repoUrl === null) {
    say('FAILED — docs/help-manifest.json repoUrl must be a valid http(s) URL without control characters.');
    process.exitCode = 1;
    return;
  }
  const pages = readWikiPages(WIKI_DIR);

  const report = (result) => {
    const pageChanges = (result.added?.length ?? 0) + (result.changed?.length ?? 0) + (result.removed?.length ?? 0);
    if (result.status === 'failed' && result.findings) {
      say('REFUSED — a page leads back into the code repository:');
      for (const finding of result.findings) {
        say(`  docs/wiki/${finding.page}:${finding.line} — ${finding.target} is ${finding.problem}`);
      }
    } else if (result.status === 'auth') {
      say(`AUTH REQUIRED — ${result.message}`);
      say('  GitHub asked for credentials; without a stored credential this run cannot tell whether the wiki has a page yet.');
      say('  Sign in to GitHub on this machine (for example `gh auth setup-git` or a git credential helper) and run this again.');
      say(`  If the wiki has no page yet, write the first page at: ${result.bootstrap}`);
    } else if (result.status === 'failed') {
      say(`FAILED — ${result.message}`);
      if (result.hint) say(`  (${result.hint})`);
    } else if (result.status === 'current') {
      say(`CURRENT — the wiki carries the ${pages.size} pages of docs/wiki as they stand.`);
    } else if (result.status === 'outdated') {
      if (pageChanges === 0 && result.ledgerChanged) {
        say(`OUT OF SYNC — managed-pages ledger (${MANAGED_PAGES}) is missing or outdated (all pages match).`);
      } else {
        say(`OUT OF SYNC — added: ${list(result.added)}; changed: ${list(result.changed)}; removed: ${list(result.removed)}`);
      }
      say('  Run `npm run wiki:publish` to write it.');
    } else if (pageChanges === 0 && result.ledgerChanged) {
      say(`PUSHED — updated managed-pages ledger (${MANAGED_PAGES}); pages unchanged.`);
    } else {
      say(`PUSHED — added: ${list(result.added)}; changed: ${list(result.changed)}; removed: ${list(result.removed)}`);
    }
  };
  const publish = () => publishWiki({ repository: repoUrl, pages, dryRun: check });

  let result = publish();
  if (result.status === 'bootstrap') {
    const { firstPage } = result;
    say('The wiki has no page yet, so GitHub holds no wiki repository for it.');
    say(`Write the first page in the web interface: ${result.bootstrap}`);
    say(`  or start at ${result.home} and choose "Create the first page".`);
    // One run hands a page over on the clipboard; a tree that carries none has nothing to hand over.
    if (open && firstPage !== null) {
      const waited = await firstPageRun(result, {
        title: firstPage.replace(/\.md$/i, ''),
        page: firstPage,
        text: pages.get(firstPage),
        seconds,
        say,
      });
      if (waited.status === 'auth') {
        result = { status: 'auth', message: waited.message, git: result.git, bootstrap: result.bootstrap, home: result.home };
      } else if (waited.status === 'failed') {
        result = { status: 'failed', message: waited.message };
      } else if (waited.status === 'timeout') {
        say(`The wiki still has no page after ${clock(seconds)}.`);
        say('  Save the page in the form, then run this again: it mirrors every page of docs/wiki from there on.');
      } else {
        say('The first page stands.');
        result = publish();
        if (result.status === 'bootstrap') {
          say('GitHub answered that the repository stands and then that it does not; run this again in a moment.');
        }
      }
    } else {
      if (firstPage === null) say('  docs/wiki carries no page: `npm run wiki:sync` writes them.');
      else {
        say(`  Title it ${firstPage.replace(/\.md$/i, '')}, paste docs/wiki/${firstPage} and save.`);
        say('  or let one run do the rest: npm run wiki:publish -- --open');
      }
      say('Then run this again: it mirrors every page of docs/wiki from there on.');
    }
  }
  // A wiki that waits for its first page was spoken of above.
  if (result.status !== 'bootstrap') report(result);
  process.exitCode = { pushed: 0, current: 0, outdated: 1, bootstrap: 2, auth: 1, failed: 1 }[result.status];
}

if (process.argv[1]?.replace(/\\/g, '/').endsWith('wiki-publish.mjs')) {
  command().catch((error) => {
    console.error(`[wiki-publish] FAILED — ${error.message}`);
    process.exitCode = 1;
  });
}
