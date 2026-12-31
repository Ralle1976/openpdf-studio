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

/**
 * What git says when the remote answers with an authentication challenge and
 * interactive prompts are disabled. On GitHub, an unauthenticated request to a
 * public repository whose wiki has no page yet receives an auth challenge
 * instead of "Repository not found".
 */
const AUTH_REQUIRED = /could not read (?:username|password)|terminal prompts disabled|authentication failed/i;

/** Control characters (ASCII C0, DEL, C1) never belong in a repository target or URL. */
const CONTROL_CHARS = /[\u0000-\u001f\u007f-\u009f]/;

/** Rejects leading `-` (git option injection), control characters, and unsafe Git protocols. */
export function validateRepositoryTarget(target) {
  if (typeof target !== 'string' || CONTROL_CHARS.test(target)) return null;
  const trimmed = target.trim();
  if (trimmed === '' || target.startsWith('-') || trimmed.startsWith('-')) return null;

  // Windows drive path (e.g. D:\path or D:/path) is a local filesystem target.
  if (/^[A-Za-z]:[\\/]/.test(trimmed)) return trimmed;

  // Reject protocol-relative and UNC targets.
  if (/^(?:\/\/|\\\\)/.test(trimmed)) return null;

  // Any colon before the first separator is a URL scheme, Git remote helper, or SCP-style remote.
  if (/^[^\\/]*:/.test(trimmed)) {
    if (/^[a-z0-9+.-]+::/i.test(trimmed)) return null;
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        return /^https?:\/\/[^/?#]/i.test(trimmed) && parsed.hostname !== '' ? trimmed : null;
      }
      if (parsed.protocol === 'file:') {
        return /^file:\/\//i.test(trimmed) && (parsed.hostname === '' || parsed.hostname === 'localhost')
          ? trimmed
          : null;
      }
      return null;
    } catch {
      return null;
    }
  }

  return trimmed;
}

export function git(cwd, args) {
  // The clone reads and writes its lines as they are, whatever the machine thinks of them.
  const run = spawnSync('git', ['-c', 'core.autocrlf=false', '-c', 'protocol.ext.allow=never', ...args], {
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

/** Returns true when a failed git command was rejected by an authentication prompt. */
export function isAuthFailure(run) {
  return AUTH_REQUIRED.test(run.stderr);
}

/**
 * Whether the wiki repository of a repository stands, as git says of it:
 * `stands`, `absent` — GitHub has not made it yet — `auth` when the remote
 * challenged for credentials, or `failed` for a reason of its own, a host that
 * cannot be reached for instance.
 */
export function wikiState(gitRepository) {
  const target = validateRepositoryTarget(gitRepository);
  if (target === null) {
    return { state: 'failed', message: 'invalid git repository target' };
  }
  const run = git(process.cwd(), ['ls-remote', '--', target, 'HEAD']);
  if (run.status === 0) return { state: 'stands' };
  if (NOT_FOUND.test(run.stderr)) return { state: 'absent' };
  if (isAuthFailure(run)) return { state: 'auth', message: gitMessage(run) };
  return { state: 'failed', message: gitMessage(run) };
}
