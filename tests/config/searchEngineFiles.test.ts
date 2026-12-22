// @vitest-environment jsdom
/**
 * The files a crawler reads before it reads the page.
 *
 * `public/robots.txt` and `public/sitemap.xml` travel with the bundle, and the
 * page says in its own head where it stands: the canonical address, the tags
 * of the Open Graph and a block of JSON-LD. This test holds them to one
 * address — the one `docs/help-manifest.json` names as the live app — so a
 * sitemap cannot point at a host the page does not claim.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import manifest from '../../docs/help-manifest.json';
import pkg from '../../package.json';

// The suite runs at the root of the repository; the files stand beside it.
const ROOT = process.cwd();
const read = (path: string) => readFileSync(join(ROOT, path), 'utf8');

/** The content of a meta tag of a page, by its name or its property. */
function meta(html: string, key: string): string | undefined {
  return html.match(new RegExp(`<meta\\s+(?:name|property)="${key}"\\s+content="([^"]+)"`))?.[1];
}

/** The address of the page that the page itself declares canonical. */
function canonicalOf(html: string): string {
  const canonical = html.match(/<link\s+rel="canonical"\s+href="([^"]+)"/)?.[1];
  expect(canonical).toBeTruthy();
  return canonical!;
}

const html = read('index.html');
const canonical = canonicalOf(html);
const origin = new URL(canonical).origin;
const author = manifest.authorUrl;

describe('the files a crawler reads', () => {
  it('AT-H18 the page says where it stands, in the canonical address and the tags of the Open Graph', () => {
    expect(canonical).toBe(`${manifest.liveUrl}/`);
    expect(meta(html, 'og:url')).toBe(canonical);
    expect(meta(html, 'og:type')).toBe('website');
    expect(meta(html, 'og:site_name')).toBe('OpenPDF Studio');
    expect(meta(html, 'og:title')).toContain('OpenPDF Studio');
    expect(meta(html, 'og:description')).toBe(meta(html, 'description'));
    expect(meta(html, 'og:description')?.length).toBeGreaterThan(50);
  });

  it('AT-H18 the page describes itself as a free software application with a public source', () => {
    const block = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
    expect(block).not.toBeNull();
    const schema = JSON.parse(block![1]!) as Record<string, any>;

    expect(schema['@context']).toBe('https://schema.org');
    expect(schema['@type']).toBe('SoftwareApplication');
    expect(schema.url).toBe(canonical);
    expect(schema.description).toBe(meta(html, 'description'));
    expect(schema.isAccessibleForFree).toBe(true);
    expect(schema.offers.price).toBe('0');
    expect(pkg.license).toBe('MIT');
    // The manifest feeds the links of the workbench; the package is the address GitHub knows.
    expect(schema.codeRepository).toBe(manifest.repoUrl);
    expect(manifest.repoUrl).toBe(pkg.repository.url.replace(/\.git$/, ''));
    expect(author).toBe(`https://github.com/${pkg.author}`);
    expect(schema.author).toEqual({ '@type': 'Person', name: pkg.author, url: author });
    // Only a feature the page can show is named, and each in the language of the page.
    expect(schema.featureList.length).toBeGreaterThan(5);
    expect(schema.inLanguage).toEqual(['en', 'de']);
  });

  it('AT-H18 a reader without script still learns what the page is and where its source stands', () => {
    const noscript = html.match(/<noscript>([\s\S]*?)<\/noscript>/)?.[1] ?? '';
    expect(noscript).toContain('OpenPDF Studio');

    for (const address of [`${manifest.liveUrl}/hilfe.html`, manifest.repoUrl, author]) {
      expect(noscript).toContain(`href="${address}"`);
    }
    // The notice stands before the root of the workbench and names its own style:
    // the style sheet of the bundle arrives without script as well, and the
    // empty root would else fill the first screen above the notice.
    const body = html.slice(html.indexOf('<body>'));
    expect(body.indexOf('<noscript>')).toBeLessThan(body.indexOf('<div id="root">'));
    expect(html).toMatch(/<style>[\s\S]*?#root:empty\s*\{[\s\S]*?\.noscript\s*\{/);
    expect(noscript).toMatch(/class="noscript"/);
  });

  it('AT-H18 robots.txt lets every crawler in and names the sitemap on the canonical origin', () => {
    const lines = read('public/robots.txt').split(/\r?\n/);

    expect(lines).toContain('User-agent: *');
    expect(lines).toContain('Allow: /');
    expect(lines).toContain(`Sitemap: ${origin}/sitemap.xml`);
  });

  it('AT-H18 sitemap.xml is well formed and names the page and its help on the canonical origin', () => {
    const parsed = new DOMParser().parseFromString(read('public/sitemap.xml'), 'application/xml');

    expect(parsed.querySelector('parsererror')).toBeNull();
    expect(parsed.documentElement.namespaceURI).toBe('http://www.sitemaps.org/schemas/sitemap/0.9');
    expect([...parsed.querySelectorAll('loc')].map((loc) => loc.textContent)).toEqual([
      `${origin}/`,
      `${origin}/hilfe.html`,
    ]);
  });

  it('AT-H18 the online help page says where it stands and names the source and the author', () => {
    const help = read('public/hilfe.html');

    expect(canonicalOf(help)).toBe(`${origin}/hilfe.html`);
    expect(meta(help, 'og:url')).toBe(`${origin}/hilfe.html`);
    expect(meta(help, 'og:title')).toBe(help.match(/<title>([^<]+)<\/title>/)?.[1]);
    for (const address of [manifest.wikiUrl, manifest.repoUrl, author]) {
      expect(help).toContain(`href="${address}" target="_blank" rel="noopener noreferrer"`);
    }
  });
});
