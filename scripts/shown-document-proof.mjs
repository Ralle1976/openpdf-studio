#!/usr/bin/env node
/**
 * scripts/shown-document-proof.mjs — the document as it is shown is the one
 * that is written.
 *
 * The suite proves the steps of a walk one by one; this script walks them in
 * order, in a real browser, and reads back every file the workbench writes. A
 * page is deleted and a word is covered; a bookmark is set and a header is
 * configured; then the document is exported, merged with a second one and read
 * by the OCR — and none of the three may carry the covered word or the deleted
 * page. From there the walk turns to the view itself: the jump to the first
 * page, at the desk and on a phone; the version of the build in the bar of a
 * short or narrow window; and the lines of the help a finger taps.
 *
 * The pictures go to `--out <dir>`, or to a directory outside the tree when
 * none is named: they show what this run saw, and nobody compares them.
 *
 * Run it with `node scripts/shown-document-proof.mjs [--out <dir>]`.
 */
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

import { chromium } from 'playwright';

import { bytesOf, downloadFrom, pagesOf, Report, textsOf } from './buyer-veto/harness.mjs';
import { openWith } from './buyer-veto/ink.mjs';
import { versionInTheBar } from './shown-document/bar.mjs';
import {
  BOOKMARK,
  COVERED,
  demandShown,
  FIRST,
  HEADER,
  namedDocument,
  outlineOf,
  SECOND,
  SHEET,
} from './shown-document/files.mjs';
import { helpLines } from './shown-document/help.mjs';
import { DESKTOP, PHONE, demand, jumpToFirst, settled, shoot, unfoldAbove } from './shown-document/view.mjs';
import { DETERMINISTIC, SILENT } from './visual-proof/pictures.mjs';
import { sampleDocument } from './visual-proof/sample-document.mjs';
import { unfoldGroup } from './visual-proof/steps.mjs';
import { freePort, waitForServer } from './visual-proof/server.mjs';

/** How long the OCR of two pages may take in a browser without a window. */
const OCR_TIMEOUT = 240_000;

/** The pages of the first document that stay: what every file has to carry. */
const SHOWN = FIRST.slice(0, 2);

/** The walk at the desk: everything one document goes through, and every file it writes. */
async function atTheDesk(report, browser, BASE, OUT) {
  const context = await browser.newContext({ locale: 'en-US', viewport: DESKTOP });
  try {
    const first = await namedDocument(FIRST, [[1, COVERED]]);
    const second = await namedDocument(SECOND);
    const page = await openWith(context, BASE, 'shown.pdf', first.bytes);
    const option = (n) => page.getByRole('option', { name: `Page ${n}`, exact: true });
    // What the walk read back, set when a check ran to its end: the summary
    // says only what the files were proven to carry.
    const carried = { file: false, merge: false, ocr: false };

    await report.check('a page is deleted, and a word of another is covered', async () => {
      await option(3).click();
      await page.getByRole('button', { name: 'Delete page' }).click();
      await option(2).click();
      await settled(page);
      await page.getByRole('button', { name: /^Redact/ }).click();
      const sheet = await page.locator('.canvas__slot[data-position="1"] .sheet__canvas').boundingBox();
      demand(sheet, 'the second page stands nowhere.');
      const box = first.boxOf(COVERED);
      const scale = sheet.width / SHEET.width;
      const left = sheet.x + box.x * scale;
      const top = sheet.y + (SHEET.height - (box.y + box.height)) * scale;
      const right = sheet.x + (box.x + box.width) * scale;
      const bottom = sheet.y + (SHEET.height - box.y) * scale;
      await page.mouse.move(left, top);
      await page.mouse.down();
      await page.mouse.move(right, bottom, { steps: 8 });
      await page.mouse.up();
      await page.keyboard.press('Escape');
    });
    await shoot(page, join(OUT, 'desk-covered.png'));

    await report.check('the file is the document as it is shown', async () => {
      const written = await bytesOf(
        await downloadFrom(page, () => page.getByRole('button', { name: 'Export document' }).click()),
      );
      const count = await pagesOf(written);
      demand(count === SHOWN.length, `the file has ${count} pages; the workbench shows ${SHOWN.length}.`);
      demandShown(await textsOf(written), SHOWN);
      carried.file = true;
    });

    await report.check('a bookmark and a header are set for what comes next', async () => {
      await option(1).click();
      await settled(page);
      const title = page.getByLabel('Bookmark title');
      await unfoldAbove(title);
      await title.fill(BOOKMARK);
      await page.getByRole('button', { name: 'Add bookmark' }).click();
      await page.getByRole('tab', { name: 'Protect & Export', exact: true }).click();
      await page.getByRole('button', { name: 'Header and footer', exact: true }).click();
      const dialog = page.getByRole('dialog', { name: 'Header and footer' });
      await dialog.getByLabel('Top left', { exact: true }).fill(HEADER);
      await dialog.getByRole('button', { name: 'Apply header and footer' }).click();
      await dialog.waitFor({ state: 'hidden' });
      await page.getByRole('tab', { name: 'Home', exact: true }).click();
    });

    await report.check('the merge writes the pages that are shown, with the header and the bookmark', async () => {
      await page.setInputFiles('.toolbar input[type="file"]', {
        name: 'second.pdf',
        mimeType: 'application/pdf',
        buffer: second.bytes,
      });
      await page.getByRole('button', { name: 'Merge documents' }).click();
      const dialog = page.getByRole('dialog', { name: 'Merge documents' });
      await dialog.locator('.dialog__row').nth(1).waitFor();
      const merged = await bytesOf(
        await downloadFrom(page, () => page.getByRole('button', { name: 'Merge and export' }).click(), 60_000),
      );
      const count = await pagesOf(merged);
      demand(count === SHOWN.length + SECOND.length, `the merge has ${count} pages.`);
      const texts = await textsOf(merged);
      demandShown(texts, [...SHOWN, ...SECOND]);
      demand(texts.every((text) => text.includes(HEADER)), 'a page of the merge is written without the header.');
      const outline = await outlineOf(merged);
      demand(
        outline.length === 1 && outline[0].title === BOOKMARK,
        `the outline of the merge reads ${JSON.stringify(outline)}.`,
      );
      const opens = outline[0].page;
      demand(
        opens >= 0 && texts[opens].includes(FIRST[0]),
        `the bookmark opens page ${opens + 1}, not the first page of its document.`,
      );
      carried.merge = true;
    });

    await report.check('the OCR reads the pages that are shown, and nothing else', async () => {
      // The merge was started from the second document: the first one is shown again.
      await unfoldGroup(page, 'Documents');
      await page.getByRole('button', { name: 'Show shown.pdf' }).click();
      await page.getByRole('button', { name: 'Recognize text (OCR)' }).click();
      const dialog = page.getByRole('dialog', { name: 'Recognize text (OCR)' });
      await dialog.getByRole('button', { name: 'Run local OCR' }).click();
      const download = dialog.getByRole('button', { name: 'Download searchable PDF' });
      await download.waitFor({ timeout: OCR_TIMEOUT });
      demandShown([await dialog.getByLabel('Recognized text output').inputValue()], SHOWN);
      const searchable = await bytesOf(await downloadFrom(page, () => download.click(), 60_000));
      const count = await pagesOf(searchable);
      demand(count === SHOWN.length, `the searchable file has ${count} pages; the workbench shows ${SHOWN.length}.`);
      demandShown(await textsOf(searchable), SHOWN);
      await shoot(page, join(OUT, 'desk-ocr.png'));
      carried.ocr = true;
      await dialog.getByRole('button', { name: 'Close' }).click();
    });

    let jump;
    await report.check('the jump to page 1 brings the canvas to its top', async () => {
      jump = await jumpToFirst(page, 2, false);
    });
    return { jump, carried };
  } finally {
    await context.close();
  }
}

/** The walk on a phone: the jump to the first page from the last of six. */
async function onThePhone(report, browser, BASE, OUT) {
  const context = await browser.newContext({ locale: 'en-US', viewport: PHONE, hasTouch: true, isMobile: true });
  try {
    const page = await openWith(context, BASE, 'report.pdf', await sampleDocument());
    let jump;
    await report.check('the jump to page 1 brings the canvas to its top', async () => {
      jump = await jumpToFirst(page, 6, true);
    });
    await shoot(page, join(OUT, 'phone-first-page.png'));
    return jump;
  } finally {
    await context.close();
  }
}

/** What a jump to the first page came to. */
const said = (place, jump) =>
  jump &&
  `${place}: the jump to page 1 brought the canvas from ${jump.before.canvas} px to ${jump.after.canvas} px; ` +
  `the workbench stands at ${jump.after.workbench} px, and the bar reads "${jump.after.active}"`;

async function main() {
  const outIndex = process.argv.indexOf('--out');
  const OUT = outIndex > -1 ? resolve(process.argv[outIndex + 1] ?? '') : mkdtempSync(join(tmpdir(), 'openpdf-shown-'));
  mkdirSync(OUT, { recursive: true });
  // The bundle is built into a scratch directory outside the tree, the way the
  // proof of the tree does: the run leaves the tree as it found it.
  const SCRATCH = mkdtempSync(join(tmpdir(), 'openpdf-shown-build-'));
  const PORT = await freePort();
  const BASE = `http://localhost:${PORT}/`;

  // The picture has to show the code of this working tree, not a bundle that
  // was built earlier. The command lock of Vite refuses a second build for a
  // tree, and the suite runs the proof of the tree at the same time: this build
  // writes into a directory of its own and takes nothing from that one.
  const build = spawn(
    process.execPath,
    ['node_modules/vite/bin/vite.js', 'build', '--outDir', SCRATCH, '--emptyOutDir', '--bypass-lock'],
    { cwd: process.cwd(), stdio: 'inherit' },
  );
  await new Promise((done, fail) => {
    build.on('exit', (code) => (code === 0 ? done(undefined) : fail(new Error(`The bundle was not built (exit ${code}).`))));
    build.on('error', fail);
  });

  const preview = spawn(
    process.execPath,
    ['node_modules/vite/bin/vite.js', 'preview', '--outDir', SCRATCH, '--port', String(PORT), '--strictPort', '--bypass-lock'],
    { cwd: process.cwd(), stdio: 'ignore' },
  );

  const report = new Report();
  let browser;
  try {
    await waitForServer(BASE, preview);
    browser = await chromium.launch({
      headless: true,
      args: ['--disable-partial-raster', ...DETERMINISTIC, ...SILENT],
    });
    const desk = await atTheDesk(report, browser, BASE, OUT);
    const phone = await onThePhone(report, browser, BASE, OUT);
    const versions = await versionInTheBar(report, browser, BASE, OUT);
    const help = await helpLines(report, browser, BASE, OUT);

    // Each line says what a check read, and a check that failed leaves its
    // line out.
    const { file, merge, ocr } = desk.carried;
    if (file && merge && ocr) {
      console.log(
        'at the desk: the file, the merge and the searchable file carry the 2 pages that are shown, ' +
          'and neither the covered word nor the deleted page; the merge carries the header and the bookmark',
      );
    }
    for (const line of [said('at the desk', desk.jump), said('on the phone', phone)]) if (line) console.log(line);
    if (versions?.length) console.log(`the version of the build is read and hit at ${versions.join(', ')}`);
    if (help?.length) console.log(`the lines of the help are as tall as a finger: ${help.join(', ')}`);
  } finally {
    if (browser) await browser.close();
    preview.kill();
    rmSync(SCRATCH, { recursive: true, force: true });
  }

  console.log(`${report.checks.length - report.red.length} of ${report.checks.length} checks are green.`);
  if (report.red.length > 0) process.exitCode = 1;
  console.log(`The pictures are in ${OUT}.`);
}

await main();
