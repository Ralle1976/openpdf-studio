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
});
