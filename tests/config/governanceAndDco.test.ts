import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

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
});
