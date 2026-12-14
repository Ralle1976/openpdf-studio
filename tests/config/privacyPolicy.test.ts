/**
 * The policy the page carries (§ *The content-security policy* of
 * `SECURITY.md`).
 *
 * The policy stands in the HTML of the page, so it travels with the bundle and
 * needs no header from the host. This test holds the rule the workbench wrote
 * for itself: scripts of its own origin alone, the WebAssembly of the engines
 * and no eval of scripts, no plugin, no base URL and no form that leaves the
 * page. The probe (`npm run privacy`) proves the same rule against the browser.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const HTML = readFileSync(join(ROOT, 'index.html'), 'utf8');

/** The value of the policy meta tag. */
function policy(): string {
  const tag = HTML.match(/<meta\s+http-equiv="Content-Security-Policy"\s+content="([^"]+)"/);
  expect(tag).not.toBeNull();
  return tag![1]!;
}

/** The directives of the policy, by name. */
function directives(): Map<string, string[]> {
  return new Map(
    policy()
      .split(';')
      .map((part) => {
        const [name, ...sources] = part.trim().split(/\s+/);
        return [name!, sources];
      }),
  );
}

describe('the content-security policy of the page', () => {
  it('names a policy in the head of the page', () => {
    expect(policy().length).toBeGreaterThan(0);
  });

  it('asks the resources of its own origin and lets no script off it', () => {
    const found = directives();
    expect(found.get('default-src')).toEqual(["'self'"]);
    expect(found.get('script-src')).toContain("'self'");
    expect(found.get('script-src')).not.toContain("'unsafe-eval'");
    expect(found.get('script-src')).not.toContain("'unsafe-inline'");
    expect(found.get('worker-src')).toEqual(["'self'"]);
  });

  it('allows the WebAssembly of the engines and no eval of scripts', () => {
    expect(directives().get('script-src')).toContain("'wasm-unsafe-eval'");
  });

  it('refuses plugins, a base URL and the submission of a form', () => {
    const found = directives();
    expect(found.get('object-src')).toEqual(["'none'"]);
    expect(found.get('base-uri')).toEqual(["'none'"]);
    expect(found.get('form-action')).toEqual(["'none'"]);
  });

  it('lets the requests of the work stay on the origin', () => {
    const connect = directives().get('connect-src') ?? [];
    expect(connect).toContain("'self'");
    // Beside the origin only the memory of the browser stands: no host.
    expect(connect.filter((source) => !['data:', 'blob:'].includes(source))).toEqual(["'self'"]);
  });
});
