#!/usr/bin/env node
/**
 * scripts/check-dco.mjs — Developer Certificate of Origin (DCO) verifier.
 *
 * Modes:
 *   --commit-msg <file>   Check a commit message file (used by .githooks/commit-msg)
 *   --range <rev-range>   Check every commit in a git revision range (used by CI)
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';

const DCO_RE = /^Signed-off-by:\s+\S.+\s+<[^<>\s@]+@[^<>\s@]+>\s*$/m;

function stripComments(message) {
  const cutIdx = message.indexOf('# ------------------------ >8 ------------------------');
  const body = cutIdx >= 0 ? message.slice(0, cutIdx) : message;
  return body
    .split(/\r?\n/)
    .filter((line) => !line.startsWith('#'))
    .join('\n');
}

function hasDcoSignoff(message) {
  return DCO_RE.test(stripComments(message));
}

const rawArgs = process.argv.slice(2);
let commitMsgFile = null;
let range = null;

for (let i = 0; i < rawArgs.length; i += 1) {
  if (rawArgs[i] === '--commit-msg' && rawArgs[i + 1]) {
    commitMsgFile = rawArgs[++i];
  } else if (rawArgs[i] === '--range' && rawArgs[i + 1]) {
    range = rawArgs[++i];
  }
}

if (commitMsgFile) {
  if (!existsSync(commitMsgFile)) {
    console.error(`[DCO] Commit message file not found: ${commitMsgFile}`);
    process.exit(1);
  }
  const msg = readFileSync(commitMsgFile, 'utf8');
  if (!hasDcoSignoff(msg)) {
    console.error(
      '\n[DCO] BLOCKED — missing Developer Certificate of Origin sign-off trailer.\n' +
        'Add one with `git commit -s` (e.g. `Signed-off-by: Your Name <you@example.com>`).\n',
    );
    process.exit(1);
  }
  console.log('[DCO] PASS (--commit-msg)');
  process.exit(0);
}

const targetRange = range || 'HEAD~1..HEAD';
let commits = [];
try {
  const out = execFileSync('git', ['rev-list', '--no-merges', targetRange], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  commits = out.split(/\r?\n/).filter(Boolean);
} catch {
  // Single-commit repository or shallow clone fallback: check HEAD itself.
  const head = execFileSync('git', ['rev-parse', 'HEAD'], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  }).trim();
  commits = head ? [head] : [];
}

const missing = [];
for (const sha of commits) {
  const msg = execFileSync('git', ['log', '-1', '--format=%B', sha], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  if (!hasDcoSignoff(msg)) {
    const subject = execFileSync('git', ['log', '-1', '--format=%h %s', sha], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    }).trim();
    missing.push(subject);
  }
}

if (missing.length > 0) {
  console.error(`\n[DCO] BLOCKED — ${missing.length} commit(s) missing Signed-off-by trailer:\n`);
  for (const item of missing) {
    console.error(`  - ${item}`);
  }
  console.error('\nSign off commits using `git commit -s`.\n');
  process.exit(1);
}

console.log(`[DCO] PASS (${commits.length} commit(s) checked in ${targetRange})`);
