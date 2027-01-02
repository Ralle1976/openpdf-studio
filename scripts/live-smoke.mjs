#!/usr/bin/env node
/**
 * scripts/live-smoke.mjs — the live target, asked whether it works.
 *
 * The preview of the workbench stands on a server of its own, and a bundle is
 * put there by hand. That a page answers says little: this script opens the
 * target the way a buyer does, checks its live HTTP security headers (HSTS,
 * nosniff, referrer policy, clickjacking CSP, worker CSP on both workers,
 * caching and HTTP->HTTPS redirect), opens a generated document in it, writes
 * the document back out and reads it, asks what the page asked of the
 * network, and asks for every video of the academy as a player would. Last it
 * names the build the target carries beside the build this tree makes: a
 * target on an older tree is said to be stale, and not live.
 *
 * The script changes nothing on the target (GET and HEAD only). It takes the
 * address of the target as its argument; `--expect-this-build` makes a target
 * that carries another build fail the run — the check for after a bundle was
 * put there.
 */
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

import { chromium } from 'playwright';
import { build } from 'vite';

import { Report, bytesOf, downloadFrom, pagesOf } from './buyer-veto/harness.mjs';
import { SILENT } from './visual-proof/pictures.mjs';
import { sampleDocument } from './visual-proof/sample-document.mjs';

/** The bundles a page names, read out of the text of its HTML. */
export function bundlesOf(html) {
  return [...html.matchAll(/assets\/[A-Za-z0-9._-]+\.js\b/g)].map((match) => match[0]);
}

/** The entry bundle among the bundles of a page or of a build. */
export function entryOf(bundles) {
  return bundles.find((name) => name.includes('/index-')) ?? 'no entry bundle';
}

/** Extracts the hashed pdf.js worker asset path from the entry bundle text. */
export function extractReaderWorkerPath(bundleJs) {
  const match = bundleJs.match(/assets\/pdf\.worker[^"'\s`)]+\.m?js/);
  return match ? match[0] : null;
}

/** The files of the videos the manifest names, each in both of its containers. */
export function videosOf(manifest) {
  const plain = /^[A-Za-z0-9_-]+$/;
  return (manifest.videos ?? []).flatMap((video) => {
    if (!plain.test(video?.id ?? '') || !plain.test(video?.slug ?? '')) return [];
    return ['webm', 'mp4'].map((type) => `videos/${video.id}-${video.slug}.${type}`);
  });
}

/**
 * Asserts that a video of the academy is served as a video with a body of its own.
 */
export function assertVideoServed(name, status, contentType, contentLength) {
  if (status !== 200) throw new Error(`${name} answered ${status}.`);
  const type = (contentType ?? '').split(';')[0].trim().toLowerCase();
  if (!type.startsWith('video/')) {
    throw new Error(`${name} is served as ${contentType ?? 'no content type'}, not as a video.`);
  }
  const length = Number(contentLength);
  if (contentLength === null || !Number.isFinite(length) || length <= 0) {
    throw new Error(`${name} is answered with Content-Length ${contentLength ?? 'none'}.`);
  }
}

/**
 * Finds the hashed asset that carries the reader worker among the bundles of a
 * page or of a build, and holds the caching of every bundle it reads.
 *
 * The reader worker URL is emitted by pdf.js into its own chunk, which is
 * not necessarily the entry bundle, so the bundles are read until one names it.
 */
export async function readerWorkerPathOf(bundles, open) {
  for (const name of bundles) {
    const response = await open(name);
    if (!response.ok) throw new Error(`${name} answered ${response.status}.`);
    assertAssetCacheHeaders(response.headers);
    const found = extractReaderWorkerPath(await response.text());
    if (found) return found;
  }
  throw new Error('could not locate hashed pdf.worker asset path in any bundle.');
}

function getHeader(headers, name) {
  if (typeof headers?.get === 'function') return headers.get(name);
  const target = name.toLowerCase();
  for (const [k, v] of Object.entries(headers ?? {})) {
    if (k.toLowerCase() === target) return String(v);
  }
  return null;
}

/**
 * Asserts the host-level security headers on the root HTML document.
 */
export function assertPageSecurityHeaders(headers, isHttps) {
  const missing = [];
  if (isHttps) {
    const hsts = getHeader(headers, 'strict-transport-security') ?? '';
    const maxAge = Number(hsts.match(/max-age=(\d+)/i)?.[1] ?? 0);
    if (!hsts || maxAge < 31_536_000) {
      missing.push('Strict-Transport-Security (max-age >= 31536000)');
    }
  }
  const nosniff = (getHeader(headers, 'x-content-type-options') ?? '').trim().toLowerCase();
  if (nosniff !== 'nosniff') {
    missing.push('X-Content-Type-Options: nosniff');
  }
  const referrer = (getHeader(headers, 'referrer-policy') ?? '').trim();
  if (!referrer) {
    missing.push('Referrer-Policy');
  }
  const csp = getHeader(headers, 'content-security-policy') ?? '';
  if (!/frame-ancestors\s+'none'/i.test(csp)) {
    missing.push("Content-Security-Policy containing frame-ancestors 'none'");
  }
  const cache = (getHeader(headers, 'cache-control') ?? '').toLowerCase();
  if (!cache || (!cache.includes('no-cache') && !cache.includes('no-store') && !cache.includes('max-age=0'))) {
    missing.push('Cache-Control preventing stale HTML (no-cache / no-store / max-age=0)');
  }
  if (missing.length > 0) {
    throw new Error(`Page header check failed: missing/invalid ${missing.join('; ')}.`);
  }
}

/**
 * Asserts the host-level CSP and nosniff headers on a worker script response.
 */
export function assertWorkerSecurityHeaders(headers, label) {
  const missing = [];
  const csp = getHeader(headers, 'content-security-policy') ?? '';
  if (!/default-src\s+'none'/i.test(csp)) {
    missing.push("Content-Security-Policy containing default-src 'none'");
  }
  if (!/script-src[^;]*'self'/i.test(csp) || !/script-src[^;]*'wasm-unsafe-eval'/i.test(csp)) {
    missing.push("Content-Security-Policy containing script-src 'self' 'wasm-unsafe-eval'");
  }
  const nosniff = (getHeader(headers, 'x-content-type-options') ?? '').trim().toLowerCase();
  if (nosniff !== 'nosniff') {
    missing.push('X-Content-Type-Options: nosniff');
  }
  if (missing.length > 0) {
    throw new Error(`Worker header check failed (${label}): missing/invalid ${missing.join('; ')}.`);
  }
}

/**
 * Asserts that hashed static assets under `/assets/` are served with long-lived caching.
 */
export function assertAssetCacheHeaders(headers) {
  const cache = (getHeader(headers, 'cache-control') ?? '').toLowerCase();
  const maxAge = Number(cache.match(/max-age=(\d+)/)?.[1] ?? 0);
  if (!cache || (!cache.includes('immutable') && maxAge < 86_400)) {
    throw new Error(`Asset Cache-Control is too short or missing: "${cache || 'none'}".`);
  }
}

/** Where the tree keeps the files of the OCR, which the build copies as they are. */
const OCR_ASSETS = fileURLToPath(new URL('../public/ocr', import.meta.url));

/**
 * The files of the OCR engine and of its languages, named as the page asks
 * for them. Their names carry no hash, so a new build changes them under the
 * same name. A notice among them is documentation, not a file the page asks for.
 */
export async function ocrAssetsOf(root = OCR_ASSETS) {
  const entries = await readdir(root, { recursive: true, withFileTypes: true });
  return entries
    .filter((entry) => entry.isFile() && !entry.name.endsWith('.md'))
    .map((entry) => `ocr/${relative(root, join(entry.parentPath, entry.name)).split(sep).join('/')}`)
    .sort();
}

/**
 * Asserts that a file whose name carries no hash is held to a day of caching
 * at most, and never as immutable: a browser that kept it for longer would
 * run an engine of an older build against the page of a newer one.
 */
export function assertRevalidatedCacheHeaders(name, headers) {
  const cache = (getHeader(headers, 'cache-control') ?? '').trim().toLowerCase();
  if (cache.includes('immutable')) {
    throw new Error(`${name} answered "${cache}". A file whose name carries no hash is never immutable.`);
  }
  const maxAge = Number(cache.match(/max-age="?(\d+)"?/)?.[1] ?? NaN);
  const dayAtMost = cache.includes('no-cache') || cache.includes('no-store') || maxAge <= 86_400;
  if (!dayAtMost) {
    throw new Error(`${name} answered "${cache || 'none'}". The document lets it be cached for a day at most.`);
  }
}

/**
 * Asserts that the Server header names no version: a version tells a reader which flaws to try.
 */
export function assertNoServerVersion(headers) {
  const server = (getHeader(headers, 'server') ?? '').trim();
  if (/\d+\.\d+/.test(server)) {
    throw new Error(`Server header names a version: "${server}".`);
  }
}

/**
 * Asserts that an HTTP request to the target host redirects to HTTPS.
 */
export function assertHttpToHttpsRedirect(status, location, expectedOrigin) {
  if (![301, 302, 307, 308].includes(status)) {
    throw new Error(`HTTP request answered ${status}, expected a redirect to HTTPS.`);
  }
  if (!location || !location.startsWith('https://')) {
    throw new Error(`HTTP redirect Location "${location ?? 'none'}" does not point to https://.`);
  }
  if (expectedOrigin && new URL(location).origin !== expectedOrigin) {
    throw new Error(`HTTP redirect points to ${new URL(location).origin}, expected ${expectedOrigin}.`);
  }
}

/** The bundles this tree builds, learned of the build itself and written nowhere. */
async function builtBundles() {
  const outDir = mkdtempSync(join(tmpdir(), 'openpdf-build-'));
  try {
    const result = await build({ logLevel: 'silent', build: { write: false, outDir } });
    const outputs = Array.isArray(result) ? result : [result];
    return outputs
      .flatMap((output) => ('output' in output ? output.output : []))
      .filter((chunk) => 'fileName' in chunk && chunk.fileName.endsWith('.js'))
      .map((chunk) => chunk.fileName);
  } finally {
    rmSync(outDir, { recursive: true, force: true });
  }
}

async function main() {
  const argument = process.argv[2];
  if (!argument || argument.startsWith('-')) {
    console.error('Usage: node scripts/live-smoke.mjs <address of the target> [--expect-this-build]');
    process.exitCode = 2;
    return;
  }
  const targetUrl = new URL(argument);
  const address = targetUrl.href;
  const isHttps = targetUrl.protocol === 'https:';
  const report = new Report();
  const sample = await sampleDocument();
  const pages = await pagesOf(sample);

  let carried = [];
  let canonical = '';
  let rootHeaders = null;
  await report.check('the target answers with the page of the workbench', async () => {
    const response = await fetch(address);
    if (!response.ok) throw new Error(`the target answers ${response.status}.`);
    rootHeaders = response.headers;
    const html = await response.text();
    carried = bundlesOf(html);
    if (entryOf(carried) === 'no entry bundle') {
      throw new Error('the page names no bundle of the workbench.');
    }
    canonical = html.match(/<link\s+rel="canonical"\s+href="([^"]+)"/)?.[1] ?? '';
  });

  await report.check('root page carries HSTS, nosniff, referrer, clickjacking CSP and HTML cache headers', async () => {
    if (!rootHeaders) throw new Error('no root response headers captured.');
    assertPageSecurityHeaders(rootHeaders, isHttps);
    assertNoServerVersion(rootHeaders);
  });

  if (isHttps) {
    await report.check('HTTP redirects to HTTPS', async () => {
      const httpUrl = new URL(address);
      httpUrl.protocol = 'http:';
      const response = await fetch(httpUrl, { method: 'HEAD', redirect: 'manual' });
      assertHttpToHttpsRedirect(response.status, response.headers.get('location'), targetUrl.origin);
    });
  }

  let readerWorkerPath = null;
  await report.check('some hashed asset carries long-lived Cache-Control and names the reader worker', async () => {
    readerWorkerPath = await readerWorkerPathOf(carried, (name) => fetch(new URL(name, address)));
  });

  await report.check('OCR worker script carries strict worker CSP and nosniff', async () => {
    const response = await fetch(new URL('ocr/engine/worker.min.js', address), { method: 'HEAD' });
    if (!response.ok) throw new Error(`ocr/engine/worker.min.js answered ${response.status}.`);
    assertWorkerSecurityHeaders(response.headers, 'ocr/engine/worker.min.js');
  });

  await report.check('the files of the OCR engine and of its languages are cached for a day at most', async () => {
    for (const name of await ocrAssetsOf()) {
      const response = await fetch(new URL(name, address), { method: 'HEAD' });
      if (!response.ok) throw new Error(`${name} answered ${response.status}.`);
      assertRevalidatedCacheHeaders(name, response.headers);
    }
  });

  await report.check('PDF reader worker script carries strict worker CSP and nosniff', async () => {
    if (!readerWorkerPath) throw new Error('reader worker path was not discovered.');
    const response = await fetch(new URL(readerWorkerPath, address), { method: 'HEAD' });
    if (!response.ok) throw new Error(`${readerWorkerPath} answered ${response.status}.`);
    assertWorkerSecurityHeaders(response.headers, readerWorkerPath);
  });

  // The origin the page says it stands on. The files for the crawlers name that
  // origin and not the address of the target, which may be a mirror.
  const canonicalOrigin = () => {
    if (!canonical) throw new Error('the page names no canonical address.');
    return new URL(canonical).origin;
  };
  /** A file beside the page as a crawler reads it: answered, and of its own type. */
  async function fileBeside(name, type) {
    const response = await fetch(new URL(name, address));
    if (!response.ok) throw new Error(`the target answers ${response.status}.`);
    const answered = response.headers.get('content-type') ?? 'no content type';
    if (!answered.includes(type)) throw new Error(`the target answers ${answered}, not ${type}.`);
    return response.text();
  }

  // A server that falls back to the page for every path answers these two with
  // the page as well, and a crawler reads the workbench as a text file.
  await report.check('robots.txt is a text file of its own and names the sitemap', async () => {
    const text = await fileBeside('robots.txt', 'text/plain');
    const named = [...text.matchAll(/^Sitemap:\s*(\S+)/gm)].map((match) => match[1]);
    if (named.length === 0) throw new Error('the file names no sitemap.');
    const origin = new URL(named[0], address).origin;
    if (origin !== canonicalOrigin()) {
      throw new Error(`the file names the sitemap on ${origin}, the page stands on ${canonicalOrigin()}.`);
    }
  });
  await report.check('sitemap.xml is an XML file of its own and names the pages of the target', async () => {
    const text = await fileBeside('sitemap.xml', 'xml');
    const locs = [...text.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => match[1]);
    if (!text.includes('<urlset') || locs.length === 0) throw new Error('the file names no page.');
    const origins = new Set(locs.map((loc) => new URL(loc, address).origin));
    if (origins.size !== 1) throw new Error(`the file names pages of ${origins.size} origins.`);
    const [origin] = origins;
    if (origin !== canonicalOrigin()) {
      throw new Error(`the file names pages on ${origin}, the page stands on ${canonicalOrigin()}.`);
    }
  });

  // The videos are put on the target by hand, apart from the bundle. A server
  // that falls back to the page answers the page for a missing one, and the
  // academy then shows the workbench where a walkthrough should be.
  await report.check('every video of the academy is served as a video, in both of its containers', async () => {
    const manifest = JSON.parse(readFileSync(new URL('../docs/help-manifest.json', import.meta.url), 'utf8'));
    const names = videosOf(manifest);
    if (names.length === 0) throw new Error('the manifest names no video.');
    const failed = [];
    for (const name of names) {
      const response = await fetch(new URL(name, address), { method: 'HEAD' });
      try {
        assertVideoServed(name, response.status, response.headers.get('content-type'), response.headers.get('content-length'));
      } catch (error) {
        failed.push(error.message);
      }
    }
    if (failed.length > 0) throw new Error(failed.join(' '));
  });

  const browser = await chromium.launch({ headless: true, args: [...SILENT] });
  const context = await browser.newContext({ locale: 'en-US', viewport: { width: 1440, height: 900 } });
  try {
    const asked = [];
    const faults = [];
    context.on('request', (request) => asked.push(request.url()));
    context.on('response', (response) => {
      if (response.status() >= 400) faults.push(`${response.status()} from ${response.url()}`);
    });
    context.on('requestfailed', (request) => faults.push(`no answer from ${request.url()}`));
    const page = await context.newPage();
    page.on('pageerror', (error) => faults.push(error.message));
    page.on('console', (message) => {
      if (message.type() === 'error') faults.push(message.text());
    });

    await page.goto(address, { waitUntil: 'networkidle' });
    await report.check('the first screen stands, and the browser reports no fault', async () => {
      await page.locator('.toolbar input[type="file"]').waitFor({ timeout: 15000 });
      if (faults.length > 0) throw new Error(faults.join('; '));
    });
    await report.check('a document opens in the workbench', async () => {
      await page.setInputFiles('.toolbar input[type="file"]', {
        name: 'quarterly-report.pdf',
        mimeType: 'application/pdf',
        buffer: sample,
      });
      await page.waitForSelector('.sheet__canvas');
    });
    await report.check('the document is written back out, with every page', async () => {
      const download = await downloadFrom(page, () =>
        page.getByRole('button', { name: 'Export document' }).click(),
      );
      const written = await pagesOf(await bytesOf(download));
      if (written !== pages) {
        throw new Error(`the file holds ${written} page(s), the document ${pages}.`);
      }
    });
    await report.check('the page asks the network for nothing outside its own origin', async () => {
      const origin = new URL(page.url()).origin;
      const outside = asked.filter((url) => !url.startsWith('data:') && new URL(url).origin !== origin);
      if (outside.length > 0) throw new Error(`the page asked ${outside.join(', ')}.`);
    });
  } finally {
    await context.close();
    await browser.close();
  }

  const made = await builtBundles();
  const current = entryOf(carried) === entryOf(made);
  console.log('');
  console.log(`the target carries ${entryOf(carried)}; this tree builds ${entryOf(made)}.`);
  console.log(current ? 'the target carries the build of this tree.' : 'the target is stale against this tree.');

  console.log('');
  console.log(`${report.checks.length - report.red.length} of ${report.checks.length} checks are green.`);
  if (report.red.length > 0 || (!current && process.argv.includes('--expect-this-build'))) {
    for (const check of report.red) {
      console.log(`FAILED  ${check.name}`);
      console.log(`        ${check.cause instanceof Error ? check.cause.message : String(check.cause)}`);
    }
    process.exitCode = 1;
  }
}

if (process.argv[1]?.replace(/\\/g, '/').endsWith('live-smoke.mjs')) {
  await main();
}
