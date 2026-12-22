#!/usr/bin/env node
/**
 * scripts/live-smoke.mjs — the live target, asked whether it works.
 *
 * The preview of the workbench stands on a server of its own, and a bundle is
 * put there by hand. That a page answers says little: this script opens the
 * target the way a buyer does, opens a generated document in it, writes the
 * document back out and reads it, and asks what the page asked of the network.
 * Last it names the build the target carries beside the build this tree makes:
 * a target on an older tree is said to be stale, and not live.
 *
 * The script changes nothing on the target. It takes the address of the target
 * as its argument; `--expect-this-build` makes a target that carries another
 * build fail the run — the check for after a bundle was put there.
 */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { chromium } from 'playwright';
import { build } from 'vite';

import { Report, bytesOf, downloadFrom, pagesOf } from './buyer-veto/harness.mjs';
import { SILENT } from './visual-proof/pictures.mjs';
import { sampleDocument } from './visual-proof/sample-document.mjs';

/** The bundles a page names, read out of the text of its HTML. */
function bundlesOf(html) {
  return [...html.matchAll(/assets\/[A-Za-z0-9._-]+\.js\b/g)].map((match) => match[0]);
}

/** The entry bundle among the bundles of a page or of a build. */
function entryOf(bundles) {
  return bundles.find((name) => name.includes('/index-')) ?? 'no entry bundle';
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
  const address = new URL(argument).href;
  const report = new Report();
  const sample = await sampleDocument();
  const pages = await pagesOf(sample);

  let carried = [];
  let canonical = '';
  await report.check('the target answers with the page of the workbench', async () => {
    const response = await fetch(address);
    if (!response.ok) throw new Error(`the target answers ${response.status}.`);
    const html = await response.text();
    carried = bundlesOf(html);
    if (entryOf(carried) === 'no entry bundle') {
      throw new Error('the page names no bundle of the workbench.');
    }
    canonical = html.match(/<link\s+rel="canonical"\s+href="([^"]+)"/)?.[1] ?? '';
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

await main();
