/**
 * The wiki repository of a project as git sees it.
 *
 * GitHub stores the wiki beside the repository — `<repository>.wiki.git` —
 * and makes it with the first page, which is written in the web interface: no
 * API writes into a wiki that has none, and git answers "Repository not found"
 * until that page stands. The publisher and the wait for that page read the
 * same state here.
 */
import { spawnSync } from 'node:child_process';

/** What git says of a repository that does not exist — on GitHub and on a disk. */
const NOT_FOUND = /repository not found|not appear to be a git repository|does not exist/i;

export function git(cwd, args) {
  // The clone reads and writes its lines as they are, whatever the machine thinks of them.
  const run = spawnSync('git', ['-c', 'core.autocrlf=false', ...args], {
    cwd,
    encoding: 'utf8',
    maxBuffer: 16 * 1024 * 1024,
    timeout: 120_000,
    // A host that asks for a password must not hang the run: it fails instead.
    env: { ...process.env, GIT_TERMINAL_PROMPT: '0' },
  });
  return { status: run.status, stdout: run.stdout ?? '', stderr: run.stderr ?? '', error: run.error };
}

/** What a run of git says when it did not do what it was asked. */
export function gitMessage(run) {
  const spoken = run.stderr.trim() || run.stdout.trim();
  return spoken || run.error?.message || 'git refused without a word';
}

/**
 * Whether the wiki repository of a repository stands, as git says of it:
 * `stands`, `absent` — GitHub has not made it yet — or `failed` for a reason
 * of its own, a host that cannot be reached for instance.
 */
export function wikiState(gitRepository) {
  const run = git(process.cwd(), ['ls-remote', gitRepository, 'HEAD']);
  if (run.status === 0) return { state: 'stands' };
  return NOT_FOUND.test(run.stderr) ? { state: 'absent' } : { state: 'failed', message: gitMessage(run) };
}
