#!/usr/bin/env node
/**
 * scripts/shaped-proof.mjs — the picture of the alphabet whose letters join.
 *
 * The suite proves that the file carries the shaped words, and the walk of the
 * buyer veto proves that the workbench writes them. Neither proves that the
 * shapes stand on the page as a reader sees them. This script builds the
 * bundle, lets the workbench write a watermark of the Arabic alphabet, opens
 * the written file in the workbench again and shoots the page it draws — at a
 * desk and on a phone.
 *
 * The pictures and the files are written into `docs/visual-proof-arabic/`:
 *
 *   arabic-watermark.pdf   the file the workbench wrote, as the mark asks
 *   arabic-level.pdf       the same mark level and opaque, so the shaping reads
 *   arabic-desktop.png     the page as the engine of the reader draws it
 *   arabic-level.png       the line level, without the turn of the mark
 *   arabic-mobile.png      the same page in the width of a phone
 *
 * Run it with `node scripts/shaped-proof.mjs`. `--out <dir>` writes the files
 * somewhere else.
 */
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

import { chromium } from 'playwright';

import { bytesOf, downloadFrom } from './buyer-veto/harness.mjs';
import { openWith } from './buyer-veto/ink.mjs';
import { DETERMINISTIC, SILENT } from './visual-proof/pictures.mjs';
import { freePort, waitForServer } from './visual-proof/server.mjs';
import { sampleDocument } from './visual-proof/sample-document.mjs';
import { unfoldGroup } from './visual-proof/steps.mjs';

/** The words the watermark writes. */
const ARABIC = 'وثيقة سرية';

const DESKTOP = { width: 1440, height: 900 };
const PHONE = { width: 390, height: 844 };

/** How many dark pixels a page has to carry before it counts as drawn. */
const INK = 200;

/** How many pixels the watermark has to change before the page counts as marked. */
const MARK_PIXELS = 500;

/** The number of dark pixels of a rendered page. */
async function darkPixels(locator) {
  return locator.evaluate((canvas) => {
    const context = canvas.getContext('2d');
    if (!context) return 0;
    const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
    let dark = 0;
    for (let index = 0; index < data.length; index += 4) {
      if (data[index] < 128 && data[index + 1] < 128 && data[index + 2] < 128) dark += 1;
    }
    return dark;
  });
}

/**
 * The pixels two renderings of the same page do not share.
 *
 * The two files are the same document written twice, once with the mark and
 * once without it: every pixel that differs is the mark. A page that draws
 * nothing would compare as the same page.
 */
async function differingPixels(one, other) {
  const first = await one.evaluate((canvas) => {
    const context = canvas.getContext('2d');
    return [...context.getImageData(0, 0, canvas.width, canvas.height).data];
  });
  const second = await other.evaluate((canvas) => {
    const context = canvas.getContext('2d');
    return [...context.getImageData(0, 0, canvas.width, canvas.height).data];
  });
  if (first.length !== second.length) return first.length;
  let differing = 0;
  for (let index = 0; index < first.length; index += 4) {
    if (
      Math.abs(first[index] - second[index]) > 8 ||
      Math.abs(first[index + 1] - second[index + 1]) > 8 ||
      Math.abs(first[index + 2] - second[index + 2]) > 8
    ) {
      differing += 1;
    }
  }
  return differing;
}

async function main() {
  const outIndex = process.argv.indexOf('--out');
  const OUT = resolve(outIndex > -1 ? (process.argv[outIndex + 1] ?? '') : 'docs/visual-proof-arabic');
  mkdirSync(OUT, { recursive: true });

  const PORT = await freePort();
  const BASE = `http://localhost:${PORT}/`;

  // The picture has to show the code of this working tree, not a bundle that
  // was built earlier.
  const build = spawn(
    process.execPath,
    ['node_modules/vite/bin/vite.js', 'build', '--outDir', 'dist-shape', '--emptyOutDir'],
    { cwd: process.cwd(), stdio: 'inherit' },
  );
  await new Promise((resolveBuild, reject) => {
    build.on('exit', (code) =>
      code === 0 ? resolveBuild(undefined) : reject(new Error(`The bundle was not built (exit ${code}).`)),
    );
    build.on('error', reject);
  });

  const preview = spawn(
    process.execPath,
    [
      'node_modules/vite/bin/vite.js',
      'preview',
      '--outDir',
      'dist-shape',
      '--port',
      String(PORT),
      '--strictPort',
      '--bypass-lock',
    ],
    { cwd: process.cwd(), stdio: 'ignore' },
  );

  let browser;
  try {
    await waitForServer(BASE, preview);
    browser = await chromium.launch({
      headless: true,
      args: ['--disable-partial-raster', ...DETERMINISTIC, ...SILENT],
    });

    const context = await browser.newContext({ locale: 'en-US', viewport: DESKTOP });
    const page = await openWith(context, BASE, 'report.pdf', await sampleDocument());
    await unfoldGroup(page, 'Watermark on export');

    // The same document is written twice: once plain, once with the mark. The
    // two files then differ by the mark and by nothing else.
    const plain = await (async () => {
      const download = await downloadFrom(page, () =>
        page.getByRole('button', { name: 'Export document' }).click(),
      );
      return bytesOf(download);
    })();

    await page.getByLabel('Watermark the exported pages').check();
    await page.getByLabel('Watermark text').fill(ARABIC);
    await page.waitForTimeout(400);
    const download = await downloadFrom(page, () =>
      page.getByRole('button', { name: 'Export document' }).click(),
    );
    const written = await bytesOf(download);
    writeFileSync(join(OUT, 'arabic-watermark.pdf'), written);

    // A second file with the line level: the shaping and the order of the
    // joined letters read without the turn of the mark.
    await page.getByLabel('Watermark angle').fill('0');
    await page.getByLabel('Watermark opacity').fill('1');
    await page.waitForTimeout(400);
    const levelDownload = await downloadFrom(page, () =>
      page.getByRole('button', { name: 'Export document' }).click(),
    );
    const level = await bytesOf(levelDownload);
    writeFileSync(join(OUT, 'arabic-level.pdf'), level);

    // The file the workbench wrote is opened in the workbench again: what the
    // engine draws is what a reader gets.
    const drawn = await openWith(context, BASE, 'arabic-watermark.pdf', written);
    const unmarked = await openWith(context, BASE, 'report-plain.pdf', plain);
    await drawn.waitForTimeout(800);
    await unmarked.waitForTimeout(800);
    const sheet = drawn.locator('.sheet__canvas').first();
    const plainSheet = unmarked.locator('.sheet__canvas').first();
    const pixels = await darkPixels(sheet);
    if (pixels < INK) throw new Error(`the page draws ${pixels} dark pixels: it is blank.`);
    const differing = await differingPixels(sheet, plainSheet);
    if (differing < MARK_PIXELS) {
      throw new Error(`the mark changes ${differing} pixels: the page draws no watermark.`);
    }
    await sheet.screenshot({ path: join(OUT, 'arabic-desktop.png') });

    const levelPage = await openWith(context, BASE, 'arabic-level.pdf', level);
    await levelPage.waitForTimeout(800);
    await levelPage.locator('.sheet__canvas').first().screenshot({ path: join(OUT, 'arabic-level.png') });

    const phone = await browser.newContext({ locale: 'en-US', viewport: PHONE, hasTouch: true, isMobile: true });
    const onPhone = await openWith(phone, BASE, 'arabic-watermark.pdf', written);
    await onPhone.waitForTimeout(800);
    await onPhone.locator('.sheet__canvas').first().screenshot({ path: join(OUT, 'arabic-mobile.png') });
    console.log(`the mark changes ${differing} pixels of the page.`);
  } finally {
    if (browser) await browser.close();
    preview.kill();
  }

  console.log(`The file and the pictures are in ${OUT}.`);
}

await main();
