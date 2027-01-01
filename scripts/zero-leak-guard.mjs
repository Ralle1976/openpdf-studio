#!/usr/bin/env node
/**
 * scripts/zero-leak-guard.mjs — Born-Public Zero-Leak Hygiene Gate
 *
 * Modes:
 *   --staged              Scan staged files + staged diff (Git pre-commit hook)
 *   --commit-msg <file>   Scan commit message before commit is created (Git commit-msg hook)
 *   --worktree            Scan all tracked/non-ignored working tree files (CI / local check)
 *   --history             Scan full Git commit history + commit messages (pre-push / CI)
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const rawArgs = process.argv.slice(2);
const args = new Set();
let commitMsgFile = null;
for (let i = 0; i < rawArgs.length; i++) {
  if (rawArgs[i] === '--commit-msg' && rawArgs[i + 1]) {
    commitMsgFile = rawArgs[++i];
    args.add('--commit-msg');
  } else {
    args.add(rawArgs[i]);
  }
}
if (!args.has('--staged') && !args.has('--worktree') && !args.has('--history') && !args.has('--commit-msg')) {
  args.add('--staged');
}

const SELF_REL_PATHS = new Set([
  'scripts/zero-leak-guard.mjs',
  '.github/workflows/zero-leak-hygiene.yml',
]);

// Recorded published-history exceptions (issue #24 / #49): PR #13 merge commit
// on main carries a historical Co-authored-by trailer that cannot be rewritten
// without force-pushing main. New commits remain strictly gated.
const KNOWN_HISTORY_MSG_EXCEPTIONS = new Map([
  ['2afc755addf34c80328a3030b577fcfe8b346680', new Set(['private-host-name', 'ai-coauthor'])],
]);

// Recorded published-history exceptions for added lines (issue #135): this
// commit carried a sample of an address with a password, written against a
// host that exists. The lines name a reserved example host since; the
// published history cannot be rewritten. Keyed by the full commit SHA.
const KNOWN_HISTORY_DIFF_EXCEPTIONS = new Map([
  ['69bee2048482b6af10f6111073008871f057e218', new Set(['credentials-in-url'])],
]);

const FORBIDDEN_FILENAMES = [
  { id: 'env-file', re: /(^|\/)\.env(\.(?!example$).+)?$/i, msg: 'Forbidden .env* file (only .env.example is allowed)' },
  { id: 'ai-artifact', re: /(^|\/)(AGENTS\.md|CLAUDE\.md|\.clauderc|\.cursorrules|\.zcode(\/|$)|\.antigravity(\/|$))/i, msg: 'Forbidden AI/agent workspace artifact' },
  { id: 'private-key-file', re: /\.(pem|key|p12|pfx|kdbx|enc)$/i, msg: 'Forbidden key/vault binary file' },
];

const CONTENT_RULES = [
  // 1. Secrets, API keys, tokens, private keys
  { id: 'secret-private-key', re: /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----/, msg: 'Private key material detected' },
  { id: 'secret-aws', re: /\bAKIA[0-9A-Z]{16}\b/, msg: 'AWS access key ID detected' },
  { id: 'secret-github', re: /\b(ghp_[A-Za-z0-9]{30,}|gho_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{20,})\b/, msg: 'GitHub token detected' },
  { id: 'secret-api-key', re: /\b(sk-[A-Za-z0-9_-]{20,}|sk-ant-[A-Za-z0-9_-]{20,}|sk_live_[A-Za-z0-9]{16,}|xox[baprs]-[A-Za-z0-9-]{16,})\b/, msg: 'API key / bearer token detected' },
  { id: 'secret-assign', re: /(?:api[_-]?key|secret[_-]?key|access[_-]?token|private[_-]?token)\s*[:=]\s*['"][A-Za-z0-9_\-\.\/\+]{16,}['"]/i, msg: 'Hardcoded secret assignment detected' },

  // 2. Absolute local machine paths (Windows & POSIX)
  { id: 'abs-path-win', re: /(?:^|[\s"'\(\[=;,])[A-Za-z]:\\(?:Users|Program Files|Windows|dev|Projects|Andere Computer|Desktop)\\/i, msg: 'Absolute Windows local path detected (use relative paths)' },
  { id: 'abs-path-win-slash', re: /(?:^|[\s"'\(\[=;,])[A-Za-z]:\/(?:Users|Program Files|Windows|dev|Projects)\//i, msg: 'Absolute Windows slash path detected (use relative paths)' },
  { id: 'abs-path-posix', re: /(?:^|[\s"'\(\[=;,])\/(?:home|Users)\/[A-Za-z0-9._-]+\//, msg: 'Absolute POSIX home path detected (use relative paths)' },

  // 3. Private / LAN / RFC1918 IP addresses
  { id: 'private-ip-192', re: /\b192\.168\.\d{1,3}\.\d{1,3}\b/, msg: 'Private LAN IP (192.168.x.x) detected' },
  { id: 'private-ip-10', re: /\b10\.\d{1,3}\.\d{1,3}\.\d{1,3}\b/, msg: 'Private RFC1918 IP (10.x.x.x) detected' },
  { id: 'private-ip-172', re: /\b172\.(?:1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3}\b/, msg: 'Private RFC1918 IP (172.16-31.x.x) detected' },

  // 4. Private host names: a name under a suffix the public DNS does not
  // delegate — `.local` (RFC 6762), `home.arpa` (RFC 8375) and the labels a
  // network gives itself. The suffix is matched in lower case on purpose: a
  // capital one is the shape of a member of a type (`Kind.Internal`), a lower
  // one the shape of a name in a config or in a sentence. A bare machine name
  // — one with no dot — is not seen; it belongs in the local deny list.
  { id: 'private-host-name', re: /(?<![A-Za-z0-9-])[A-Za-z0-9]+(?:-[A-Za-z0-9]+)*\.(?:local|home\.arpa|internal|intranet|lan|localdomain)(?![A-Za-z0-9-]|\.[A-Za-z0-9-])/, msg: 'Private host name (a suffix the public DNS does not delegate) detected' },

  // 5. AI / agent attribution traces
  { id: 'ai-coauthor', re: /^\s*Co-Authored-By:.*(claude|anthropic|copilot|cursor|gemini|openai|gpt|antigravity|zcode|minimax|deepseek)/im, msg: 'AI Co-Authored-By trailer detected' },
  { id: 'ai-generated-trace', re: /(?:Generated with Claude Code|Generated by Antigravity|\.gemini\/antigravity|\.zcode\/v2)/i, msg: 'AI/agent workspace trace detected' },

  // 6. Credentials inside a URL: `scheme://user:password@host`. A password in
  // an address travels with every line that names the address — into a log,
  // a wiki, a public repository. The user may be left out (`scheme://:token@`)
  // and the password travels all the same. A reserved example host (RFC 6761)
  // is where a sample of such an address is written, and is not seen here.
  { id: 'credentials-in-url', re: /[A-Za-z][A-Za-z0-9+.-]*:\/\/[^:@\/\s]*:[^@\/\s]+@(?!(?:[A-Za-z0-9-]+\.)*(?:example\.(?:com|net|org)|example|invalid|test|localhost)(?![A-Za-z0-9.-]))/i, msg: 'Credentials in a URL detected' },
];

// Optional local-only extra patterns (gitignored .zero-leak-local-deny.txt or env ZERO_LEAK_EXTRA_PATTERNS)
function loadExtraRules() {
  const extra = [];
  const rawLines = [];
  if (process.env.ZERO_LEAK_EXTRA_PATTERNS) {
    rawLines.push(...process.env.ZERO_LEAK_EXTRA_PATTERNS.split(/[,;\n]/));
  }
  const localDeny = path.resolve('.zero-leak-local-deny.txt');
  if (fs.existsSync(localDeny)) {
    rawLines.push(...fs.readFileSync(localDeny, 'utf8').split(/\r?\n/));
  }
  for (const line of rawLines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const escaped = trimmed.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    extra.push({ id: 'local-deny', re: new RegExp(escaped, 'i'), msg: `Forbidden local deny-list match (${trimmed.slice(0, 4)}...)` });
  }
  return extra;
}

const ALL_CONTENT_RULES = [...CONTENT_RULES, ...loadExtraRules()];
const findings = [];

function git(gitArgs) {
  return execFileSync('git', gitArgs, { encoding: 'utf8', maxBuffer: 50 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] });
}

function isBinary(buf) {
  const len = Math.min(buf.length, 4096);
  for (let i = 0; i < len; i++) {
    if (buf[i] === 0) return true;
  }
  return false;
}

function checkFilename(relPath) {
  const norm = relPath.replace(/\\/g, '/');
  for (const rule of FORBIDDEN_FILENAMES) {
    if (rule.re.test(norm)) {
      findings.push({ scope: 'path', file: norm, rule: rule.id, msg: rule.msg });
    }
  }
}

function checkContent(scope, label, text) {
  const norm = label.replace(/\\/g, '/');
  if (SELF_REL_PATHS.has(norm)) return;
  const lines = text.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    for (const rule of ALL_CONTENT_RULES) {
      if (rule.re.test(line)) {
        findings.push({ scope, file: `${norm}:${i + 1}`, rule: rule.id, msg: rule.msg });
      }
    }
  }
}

if (args.has('--commit-msg') && commitMsgFile && fs.existsSync(commitMsgFile)) {
  const msgText = fs.readFileSync(commitMsgFile, 'utf8');
  checkContent('commit-msg', 'COMMIT_EDITMSG', msgText);
}

if (args.has('--staged')) {
  const list = git(['diff', '--cached', '--name-only', '--diff-filter=ACMR']).split(/\r?\n/).filter(Boolean);
  for (const rel of list) {
    checkFilename(rel);
    if (SELF_REL_PATHS.has(rel.replace(/\\/g, '/'))) continue;
    try {
      const buf = execFileSync('git', ['show', ':' + rel], { maxBuffer: 20 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] });
      if (!isBinary(buf)) checkContent('staged', rel, buf.toString('utf8'));
    } catch {
      // deleted or submodule
    }
  }
}

if (args.has('--worktree')) {
  const list = git(['ls-files', '--cached', '--others', '--exclude-standard']).split(/\r?\n/).filter(Boolean);
  for (const rel of list) {
    checkFilename(rel);
    if (SELF_REL_PATHS.has(rel.replace(/\\/g, '/'))) continue;
    if (!fs.existsSync(rel) || fs.statSync(rel).isDirectory()) continue;
    const buf = fs.readFileSync(rel);
    if (!isBinary(buf)) checkContent('worktree', rel, buf.toString('utf8'));
  }
}

if (args.has('--history')) {
  let hasCommits = false;
  try {
    git(['rev-parse', '--verify', 'HEAD']);
    hasCommits = true;
  } catch {
    hasCommits = false;
  }
  if (hasCommits) {
    // Check commit messages & trailers per commit so recorded published-history
    // exceptions (e.g. #24 / #49) apply only to their exact commit SHA.
    const logOut = git(['log', '--all', '--format=%H%n%s%n%b%x00']);
    for (const record of logOut.split('\0')) {
      const trimmed = record.replace(/^\r?\n+/, '');
      if (!trimmed) continue;
      const firstNl = trimmed.indexOf('\n');
      const sha = (firstNl === -1 ? trimmed : trimmed.slice(0, firstNl)).trim();
      const body = firstNl === -1 ? '' : trimmed.slice(firstNl + 1);
      const exempt = KNOWN_HISTORY_MSG_EXCEPTIONS.get(sha);
      const beforeCount = findings.length;
      checkContent('history-msg', `${sha.slice(0, 8)}:commit-msg`, body);
      if (exempt && findings.length > beforeCount) {
        const kept = findings.splice(beforeCount).filter((f) => !exempt.has(f.rule));
        findings.push(...kept);
      }
    }

    // Check added lines across full history (excluding self guard files)
    const diffOut = git(['log', '--all', '-p', '--unified=0', '--', '.', ':!scripts/zero-leak-guard.mjs', ':!.github/workflows/zero-leak-hygiene.yml']);
    let currentCommit = 'unknown';
    let currentFile = 'unknown';
    for (const line of diffOut.split(/\r?\n/)) {
      if (line.startsWith('commit ')) currentCommit = line.slice(7, 47);
      else if (line.startsWith('+++ b/')) {
        currentFile = line.slice(6);
        checkFilename(currentFile);
      } else if (line.startsWith('+') && !line.startsWith('+++')) {
        const added = line.slice(1);
        const exempt = KNOWN_HISTORY_DIFF_EXCEPTIONS.get(currentCommit);
        for (const rule of ALL_CONTENT_RULES) {
          if (rule.re.test(added)) {
            if (exempt?.has(rule.id)) continue;
            findings.push({ scope: 'history', file: `${currentCommit.slice(0, 8)}:${currentFile}`, rule: rule.id, msg: rule.msg });
          }
        }
      }
    }
  }
}

if (findings.length > 0) {
  console.error(`\n[ZERO-LEAK-GUARD] BLOCKED — ${findings.length} violation(s) found:\n`);
  for (const f of findings.slice(0, 40)) {
    console.error(`  - [${f.scope}] ${f.file} (${f.rule}): ${f.msg}`);
  }
  if (findings.length > 40) {
    console.error(`  ... and ${findings.length - 40} more.`);
  }
  console.error('\nFix all findings before committing or pushing. Never bypass this gate.\n');
  process.exit(1);
}

console.log(`[ZERO-LEAK-GUARD] PASS (${[...args].join(', ')})`);
