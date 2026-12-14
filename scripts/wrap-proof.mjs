#!/usr/bin/env node
/**
 * scripts/wrap-proof.mjs — the picture of the value the page wraps.
 *
 * The suite proves the rule of the lines (AT-X75, AT-X76) and the wash under
 * what the user put into a field (AT-X77) with the measure of the tests, and
 * the walk of the buyer veto proves the value in the file. Neither proves that
 * the wrapped lines and the wash stand on the page as a reader sees them. This
 * script builds the bundle, lets a workbench fill a field of more lines than
 * one with a value of many words and tick a box, and shoots the page — at a
 * desk and on a phone.
 *
 * The pictures are written into `docs/visual-proof-wrap/`:
 *
 *   wrap-desktop.png   the page of the workbench: the lines the box makes,
 *                      washed
 *   wrap-phone.png     the same page in the width of a phone
 *
 * Run it with `node scripts/wrap-proof.mjs`. `--out <dir>` writes the files
 * somewhere else.
 */
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

import { PDFDocument } from 'pdf-lib';
import { chromium } from 'playwright';

import { openWith } from './buyer-veto/ink.mjs';
import { DETERMINISTIC, SILENT } from './visual-proof/pictures.mjs';
import { freePort, waitForServer } from './visual-proof/server.mjs';
import { unfoldGroup } from './visual-proof/steps.mjs';

/** The value the buyer types into the field of more lines than one. */
const VALUE =
  'The quick brown fox jumps over the lazy dog while the quiet press waits ' +
  'for the sheet to dry, and the lines the box makes carry every word.';

// The desk and the phone, at the sizes the pictures of the tree are taken at.
const DESKTOP = { width: 1440, height: 900 };
const PHONE = { width: 390, height: 844 };

/** A document of one page with a field of more lines than one and a box. */
async function wrapDocument() {
  const doc = await PDFDocument.create();
  const page = doc.addPage([595, 842]);
  const form = doc.getForm();
  const text = form.createTextField('summary');
  text.enableMultiline();
  text.addToPage(page, { x: 64, y: 700, width: 220, height: 48 });
  // The bundle of pdf-lib names a size of 40 on its own, and its save walks
  // the fields again and writes the size back. A field that names a size
  // keeps it and lets the box cut what runs past; this picture is of the
  // other rule — a field that names no size sinks its value — so the size is
  // taken out of the field and the walk of the save is turned off.
  text.setFontSize(0);
  const box = form.createCheckBox('done');
  box.addToPage(page, { x: 300, y: 710, width: 18, height: 18 });
  return Buffer.from(await doc.save({ updateFieldAppearances: false }));
}

/** The steps that fill the form and draw what the user put into it. */
async function fill(page) {
  await unfoldGroup(page, 'Form');
  await page.getByLabel('summary').fill(VALUE);
  await page.getByLabel('done').check();
  await page.waitForTimeout(400);
}

/** What the page of the workbench carries, read out of the page itself. */
async function drawn(page) {
  return page.evaluate(() => {
    const paper = document.querySelector('.field--typed .field__paper');
    const texts = [...document.querySelectorAll('.field--typed .field__value')];
    const box = paper?.getBBox();
    const sizes = texts.map((t) => Number.parseFloat(t.getAttribute('font-size') ?? ''));
    const paperRect = paper?.getBoundingClientRect();
    // The block is in its box when every line renders upright and inside the
    // paper in actual viewport pixels (catching both clipping and Y-inversion).
    const inside =
      box && paperRect
        ? texts.map((t) => {
            const b = t.getBBox();
            const r = t.getBoundingClientRect();
            const ctm = t.getScreenCTM();
            const upright = ctm != null && ctm.a * ctm.d - ctm.b * ctm.c > 0;
            return (
              upright &&
              b.x >= -0.01 &&
              b.x + b.width <= box.width + 0.01 &&
              r.left >= paperRect.left - 1 &&
              r.top >= paperRect.top - 1 &&
              r.right <= paperRect.right + 1 &&
              r.bottom <= paperRect.bottom + 1
            );
          })
        : [];
    return {
      lines: texts.length,
      size: sizes[0] ?? 0,
      height: box?.height ?? 0,
      wash: paper ? getComputedStyle(paper).fill : '',
      upright: inside.length > 0 && inside.every(Boolean),
      blockFits: box ? sizes.every((s) => s > 0) && inside.every(Boolean) : false,
    };
  });
}

async function main() {
  const outIndex = process.argv.indexOf('--out');
  const OUT = resolve(outIndex > -1 ? (process.argv[outIndex + 1] ?? '') : 'docs/visual-proof-wrap');
  mkdirSync(OUT, { recursive: true });
  // The bundle is built into a scratch directory outside the tree, the way
  // the proof of the tree does: the run leaves the tree as it found it, and
  // the gate of hygiene reads no built code of the libraries among the
  // sources.
  const SCRATCH = mkdtempSync(join(tmpdir(), 'openpdf-wrap-'));
  const PORT = await freePort();
  const BASE = `http://localhost:${PORT}/`;

  // The picture has to show the code of this working tree, not a bundle that
  // was built earlier.
  const build = spawn(
    process.execPath,
    ['node_modules/vite/bin/vite.js', 'build', '--outDir', SCRATCH, '--emptyOutDir'],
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
      SCRATCH,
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

    const page = await openWith(context, BASE, 'report.pdf', await wrapDocument());
    await fill(page);
    const desk = await drawn(page);
    if (desk.lines < 2) {
      throw new Error(`the page draws ${desk.lines} line: it wraps nothing.`);
    }
    if (!desk.blockFits) {
      throw new Error(
        `the block of ${desk.lines} lines at ${desk.size} stands out of its box of ${desk.height}.`,
      );
    }
    // The field names no size, so the value stands below the size the box
    // asks of nobody — 0.55 of the height — and above the floor of 3: the
    // value sank, and it stopped between the floor and the size it began at
    // (AT-X76).
    if (!(desk.size < desk.height * 0.55 && desk.size > 3)) {
      throw new Error(
        `the value stands at ${desk.size} in a box of ${desk.height}: it did not sink.`,
      );
    }
    if (!desk.wash.includes('226, 243, 241')) {
      throw new Error(`the paper carries ${desk.wash}: the wash stands under nothing.`);
    }
    console.log(`the page carries ${desk.lines} lines of the value, washed ${desk.wash}.`);
    await page.screenshot({ path: join(OUT, 'wrap-desktop.png') });

    const phone = await browser.newContext({ locale: 'en-US', viewport: PHONE, hasTouch: true, isMobile: true });
    const onPhone = await openWith(phone, BASE, 'report.pdf', await wrapDocument());
    await fill(onPhone);
    const shot = await drawn(onPhone);
    if (shot.lines < 2) {
      throw new Error(`the page of the phone draws ${shot.lines} line: it wraps nothing.`);
    }
    if (!shot.blockFits) {
      throw new Error(
        `the block of ${shot.lines} lines at ${shot.size} stands out of its box of ${shot.height}.`,
      );
    }
    await onPhone.screenshot({ path: join(OUT, 'wrap-phone.png') });
    console.log(`the page of the phone carries ${shot.lines} lines of the value.`);
  } finally {
    if (browser) await browser.close();
    preview.kill();
  }

  console.log(`The pictures are in ${OUT}.`);
}

await main();
