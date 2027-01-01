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

import {
  assertAssetCacheHeaders,
  assertHttpToHttpsRedirect,
  assertPageSecurityHeaders,
  assertWorkerSecurityHeaders,
  extractWorkerPaths,
} from '../../scripts/live-smoke.mjs';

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

  it('Issue #58: index.html sets Referrer-Policy and public/hilfe.html carries its own strict CSP', () => {
    expect(HTML).toMatch(/<meta\s+name="referrer"\s+content="no-referrer"/i);

    const hilfeHtml = readFileSync(join(ROOT, 'public', 'hilfe.html'), 'utf8');
    expect(hilfeHtml).toMatch(/<meta\s+name="referrer"\s+content="no-referrer"/i);
    const hilfeCspMatch = hilfeHtml.match(
      /<meta[\s\S]*?http-equiv="Content-Security-Policy"[\s\S]*?content="([^"]+)"/,
    );
    expect(hilfeCspMatch).not.toBeNull();
    const hilfePolicy = hilfeCspMatch![1]!;
    expect(hilfePolicy).toContain("default-src 'self'");
    expect(hilfePolicy).toContain("script-src 'self'");
    expect(hilfePolicy).toContain("object-src 'none'");
    expect(hilfePolicy).toContain("base-uri 'none'");
    expect(hilfePolicy).toContain("form-action 'none'");
    expect(hilfePolicy).not.toContain("'unsafe-inline'");
    expect(hilfePolicy).not.toContain("'unsafe-eval'");
    // Ensure hilfe.html contains no inline style, script, or event handler blocked by its strict CSP.
    expect(hilfeHtml).not.toMatch(/<style\b/i);
    expect(hilfeHtml).not.toMatch(/\sstyle\s*=/i);
    expect(hilfeHtml).not.toMatch(/<script(?![^>]*\bsrc=)[^>]*>/i);
    expect(hilfeHtml).not.toMatch(/\son[a-z]+\s*=/i);

    const hostDocs = readFileSync(join(ROOT, 'docs', 'HOST_SECURITY_HEADERS.md'), 'utf8');
    expect(hostDocs).toContain("frame-ancestors 'none'");
    expect(hostDocs).toContain("default-src 'none'; script-src 'self' 'wasm-unsafe-eval'");
  });

  it('Issue #58 and #150: live-smoke header assertions fail when any security header is missing and pass when present', () => {
    const validPageHeaders = {
      'strict-transport-security': 'max-age=31536000; includeSubDomains',
      'x-content-type-options': 'nosniff',
      'referrer-policy': 'no-referrer',
      'permissions-policy': 'camera=(), microphone=(), geolocation=()',
      'cross-origin-opener-policy': 'same-origin',
      'content-security-policy': "frame-ancestors 'none'; upgrade-insecure-requests",
      'cache-control': 'no-cache',
    };
    expect(() => assertPageSecurityHeaders(validPageHeaders, true)).not.toThrow();

    // Negative tests: removing any single required header must fail.
    for (const key of Object.keys(validPageHeaders)) {
      const broken = { ...validPageHeaders };
      delete broken[key as keyof typeof broken];
      expect(() => assertPageSecurityHeaders(broken, true), `missing ${key}`).toThrow();
    }

    const validWorkerHeaders = {
      'content-security-policy': "default-src 'none'; script-src 'self' 'wasm-unsafe-eval'",
      'x-content-type-options': 'nosniff',
    };
    expect(() => assertWorkerSecurityHeaders(validWorkerHeaders, 'worker')).not.toThrow();
    expect(() =>
      assertWorkerSecurityHeaders({ 'x-content-type-options': 'nosniff' }, 'worker'),
    ).toThrow();
    expect(() =>
      assertWorkerSecurityHeaders(
        { 'content-security-policy': "default-src 'none'; script-src 'self'", 'x-content-type-options': 'nosniff' },
        'worker',
      ),
    ).toThrow();

    expect(() =>
      assertAssetCacheHeaders({ 'cache-control': 'public, max-age=31536000, immutable' }),
    ).not.toThrow();
    expect(() => assertAssetCacheHeaders({ 'cache-control': 'no-cache' })).toThrow();

    expect(() =>
      assertHttpToHttpsRedirect(301, 'https://openpdf.ralle1976.cloud/', 'https://openpdf.ralle1976.cloud'),
    ).not.toThrow();
    expect(() =>
      assertHttpToHttpsRedirect(200, null, 'https://openpdf.ralle1976.cloud'),
    ).toThrow();

    expect(
      extractWorkerPaths('const w = new URL("assets/pdf.worker.min-Ab12Cd34.mjs", import.meta.url);'),
    ).toEqual(['assets/pdf.worker.min-Ab12Cd34.mjs']);
  });
});
