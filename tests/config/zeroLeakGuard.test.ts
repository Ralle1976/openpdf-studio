/**
 * The hygiene gate, run the way the hooks and the CI run it: as a command.
 *
 * `AT-H02` promises that no absolute local path, secret, private key, private
 * address, private host name, password inside an address or AI trace exists in
 * the tree or in the history, and `AT-H01` stays green only as long as the gate sees every one of them. A
 * rule that no test exercises goes stale without a word — the gate did not
 * look for a host name at all, and the checklist said so. So every test here
 * makes a small repository, plants what the red line names, and reads what
 * the gate says in one of its modes.
 *
 * The gate reads this file as well, so nothing it refuses is written whole
 * here: every sample is put together where it is used.
 */
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { afterEach, describe, expect, it } from 'vitest';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const GUARD = join(ROOT, 'scripts', 'zero-leak-guard.mjs');

/** A name or an address, written the way it is read. */
const dotted = (...labels: string[]) => labels.join('.');

/** What the gate said: how it ended and what it wrote. */
interface Verdict {
  status: null | number;
  output: string;
}

interface Repository {
  /** Writes a file into the working tree, with the folders it needs. */
  write(path: string, text: string): void;
  /** Puts everything that stands in the working tree into the index. */
  stage(): void;
  commit(subject: string): void;
  /** Runs the gate over this repository, in the modes named. */
  guard(...modes: string[]): Verdict;
  /** A file outside the working tree, where Git keeps the message of a commit. */
  message(text: string): string;
}

const rooms: string[] = [];

/** A repository with no commit yet, in a folder that no test shares. */
function repository(): Repository {
  const room = mkdtempSync(join(tmpdir(), 'openpdf-zero-leak-'));
  rooms.push(room);
  // The config of the machine stays out of it: no hook, no signature and no
  // name of the user is read from the global or the system config.
  const config = join(room, 'gitconfig');
  writeFileSync(config, '[user]\n\tname = The suite\n\temail = suite@localhost\n');
  const directory = join(room, 'repository');
  mkdirSync(directory);
  const env = {
    ...process.env,
    GIT_CONFIG_GLOBAL: config,
    GIT_CONFIG_NOSYSTEM: '1',
    ZERO_LEAK_EXTRA_PATTERNS: '',
  };
  const git = (...args: string[]) => {
    const run = spawnSync('git', args, { cwd: directory, env, encoding: 'utf8' });
    expect(run.status, run.stderr).toBe(0);
  };
  git('init', '--quiet');
  return {
    write(path, text) {
      const file = join(directory, path);
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(file, `${text}\n`);
    },
    stage: () => git('add', '--all'),
    commit(subject) {
      git('add', '--all');
      git('commit', '--quiet', '--message', subject);
    },
    guard: (...modes) => {
      const run = spawnSync(process.execPath, [GUARD, ...modes], {
        cwd: directory,
        env,
        encoding: 'utf8',
        timeout: 60_000,
      });
      return { status: run.status, output: `${run.stdout}${run.stderr}` };
    },
    message: (text) => {
      const file = join(room, 'COMMIT_EDITMSG');
      writeFileSync(file, text);
      return file;
    },
  };
}

afterEach(() => {
  for (const room of rooms.splice(0)) {
    // A folder the system holds on to for a moment is left to its temp sweep.
    try {
      rmSync(room, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    } catch {
      // nothing to save: the folder is not part of the tree
    }
  }
});

describe('the hygiene gate', () => {
  it('AT-H13 refuses one sample of every family in the working tree, and passes what the red line does not name', () => {
    const repo = repository();
    repo.write('docs/development.md', 'The preview of the proof listens on http://localhost:4173 and on http://127.0.0.1:4173; the fonts ship with the bundle.');
    // A member of a type is spelled with a capital; a name in a config or in a
    // sentence is not.
    repo.write('src/routes.ts', 'export const kind = Status.Internal;');
    repo.write('app/settings.local.json', '{}');
    // A sample of an address with a password is written against a reserved
    // example host; a host that exists is not seen the same way.
    repo.write('docs/publisher.md', 'The publisher refuses https://user:hunter2@example.com/o/r before git is asked.');
    const clean = repo.guard('--worktree');
    expect(clean.status, clean.output).toBe(0);

    const samples = [
      ['path.txt', ['C:', 'Users', 'someone', 'notes.txt'].join('\\'), 'abs-path-win'],
      ['key.txt', ['-----BEGIN', 'RSA', 'PRIVATE', 'KEY-----'].join(' '), 'secret-private-key'],
      ['token.txt', ['AKIA', 'A'.repeat(16)].join(''), 'secret-aws'],
      ['address.txt', dotted('192', '168', '0', '2'), 'private-ip-192'],
      ['host.txt', dotted('printer', 'local'), 'private-host-name'],
      ['remote.txt', ['The remote is https://user:hunter2', '@', dotted('git', 'corp', 'com'), '/o/r.git'].join(''), 'credentials-in-url'],
      ['remote-token.txt', ['The token is https://:hunter2', '@', dotted('git', 'corp', 'com'), '/o/r.git'].join(''), 'credentials-in-url'],
    ] as const;
    for (const [name, text] of samples) repo.write(`notes/${name}`, text);

    const blocked = repo.guard('--worktree');
    expect(blocked.status, blocked.output).toBe(1);
    for (const [name, , rule] of samples) {
      expect(blocked.output).toContain(`[worktree] notes/${name}:1 (${rule})`);
    }
  });

  it('AT-H13 refuses what stands in the index, though the file on disk is clean', () => {
    const repo = repository();
    repo.write('notes/host.txt', dotted('nas', 'lan'));
    repo.stage();
    repo.write('notes/host.txt', 'The notes carry no address.');

    expect(repo.guard('--worktree').status).toBe(0);
    const staged = repo.guard('--staged');
    expect(staged.status, staged.output).toBe(1);
    expect(staged.output).toContain('[staged] notes/host.txt:1 (private-host-name)');
  });

  it('AT-H13 refuses a private host name and a password in an address in the message of a commit', () => {
    const repo = repository();
    const remote = ['https://user:hunter2', '@', dotted('git', 'corp', 'com'), '/o/r.git'].join('');
    const message = repo.message(`Mend the upload to the share\n\nThe file goes to ${dotted('nas', 'home', 'arpa')} now.\nThe remote is ${remote}.`);

    const verdict = repo.guard('--commit-msg', message);
    expect(verdict.status, verdict.output).toBe(1);
    expect(verdict.output).toContain('[commit-msg] COMMIT_EDITMSG:3 (private-host-name)');
    expect(verdict.output).toContain('[commit-msg] COMMIT_EDITMSG:4 (credentials-in-url)');
  });

  it('AT-H13 refuses a private host name that was committed and removed again', () => {
    const repo = repository();
    repo.write('docs/setup.md', `The printer stands at ${dotted('printer', 'localdomain')}.`);
    repo.commit('docs: write the setup');
    repo.write('docs/setup.md', 'The printer is found by its name on the network.');
    repo.commit('docs: take the address out again');

    const worktree = repo.guard('--worktree');
    expect(worktree.status, worktree.output).toBe(0);
    const history = repo.guard('--history');
    expect(history.status, history.output).toBe(1);
    expect(history.output).toMatch(/\[history\] [0-9a-f]{8}:docs\/setup\.md \(private-host-name\)/);
  });

  it('#135: AT-H13 refuses a password in an address that was committed and renamed to an example host again', () => {
    const repo = repository();
    repo.write('docs/remote.md', `The remote is ${['https://user:hunter2', '@', dotted('git', 'corp', 'com'), '/o/r.git'].join('')}.`);
    repo.commit('docs: write the remote');
    repo.write('docs/remote.md', 'The remote is https://user:hunter2@example.com/o/r.git.');
    repo.commit('docs: write the remote with a sample host');

    const worktree = repo.guard('--worktree');
    expect(worktree.status, worktree.output).toBe(0);
    const history = repo.guard('--history');
    expect(history.status, history.output).toBe(1);
    expect(history.output).toMatch(/\[history\] [0-9a-f]{8}:docs\/remote\.md \(credentials-in-url\)/);
    expect(history.output).not.toContain('example.com');
  });

  it('#49: still blocks new commit messages with an AI Co-Authored-By trailer in --history', () => {
    const repo = repository();
    repo.write('docs/note.md', 'Clean note.');
    repo.commit(`docs: note\n\n${['Co-Authored-By:', 'Antigravity', '<ai@example.com>'].join(' ')}`);
    const history = repo.guard('--history');
    expect(history.status, history.output).toBe(1);
    expect(history.output).toContain('(ai-coauthor)');
  });
});
