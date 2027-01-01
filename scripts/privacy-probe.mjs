#!/usr/bin/env node
/**
 * scripts/privacy-probe.mjs — the defensive probe of the local promise.
 *
 * The workbench promises to work without a server: a document is opened,
 * marked up and written out entirely in the browser, and nothing of it leaves
 * the machine (§1 of the wall, §2.13 of the keeping). The suite proves the
 * state layer against stand-ins for the storage; this probe drives the built
 * bundle and holds the promise against the browser itself:
 *
 * - every request the page makes stays on the origin the page came from,
 *   across the opening of a document, the keeping of its work, the export of
 *   a sealed file and the unlock of that file at the next start — and across
 *   the export of a page that is written as its picture, whose proof asks the
 *   origin for the engine that reads the picture and for its language data
 *   (§8, AT-V05) — and no WebSocket opens, no service worker registers, no
 *   beacon is sent;
 * - a first visitor who never throws the switch leaves nothing in the
 *   browser: no entry of the local storage — not for a language the visitor
 *   chose —, no record and no database of the indexed store, after a proof
 *   run as after any other work;
 * - the word that opens a sealed file stands in no store — not in the
 *   entries of the local storage and in no record of the kept database,
 *   whose blobs and bytes are read as text for the search (§2.13);
 * - the way out of everything empties the browser to the state of a first
 *   visitor, over a reload.
 *
 * The probe builds the bundle of the tree, serves it on a port of its own and
 * changes nothing in the repository. It is a defensive instrument: it reads
 * its own page only, and asks no host but the one it started. The reading of
 * the registers of the browser stands in `privacy-probe/registers.mjs`, and
 * the walk of the proof of a picture in `privacy-probe/proof-run.mjs`.
 */
import { spawn } from 'node:child_process';

import { chromium } from 'playwright';

import { Report } from './buyer-veto/harness.mjs';
import { checkKeptProof, checkProofRun, scannedDocument } from './privacy-probe/proof-run.mjs';
import { browserState, dumpStorage, PREFERENCES, watchBeacons, watchNetwork } from './privacy-probe/registers.mjs';
import { DETERMINISTIC, SILENT } from './visual-proof/pictures.mjs';
import { freePort, waitForServer } from './visual-proof/server.mjs';
import { sampleDocument } from './visual-proof/sample-document.mjs';
import { sealExport } from './visual-proof/steps.mjs';

const SWITCH = 'Keep unsaved work in this browser';
const SEAL = 'hand-of-the-probe';
const SEALED_NAME = 'sealed-report.pdf';

async function main() {
  const PORT = await freePort();
  const base = `http://localhost:${PORT}/`;
  const network = { base, offOrigin: [], sockets: [], beacons: [], requests: [] };

  const build = spawn(
    process.execPath,
    ['node_modules/vite/bin/vite.js', 'build'],
    { cwd: process.cwd(), stdio: 'inherit' },
  );
  await new Promise((resolve, reject) => {
    build.on('exit', (code) =>
      code === 0 ? resolve(undefined) : reject(new Error(`The bundle was not built (exit ${code}).`)),
    );
    build.on('error', reject);
  });

  const preview = spawn(
    process.execPath,
    [
      'node_modules/vite/bin/vite.js',
      'preview',
      '--port',
      String(PORT),
      '--strictPort',
      '--bypass-lock',
    ],
    { cwd: process.cwd(), stdio: 'ignore' },
  );

  const report = new Report();
  let browser;
  try {
    await waitForServer(base, preview);
    browser = await chromium.launch({
      headless: true,
      args: ['--disable-partial-raster', ...DETERMINISTIC, ...SILENT],
    });
    const sample = await sampleDocument();

    // The first visitor, before anything of the keeping was thrown on: the
    // browser holds nothing of theirs after a document came and went.
    const fresh = await browser.newContext({ locale: 'en-US', viewport: { width: 1440, height: 900 } });
    await watchBeacons(fresh, network);
    const visitor = await fresh.newPage();
    watchNetwork(visitor, network);
    await visitor.goto(base, { waitUntil: 'networkidle' });

    await report.check('a first visitor who opens a document and signs leaves nothing of the work in the browser', async () => {
      await visitor.setInputFiles('.toolbar input[type="file"]', {
        name: 'report.pdf',
        mimeType: 'application/pdf',
        buffer: sample,
      });
      await visitor.waitForSelector('.sheet__canvas');
      await visitor.getByRole('button', { name: 'Rotate page clockwise' }).click();
      // Place a typed signature while Keeping is OFF — must never persist to localStorage or IDB.
      await visitor.getByRole('tab', { name: 'Fill & Sign' }).click();
      await visitor.getByRole('button', { name: 'Signature (draw or type)' }).first().click();
      await visitor.waitForSelector('.sigdialog');
      await visitor.getByRole('button', { name: 'Type', exact: true }).click();
      await visitor.getByLabel('Typed signature').fill('Dr. Privacy Probe');
      await visitor.getByRole('button', { name: 'Place the signature' }).click();
      // The language is chosen too: while the keeping is off the choice holds
      // for the tab, and no entry of it stands in the storage.
      await visitor.getByRole('button', { name: 'German' }).click();
      await visitor.getByRole('button', { name: 'Dokument öffnen' }).first().waitFor();
      await visitor.close();
      const back = await fresh.newPage();
      watchNetwork(back, network);
      await back.goto(base, { waitUntil: 'networkidle' });
      const state = await browserState(back);
      // A first visitor stores nothing, not even a preference: the switch was
      // never thrown on and no kept work exists.
      const entries = Object.keys(state.entries);
      if (entries.length > 0) {
        throw new Error(`the local storage holds ${JSON.stringify(entries)} for a first visitor.`);
      }
      if (state.records !== 0) throw new Error(`${state.records} record(s) of the work stand in the indexed store.`);
      if (state.databases.length > 0) {
        throw new Error(`the indexed store holds ${JSON.stringify(state.databases)} for a first visitor.`);
      }
      // The next visit speaks the language of the browser again: the choice was not kept.
      await back.getByRole('button', { name: 'Open document' }).first().waitFor();
      if ((await back.getByRole('button', { name: 'Dokument öffnen' }).count()) !== 0) {
        throw new Error('the next visit speaks the language the first visitor chose: the choice was kept.');
      }
      if (state.workers !== 0) throw new Error(`${state.workers} service worker(s) registered.`);
    });
    await fresh.close();

    // The walk of the word: the keeping is thrown on, an export is sealed
    // through the panel, the sealed file is opened with its word, a page is
    // turned on it, and the next start asks for the word again.
    const context = await browser.newContext({ locale: 'en-US', viewport: { width: 1440, height: 900 } });
    await watchBeacons(context, network);
    const page = await context.newPage();
    watchNetwork(page, network);
    await page.goto(base, { waitUntil: 'networkidle' });
    await page.getByRole('switch', { name: SWITCH }).click();
    const sealedBytes = await sealExport(page, 'report.pdf', sample, SEAL);

    await page.setInputFiles('.toolbar input[type="file"]', {
      name: SEALED_NAME,
      mimeType: 'application/pdf',
      buffer: sealedBytes,
    });
    await page.waitForSelector('.dialog');
    await page.locator('#password-value').fill(SEAL);
    await page.getByRole('button', { name: 'Open the file' }).click();
    await page.waitForSelector('.sheet__canvas');
    await page.getByRole('button', { name: 'Rotate page clockwise' }).click();
    await page.locator('[data-testid="kept-indicator"]').waitFor();
    await page.waitForTimeout(800);
    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForSelector('.dialog');
    await page.getByRole('button', { name: 'Close dialog' }).click();
    await page.waitForSelector('[data-testid="kept-notice"]');

    await report.check('the word of a sealed file stands in no store of the browser', async () => {
      const { local, records } = await dumpStorage(page);
      const everywhere = Object.entries(local).map(([key, value]) => `${key}: ${value}`).concat(records);
      const hit = everywhere.find((text) => text.includes(SEAL));
      if (hit) throw new Error(`the word stands in a store: ${hit.slice(0, 160)}`);
      const kept = records.filter((text) => text.includes(SEALED_NAME));
      if (kept.length === 0) throw new Error('the probe never reached the kept work: no record names the sealed file.');
    });

    // The word opens the file, and the way out of everything empties the
    // browser — on the page of this context, whose registers are measured.
    await page.getByRole('button', { name: 'Enter password' }).click();
    await page.waitForSelector('.dialog');
    await page.locator('#password-value').fill(SEAL);
    await page.getByRole('button', { name: 'Open the file' }).click();
    await page.waitForSelector('.sheet__canvas');

    const questions = [];
    page.on('dialog', (dialog) => {
      questions.push(dialog.message());
      void dialog.accept();
    });
    await page.getByRole('button', { name: 'Close everything and clear this browser' }).click();
    await page.waitForSelector('[data-testid="empty-state"]');
    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForSelector('[data-testid="empty-state"]');

    await report.check('the way out of everything leaves nothing of the work, over a reload', async () => {
      const asked = questions.filter((message) => message.includes('throw away what is kept in this browser'));
      if (asked.length !== 1) throw new Error(`the clear-out asked ${asked.length} time(s): ${JSON.stringify(questions)}.`);
      const state = await browserState(page);
      const entries = Object.keys(state.entries).filter((key) => !PREFERENCES.includes(key));
      if (entries.length > 0) {
        throw new Error(`the local storage holds ${JSON.stringify(entries)} after the clear.`);
      }
      if (state.records !== 0) throw new Error(`${state.records} record(s) of the work stayed in the indexed store.`);
    });

    await report.check('the policy of the page refuses a request that leaves its origin', async () => {
      // The address the attempt asks is a port of the machine the probe
      // stands on: whether the policy holds or not, nothing leaves it.
      const violated = await page.evaluate(async () => {
        const hit = new Promise((resolve) => {
          window.addEventListener('securitypolicyviolation', resolve, { once: true });
        });
        try {
          await fetch('http://127.0.0.1:9/', { mode: 'no-cors', signal: AbortSignal.timeout(1500) });
        } catch {
          // The refusal of the policy or of the socket — the page stays either way.
        }
        const report = await Promise.race([hit, new Promise((resolve) => setTimeout(() => resolve(null), 2000))]);
        return report ? `${report.violatedDirective}: ${report.blockedURI}` : null;
      });
      if (!violated) throw new Error('no violation was reported: the policy did not refuse the request.');
      if (!violated.startsWith('connect-src')) throw new Error(`the violation reads "${violated}".`);
    });

    // The proof of a picture: the one export that asks its origin for
    // something after the bundle is loaded, and the one that could keep a
    // cache of its own. Its requests stand in the same registers as the rest
    // of the walk, so the check below holds them too.
    const scan = await scannedDocument(browser);
    await checkProofRun(report, { browser, base, network, scan });
    await checkKeptProof(report, { browser, base, network, scan });

    await report.check('the page asked the network for nothing outside its own origin', async () => {
      if (network.offOrigin.length > 0) {
        throw new Error(`${network.offOrigin.length} request(s) left the origin: ${network.offOrigin[0]}`);
      }
      if (network.sockets.length > 0) throw new Error(`a WebSocket opened: ${network.sockets[0]}`);
      if (network.beacons.length > 0) throw new Error(`a beacon was sent: ${network.beacons[0]}`);
      const state = await browserState(page);
      if (state.workers !== 0) throw new Error(`${state.workers} service worker(s) registered.`);
    });

    console.log(`${report.checks.length - report.red.length} of ${report.checks.length} checks are green.`);
    if (report.red.length > 0) {
      for (const check of report.red) {
        console.log(`FAILED  ${check.name}`);
        console.log(`        ${check.cause instanceof Error ? check.cause.message : String(check.cause)}`);
      }
      process.exitCode = 1;
    }
  } finally {
    if (browser) await browser.close();
    preview.kill();
  }
}

await main();
