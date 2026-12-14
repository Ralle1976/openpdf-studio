#!/usr/bin/env node
/**
 * scripts/buyer-veto.mjs — the walk of the buyer veto.
 *
 * A buyer of a workbench asks the question a picture cannot answer: does it
 * work? The walk drives the built bundle the way a hand does — a file is
 * dropped on the page through the protocol of the browser, a key is pressed, a
 * file is written and read back with the engine — and it asks the questions
 * that separate a workbench that works from one that only looks like it.
 *
 * The walk is not part of the suite: the suite renders the workbench with the
 * doubles of jsdom, and the walk needs a browser and a build of its own. It is
 * a gate of its own, run by hand before a release, and the defects it finds
 * are mended with a test of their own.
 */
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { chromium } from 'playwright';

import { counter, exports, merge, pages } from './buyer-veto/files.mjs';
import { Report, bytesOf, downloadFrom, textsOf } from './buyer-veto/harness.mjs';
import { ink, stamp } from './buyer-veto/ink.mjs';
import { find, keys } from './buyer-veto/keys.mjs';
import { navigation } from './buyer-veto/navigation.mjs';
import { firstScreen, openWorkbench } from './buyer-veto/opens.mjs';
import { redaction } from './buyer-veto/redaction.mjs';
import { crop } from './buyer-veto/crop.mjs';
import { composite } from './buyer-veto/composite.mjs';
import { fields } from './buyer-veto/fields.mjs';
import { onPageForm } from './buyer-veto/on-page-form.mjs';
import { sourceRadio } from './buyer-veto/source-radio.mjs';
import { hiddenFields } from './buyer-veto/hidden.mjs';
import { unicode } from './buyer-veto/unicode.mjs';
import { sealed } from './buyer-veto/sealed.mjs';
import { keptSealed } from './buyer-veto/kept-sealed.mjs';
import { session } from './buyer-veto/session.mjs';
import { shrink } from './buyer-veto/shrink.mjs';
import { SILENT } from './visual-proof/pictures.mjs';
import { sampleDocument } from './visual-proof/sample-document.mjs';
import { freePort, waitForServer } from './visual-proof/server.mjs';
import { unfoldGroup } from './visual-proof/steps.mjs';

/** The name of the switch of the keeping. */
const SWITCH = 'Keep unsaved work in this browser';

/** A watermark of the alphabet whose letters join, drawn by a face of the bundle. */
const ARABIC = 'وثيقة سرية';

/**
 * The browser asks for nothing once the bundle is loaded: every page of the
 * workbench is read in the browser of the buyer.
 */
async function network(report, { browser, base, sample }) {
  // The walk speaks to the English workbench; a browser takes the language of
  // the machine it stands on, so the walk pins its own.
  const context = await browser.newContext({ locale: 'en-US', viewport: { width: 1440, height: 900 } });
  try {
    const page = await context.newPage();
    await page.goto(base, { waitUntil: 'networkidle' });
    const asked = [];
    page.on('request', (request) => asked.push(request.url()));

    await page.setInputFiles('.toolbar input[type="file"]', {
      name: 'report.pdf',
      mimeType: 'application/pdf',
      buffer: sample,
    });
    await page.waitForSelector('.sheet__canvas');
    await page.getByRole('button', { name: 'Rotate page clockwise' }).click();
    await page.waitForTimeout(800);

    await report.check('the workbench asks the network for nothing once it has loaded', async () => {
      const outside = asked.filter((url) => !url.startsWith(base));
      if (outside.length > 0) {
        throw new Error(`the page asked ${outside.join(', ')}.`);
      }
    });

    await report.check(
      'the faces of the export come out of the bundle, and not from the network',
      async () => {
        const before = asked.length;
        await unfoldGroup(page, 'Watermark on export');
        await page.getByLabel('Watermark the exported pages').check();
        await page.getByLabel('Watermark text').fill(ARABIC);
        const download = await downloadFrom(page, () =>
          page.getByRole('button', { name: 'Export document' }).click(),
        );
        const texts = await textsOf(await bytesOf(download));
        if (!texts.some((text) => text.includes(ARABIC))) {
          throw new Error('the watermark of the alphabet whose letters join is not in the file.');
        }
        // A face travels inside the bundle and is read where it travels: a
        // data URL is the bundle itself, and nothing else may be asked.
        const outside = asked
          .slice(before)
          .filter((url) => !url.startsWith(base) && !url.startsWith('data:'));
        if (outside.length > 0) {
          throw new Error(`the page asked ${outside.join(', ')}.`);
        }
      },
    );
  } finally {
    await context.close();
  }
}

/**
 * Two tabs of one browser: the switch of the keeping is one switch.
 */
async function twoTabs(report, { browser, base }) {
  // The walk speaks to the English workbench; a browser takes the language of
  // the machine it stands on, so the walk pins its own.
  const context = await browser.newContext({ locale: 'en-US', viewport: { width: 1440, height: 900 } });
  try {
    const first = await context.newPage();
    await first.goto(base, { waitUntil: 'networkidle' });
    const second = await context.newPage();
    await second.goto(base, { waitUntil: 'networkidle' });

    await report.check('the keeping is off for a first visitor of the browser', async () => {
      for (const tab of [first, second]) {
        if (await tab.getByRole('switch', { name: SWITCH }).isChecked()) {
          throw new Error('a first visitor finds the switch as on.');
        }
      }
    });

    await report.check('the switch of the keeping follows into the other tab of the browser', async () => {
      await first.getByRole('switch', { name: SWITCH }).click();
      await second.waitForFunction(
        () => {
          const node = document.querySelector('input[role="switch"]');
          return node instanceof HTMLInputElement && node.checked;
        },
        undefined,
        { timeout: 10000 },
      );
    });

    await report.check('the switch thrown off in the other tab comes back to this one', async () => {
      await second.getByRole('switch', { name: SWITCH }).click();
      await first.waitForFunction(
        () => {
          const node = document.querySelector('input[role="switch"]');
          return node instanceof HTMLInputElement && !node.checked;
        },
        undefined,
        { timeout: 10000 },
      );
    });
  } finally {
    await context.close();
  }
}

async function main() {
  const report = new Report();

  const PORT = await freePort();
  const BASE = `http://localhost:${PORT}/`;
  const sample = await sampleDocument();

  // The walk must show the code of this working tree, not a bundle that was
  // built earlier.
  const build = spawn(
    process.execPath,
    ['node_modules/vite/bin/vite.js', 'build', '--outDir', 'dist-veto', '--emptyOutDir'],
    { cwd: process.cwd(), stdio: 'inherit' },
  );
  await new Promise((resolve, reject) => {
    build.on('exit', (code) =>
      code === 0 ? resolve(undefined) : reject(new Error(`The bundle was not built (exit ${code}).`)),
    );
    build.on('error', reject);
  });

  // The bundle of the walk is one of its own, so a walk that runs beside the
  // proof does not empty the directory the proof serves.
  const preview = spawn(
    process.execPath,
    [
      'node_modules/vite/bin/vite.js',
      'preview',
      '--outDir',
      'dist-veto',
      '--port',
      String(PORT),
      '--strictPort',
      '--bypass-lock',
    ],
    { cwd: process.cwd(), stdio: 'ignore' },
  );

  // The files of the walk are written here, and only here. A run that fails
  // before this point leaves no directory behind.
  const scratch = mkdtempSync(join(tmpdir(), 'openpdf-veto-'));
  mkdirSync(scratch, { recursive: true });

  let browser;
  try {
    await waitForServer(BASE, preview);
    browser = await chromium.launch({ headless: true, args: ['--disable-partial-raster', ...SILENT] });

    const world = { browser, base: BASE, sample, scratch };
    console.log('the first screen');
    await firstScreen(report, world);
    console.log('the open workbench');
    await openWorkbench(report, world);
    console.log('the find');
    await find(report, world);
    console.log('the keys');
    await keys(report, world);
    console.log('the counter of the export');
    await counter(report, world);
    console.log('the exports');
    await exports(report, world);
    console.log('the words of the shrunken pictures');
    await shrink(report, world);
    console.log('the seal of a file');
    await sealed(report, world);
    console.log('the work kept on a sealed file');
    await keptSealed(report, world);
    console.log('the session as a file');
    await session(report, world);
    console.log('the pages');
    await pages(report, world);
    console.log('the merge');
    await merge(report, world);
    console.log('the redaction');
    await redaction(report, world);
    console.log('the crop of a page');
    await crop(report, world);
    console.log('the fields of the hand');
    await fields(report, world);
    console.log('the radio of the source');
    await sourceRadio(report, world);
    console.log('the interactive form on the page');
    await onPageForm(report, world);
    console.log('the boxes a document keeps off the screen');
    await hiddenFields(report, world);
    console.log('the words of a composite font');
    await composite(report, world);
    console.log('the ink of a foreign alphabet');
    await unicode(report, world);
    console.log('the ink of the file');
    await ink(report, world);
    console.log('the stamp of the export');
    await stamp(report, world);
    console.log('the navigation');
    await navigation(report, world);
    console.log('the network');
    await network(report, world);
    console.log('two tabs');
    await twoTabs(report, world);
  } finally {
    if (browser) await browser.close();
    preview.kill();
    rmSync(scratch, { recursive: true, force: true });
  }

  console.log('');
  console.log(`${report.checks.length - report.red.length} of ${report.checks.length} checks are green.`);
  if (report.red.length > 0) {
    console.log('');
    for (const check of report.red) {
      console.log(`FAILED  ${check.name}`);
      console.log(`        ${check.cause instanceof Error ? check.cause.message : String(check.cause)}`);
    }
    process.exitCode = 1;
  }
}

await main();
