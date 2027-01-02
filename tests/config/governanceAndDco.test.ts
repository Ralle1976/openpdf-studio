import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { evaluateBranchProtection } from '../../scripts/check-branch-protection.mjs';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));

describe('Issue #33 & #34: DCO enforcement and SECURITY.md version parity', () => {
  it('SECURITY.md lists the current minor version from package.json as supported', () => {
    const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')) as { version: string };
    const [major, minor] = pkg.version.split('.');
    const minorLine = `${major}.${minor}.x`;
    const security = readFileSync(join(ROOT, 'SECURITY.md'), 'utf8');
    expect(security).toMatch(new RegExp(`\\|\\s*${minorLine.replace('.', '\\.')}\\s*\\|\\s*yes\\s*\\|`));
    expect(security).toMatch(new RegExp(`\\|\\s*<\\s*${major}\\.${minor}\\s*\\|\\s*no\\s*\\|`));
  });

  it('enforces DCO Signed-off-by trailer via scripts/check-dco.mjs, .githooks/commit-msg, and CI', () => {
    const hook = readFileSync(join(ROOT, '.githooks/commit-msg'), 'utf8');
    const ci = readFileSync(join(ROOT, '.github/workflows/ci.yml'), 'utf8');
    expect(hook).toContain('scripts/check-dco.mjs');
    expect(ci).toContain('scripts/check-dco.mjs');

    const dir = mkdtempSync(join(tmpdir(), 'openpdf-dco-'));
    try {
      const badMsg = join(dir, 'bad.txt');
      writeFileSync(badMsg, 'feat: missing signoff\n', 'utf8');
      const badRun = spawnSync(process.execPath, [join(ROOT, 'scripts/check-dco.mjs'), '--commit-msg', badMsg], {
        encoding: 'utf8',
      });
      expect(badRun.status).toBe(1);

      const goodMsg = join(dir, 'good.txt');
      writeFileSync(goodMsg, 'feat: signed commit\n\nSigned-off-by: Dev <dev@example.com>\n', 'utf8');
      const goodRun = spawnSync(process.execPath, [join(ROOT, 'scripts/check-dco.mjs'), '--commit-msg', goodMsg], {
        encoding: 'utf8',
      });
      expect(goodRun.status).toBe(0);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('#48: check-dco.mjs --range skips merge commits while still rejecting unsigned non-merge commits', () => {
    const dir = mkdtempSync(join(tmpdir(), 'openpdf-dco-merge-'));
    const git = (...args: string[]) => {
      const res = spawnSync('git', args, { cwd: dir, encoding: 'utf8' });
      expect(res.status, res.stderr).toBe(0);
      return res.stdout.trim();
    };
    try {
      git('init', '--quiet');
      git('config', 'user.name', 'Test User');
      git('config', 'user.email', 'test@example.com');
      writeFileSync(join(dir, 'a.txt'), 'base\n', 'utf8');
      git('add', 'a.txt');
      git('commit', '-s', '--quiet', '-m', 'chore: base');
      const baseBranch = git('rev-parse', '--abbrev-ref', 'HEAD');

      git('checkout', '-b', 'feat', '--quiet');
      writeFileSync(join(dir, 'b.txt'), 'feat\n', 'utf8');
      git('add', 'b.txt');
      git('commit', '-s', '--quiet', '-m', 'feat: signed change');

      git('checkout', baseBranch, '--quiet');
      git('merge', '--no-ff', '--quiet', '-m', 'Merge pull request #99 from test/feat', 'feat');

      const mergeOnly = spawnSync(
        process.execPath,
        [join(ROOT, 'scripts/check-dco.mjs'), '--range', 'HEAD~1..HEAD'],
        { cwd: dir, encoding: 'utf8' },
      );
      expect(mergeOnly.status, mergeOnly.stdout + mergeOnly.stderr).toBe(0);

      writeFileSync(join(dir, 'c.txt'), 'unsigned\n', 'utf8');
      git('add', 'c.txt');
      git('commit', '--quiet', '-m', 'fix: missing signoff');
      const unsigned = spawnSync(
        process.execPath,
        [join(ROOT, 'scripts/check-dco.mjs'), '--range', 'HEAD~1..HEAD'],
        { cwd: dir, encoding: 'utf8' },
      );
      expect(unsigned.status).toBe(1);
    } finally {
      rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    }
  });

  it('Issue #56: every GitHub Actions workflow pins actions by 40-char SHA, set permissions, persist-credentials: false, concurrency, timeout, and safe env interpolation', () => {
    // The two gates read the commits of a branch against main; the static analysis reads the code alone.
    const gates = ['.github/workflows/ci.yml', '.github/workflows/zero-leak-hygiene.yml'];
    const workflowFiles = [...gates, '.github/workflows/codeql.yml'];
    for (const rel of workflowFiles) {
      const yaml = readFileSync(join(ROOT, rel), 'utf8');
      const usesLines = [...yaml.matchAll(/^\s*-?\s*uses:\s*([^\s#]+)/gm)].map((m) => m[1]!);
      expect(usesLines.length, rel).toBeGreaterThanOrEqual(2);
      for (const ref of usesLines) {
        // An action may stand in a directory of its repository: github/codeql-action/init.
        expect(ref, `${rel} uses ${ref}`).toMatch(/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+(?:\/[A-Za-z0-9_.-]+)?@[0-9a-f]{40}$/);
      }
      expect(yaml, rel).toMatch(/permissions:\s*\n\s+contents:\s*read/);
      expect(yaml, rel).toContain('persist-credentials: false');
      expect(yaml, rel).toContain('concurrency:');
      expect(yaml, rel).toContain('${{ github.event_name }}');
      expect(yaml, rel).toMatch(/timeout-minutes:\s*\d+/);

      // No ${{ ... }} expression directly inside any `run:` block.
      const runBlocks = [...yaml.matchAll(/^\s*run:\s*\|?\n((?:[ \t]+.*\n?)*)/gm)];
      for (const match of runBlocks) {
        expect(match[1], `${rel} run block`).not.toContain('${{');
      }
    }
    for (const rel of gates) expect(readFileSync(join(ROOT, rel), 'utf8'), rel).toContain('origin/main..HEAD');

    const dependabot = readFileSync(join(ROOT, '.github/dependabot.yml'), 'utf8');
    expect(dependabot).toContain('package-ecosystem: github-actions');
  });

  it('AT-T84, Issue #175: CI audits the dependencies after the install, and CodeQL reads the code on every push, pull request and week', () => {
    const ci = readFileSync(join(ROOT, '.github/workflows/ci.yml'), 'utf8');
    // The audit reads the lock file as CI installed it, so it stands after the install.
    expect(ci.indexOf('npm audit --audit-level=high')).toBeGreaterThan(ci.indexOf('npm ci'));

    const codeql = readFileSync(join(ROOT, '.github/workflows/codeql.yml'), 'utf8');
    for (const step of ['init', 'autobuild', 'analyze']) {
      expect(codeql).toContain(`github/codeql-action/${step}@`);
    }
    expect(codeql).toContain('javascript-typescript');
    expect(codeql).toContain('security-events: write');
    for (const event of ['push:', 'pull_request:', 'schedule:']) {
      expect(codeql).toContain(event);
    }
  });

  it('Issue #57: evaluateBranchProtection fails when required checks, strict mode, PR, or no-force-push are missing and passes when configured', () => {
    const empty = evaluateBranchProtection({ protection: null, rulesets: [] });
    expect(empty.ok).toBe(false);
    expect(empty.missingChecks).toEqual(['build-test-hygiene', 'zero-leak-guard']);

    const partial = evaluateBranchProtection({
      protection: { allow_force_pushes: { enabled: false } },
      rulesets: [
        {
          enforcement: 'active',
          target: 'branch',
          conditions: { ref_name: { include: ['~DEFAULT_BRANCH'] } },
          rules: [
            {
              type: 'required_status_checks',
              parameters: {
                strict_required_status_checks_policy: false,
                required_status_checks: [{ context: 'build-test-hygiene' }],
              },
            },
          ],
        },
      ],
    });
    expect(partial.ok).toBe(false);
    expect(partial.missingChecks).toEqual(['zero-leak-guard']);
    expect(partial.strictRequired).toBe(false);

    const complete = evaluateBranchProtection({
      protection: { allow_force_pushes: { enabled: false } },
      rulesets: [
        {
          enforcement: 'active',
          target: 'branch',
          conditions: { ref_name: { include: ['~DEFAULT_BRANCH'] } },
          rules: [
            { type: 'non_fast_forward' },
            {
              type: 'required_status_checks',
              parameters: {
                strict_required_status_checks_policy: true,
                required_status_checks: [
                  { context: 'build-test-hygiene' },
                  { context: 'zero-leak-guard' },
                ],
              },
            },
          ],
        },
        {
          enforcement: 'active',
          target: 'branch',
          conditions: { ref_name: { include: ['~DEFAULT_BRANCH'] } },
          rules: [{ type: 'pull_request' }],
        },
      ],
    });
    expect(complete.ok).toBe(true);
    expect(complete.errors).toEqual([]);
  });
});
