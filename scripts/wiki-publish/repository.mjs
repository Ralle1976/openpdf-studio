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

/** Control characters (ASCII C0, DEL, C1) never belong in a repository target or URL. */
const CONTROL_CHARS = /[\u0000-\u001f\u007f-\u009f]/;

/** Whether an address names a user or a password before its host. */
export function passwordInAddress(address) {
  try {
    const parsed = new URL(address);
    return parsed.username !== '' || parsed.password !== '';
  } catch {
    return false;
  }
}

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
      // Git prints the address of a repository it cannot reach, and a password in it with it.
      if (passwordInAddress(trimmed)) return null;
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        return /^https?:\/\/[^/?#]/i.test(trimmed) && parsed.hostname !== '' ? trimmed : null;
      }
      // Git reads `file://localhost/x` as a network path and not as this machine, and a URL parser takes `localhost`
      // for no host at all: only three slashes in a row name this machine.
      if (parsed.protocol === 'file:') {
        return /^file:\/\/(?:\/|$)/i.test(trimmed) && parsed.hostname === '' ? trimmed : null;
      }
      return null;
    } catch {
      return null;
    }
  }

  return trimmed;
}

/**
 * The variables of the environment that name a repository. A run that starts
 * inside a hook of another repository inherits them, and git would then stage
 * the clone into that other repository instead of the clone into itself.
 */
const NAMED_REPOSITORY = ['GIT_DIR', 'GIT_COMMON_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE', 'GIT_OBJECT_DIRECTORY'];

/** The environment git is asked in: the one of the run, without a repository named in it. */
function environment() {
  const env = { ...process.env };
  for (const name of NAMED_REPOSITORY) delete env[name];
  // A host that asks for a password must not hang the run: it fails instead.
  env.GIT_TERMINAL_PROMPT = '0';
  return env;
}

export function git(cwd, args) {
  // The clone reads and writes its lines as they are, whatever the machine thinks of them.
  // A link of the wiki is written as the file it names: the clone carries no link a page could be written through.
  const run = spawnSync(
    'git',
    ['-c', 'core.autocrlf=false', '-c', 'core.symlinks=false', '-c', 'protocol.ext.allow=never', ...args],
    {
      cwd,
      encoding: 'utf8',
      maxBuffer: 16 * 1024 * 1024,
      timeout: 120_000,
      env: environment(),
    },
  );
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
  const target = validateRepositoryTarget(gitRepository);
  if (target === null) {
    return { state: 'failed', message: 'invalid git repository target' };
  }
  const run = git(process.cwd(), ['ls-remote', '--', target, 'HEAD']);
  if (run.status === 0) return { state: 'stands' };
  return NOT_FOUND.test(run.stderr) ? { state: 'absent' } : { state: 'failed', message: gitMessage(run) };
}
