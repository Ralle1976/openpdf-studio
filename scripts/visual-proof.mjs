#!/usr/bin/env node
/**
 * scripts/visual-proof.mjs — the visual proof of the workbench.
 *
 * The script builds the production bundle, serves it with `vite preview`,
 * measures the first screen and shoots it at the desk and on a phone, opens a
 * generated document through the drop area, places a signature and a note on
 * the page and writes the screenshots into the directory of this platform
 * under `docs/visual-proof/`: the first
 * screen at the desk and on a phone, the workbench as a document opens it, the
 * desk, half of a wide screen, a tablet in portrait, a phone, and a file that
 * could not be opened. Before a shot of the layout is taken the promises of the
 * layout are measured (`visual-proof/layout-checks.mjs`). Last the page is
 * reloaded: the unsaved work has to come back (`visual-proof/kept-work.mjs`),
 * and the work kept on a sealed file has to wait for its password and come
 * back with it (`visual-proof/kept-sealed.mjs`).
 *
 * The sample document (`visual-proof/sample-document.mjs`) is built in code,
 * so the repository carries no binary fixture: the same document is produced
 * on every run.
 *
 * Where the pictures of a run are written:
 *
 * - `--out <dir>` writes them into that directory and stops there;
 * - `--commit` writes them into the directory of this platform under
 *   `docs/visual-proof/` — the pictures of that platform are renewed by that
 *   act and by nothing else;
 * - without either, the pictures are written into a scratch directory, read
 *   back and compared with the pictures of the tree. The tree stays clean,
 *   and the comparison says what a buyer needs to know.
 *
 * The pictures are a snapshot of one run. The compositor rounds a few glyph
 * edges differently from one run to the next, so a run can rewrite a picture
 * by a handful of pixels that no eye can see.
 */
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';

import { chromium } from 'playwright';

import {
  checkClearAll,
  checkKeptWork,
  checkNotKept,
  checkSwitch,
  checkSwitchOff,
} from './visual-proof/kept-work.mjs';
import { checkFormFieldsTouch, checkHilfeAnchors } from './visual-proof/form-help-checks.mjs';
import { checkFirstRun, checkInspector, checkLayout, checkNarrowView, PHONE } from './visual-proof/layout-checks.mjs';
import { checkKeptSealed } from './visual-proof/kept-sealed.mjs';
import { checkSealedReport } from './visual-proof/sealed-report.mjs';
import { freePort, waitForServer } from './visual-proof/server.mjs';
import { comparePictures, destination, DETERMINISTIC, PICTURES, SILENT } from './visual-proof/pictures.mjs';
import { checkTurnedPage } from './visual-proof/turned-page.mjs';
import { sampleDocument } from './visual-proof/sample-document.mjs';
import { dragOnPage, drawSignature, frameInspector, parkPointer, unfoldGroup } from './visual-proof/steps.mjs';

/**
 * Where the fields of the workbench are drawn on the cover, in the points of
 * the page.
 *
 * The cover of the sample document carries its title in the middle and its
 * words below it; the radio group stands beside the title and the signature
 * field below the words. Both stand in the band of the page that the window
 * shows, so the drag of the hand reaches the canvas.
 */
const RADIO_FIELD = { x: 390, y: 555, width: 160, height: 90 };
const SIGNATURE_FIELD = { x: 60, y: 350, width: 200, height: 60 };

async function main() {
  const PORT = await freePort();
  const BASE = `http://localhost:${PORT}/`;

  const bytes = await sampleDocument();

  // The proof must show the code of this working tree, not a bundle that was
  // built earlier — otherwise a stale dist would be proved and reported.
  // Pin the build SHA for visual-proof runs so committed baselines remain
  // deterministic across commits while normal builds stamp the live git SHA.
  const build = spawn(
    process.execPath,
    ['node_modules/vite/bin/vite.js', 'build'],
    {
      cwd: process.cwd(),
      stdio: 'inherit',
      env: { ...process.env, OPENPDF_BUILD_SHA: process.env.OPENPDF_BUILD_SHA || '0000000' },
    },
  );
  await new Promise((resolve, reject) => {
    build.on('exit', (code) =>
      code === 0 ? resolve(undefined) : reject(new Error(`The bundle was not built (exit ${code}).`)),
    );
    build.on('error', reject);
  });

  // The pictures of this run are written here, and only here. A run that fails
  // before this point leaves no directory behind.
  const target = destination();
  const OUT = target.dir;
  mkdirSync(OUT, { recursive: true });

  // A preview that a developer has open for this tree holds the command lock
  // of Vite: a second preview is refused, and the proof would wait a minute for
  // a server that never starts. The proof serves a bundle that is built already
  // and shares nothing with that preview.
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

  let browser;
  try {
    await waitForServer(BASE, preview);
    // Partial rasterisation paints a layer in tiles, and the tile boundary
    // rounds the antialiasing of a rounded border differently from one run to
    // the next. The same proof would write a different picture every time.
    browser = await chromium.launch({
      headless: true,
      args: ['--disable-partial-raster', ...DETERMINISTIC, ...SILENT],
    });

    // The proof speaks the words it was written against: a browser takes the
    // language of the machine it stands on, and the same tree would draw its
    // names in German on this desk and in English on the next.
    const context = await browser.newContext({ locale: 'en-US', viewport: { width: 1440, height: 900 } });
    const page = await context.newPage();
    // A phone is shot as a phone: a finger, nothing that hovers.
    const phone = await browser.newContext({ locale: 'en-US', viewport: PHONE, hasTouch: true, isMobile: true });
    const phonePage = await phone.newPage();

    await page.goto(BASE, { waitUntil: 'networkidle' });
    await phonePage.goto(BASE, { waitUntil: 'networkidle' });

    // The first screen, before any document is open: measured at the desk, at
    // every size between a phone and a desk and as a phone, then shot at the
    // desk and on a phone — the screen a phone has to find its way in from.
    await checkFirstRun(page, phonePage);
    // The switch of the keeping: one control, named the same at the desk and
    // on a phone, with the word that says what it costs.
    await checkSwitch(phonePage, 'first screen of a phone');
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.waitForTimeout(600);
    await checkSwitch(page, 'first screen');
    await parkPointer(page);
    await page.screenshot({ path: join(OUT, 'first-run.png') });
    await parkPointer(phonePage);
    await phonePage.screenshot({ path: join(OUT, 'first-run-phone.png') });
    await phone.close();

    // The document is opened the way a phone opens it: through the drop area,
    // which is a button.
    const [chooser] = await Promise.all([
      page.waitForEvent('filechooser'),
      page.getByRole('button', { name: 'Drop a PDF here or choose a file' }).click(),
    ]);
    await chooser.setFiles({
      name: 'quarterly-report.pdf',
      mimeType: 'application/pdf',
      buffer: bytes,
    });

    await page.waitForSelector('.sheet__canvas');
    await page.waitForTimeout(1200);

    // The workbench as a document opens it: nothing placed, nothing scrolled.
    // The pictures below scroll the inspector to the section they show; this
    // one shows where the inspector stands on its own, and the tools have to
    // be in view there.
    await checkInspector(page);
    await checkSwitch(page, 'inspector');
    await parkPointer(page);
    await page.screenshot({ path: join(OUT, 'as-opened.png') });

    // The signature: draw it in the dialog, then place it on the page.
    await page.getByRole('button', { name: 'Signature (draw or type)' }).click();
    await page.waitForSelector('.sigpad__canvas');
    await drawSignature(page);
    await page.getByRole('button', { name: 'Place the signature' }).click();
    await page.waitForTimeout(200);

    const sheet = await page.locator('.sheet__canvas').first().boundingBox();
    if (!sheet) throw new Error('The page canvas was not found.');
    // Ensure the lower band of page 1 stands inside the canvas viewport below the ribbon.
    await page.evaluate(() => {
      const port = document.querySelector('.canvas');
      if (port) port.scrollTop = 160;
    });
    await page.waitForTimeout(200);
    const scrolledSheet = await page.locator('.sheet__canvas').first().boundingBox();
    if (!scrolledSheet) throw new Error('The page canvas was not found after scroll.');
    await page.mouse.click(scrolledSheet.x + scrolledSheet.width * 0.62, scrolledSheet.y + 720);
    await page.waitForTimeout(300);

    // A note, burned into the page.
    await page.getByRole('button', { name: /^Text \(Drag on the page\)$/ }).click();
    await page.mouse.move(scrolledSheet.x + scrolledSheet.width * 0.12, scrolledSheet.y + 645);
    await page.mouse.down();
    await page.mouse.move(scrolledSheet.x + scrolledSheet.width * 0.46, scrolledSheet.y + 685, { steps: 12 });
    await page.mouse.up();
    await page.waitForTimeout(400);

    await frameInspector(page, 'Markup');
    await parkPointer(page);
    await page.screenshot({ path: join(OUT, 'desktop-workbench.png') });

    // The watermark of the export, with its settings open. The group stands
    // folded away, so it is opened before the switch in it is thrown.
    await unfoldGroup(page, 'Watermark on export');
    await page.getByLabel('Watermark the exported pages').check();
    await page.waitForTimeout(300);
    await frameInspector(page, 'Watermark on export');
    await parkPointer(page);
    await page.screenshot({ path: join(OUT, 'desktop-watermark.png') });

    // The extract dialog: a page expression and the files it produces.
    await page.getByRole('button', { name: 'Extract pages' }).click();
    await page.waitForSelector('.dialog__panel');
    await page.locator('#extract-expression').fill('1-3, 5, 8-10');
    await page.waitForTimeout(300);
    await parkPointer(page);
    await page.screenshot({ path: join(OUT, 'extract-dialog.png') });

    // The escape key has to leave the dialog; the shot after it would be a
    // lie if the dialog were still standing in front of the workbench.
    await page.keyboard.press('Escape');
    await page.waitForSelector('.dialog__panel', { state: 'detached' });

    // The properties of the document: a title that is written into the export
    // and the button that strips them all.
    await frameInspector(page, 'Properties');
    await page.getByLabel('Title', { exact: true }).fill('Quarterly report');
    await page.getByLabel('Author', { exact: true }).fill('Operations');
    // The caret of the focused field blinks, and a shot that catches it in a
    // different phase is a different picture every time.
    await page.getByLabel('Author', { exact: true }).blur();
    await page.waitForTimeout(300);
    await parkPointer(page);
    await page.screenshot({ path: join(OUT, 'desktop-properties.png') });

    // The fields of the workbench: a radio group and a signature field are
    // drawn onto the page with the drag of a hand, the radio group is renamed
    // in the panel of the form, and the panel names both beside the fields
    // of the source.
    //
    // The two fields stand in the band of the page that the window shows, so
    // the drag of the hand reaches the canvas: a page of a document stands
    // taller than the window, and a rectangle below the fold is drawn by
    // nothing at all.
    await unfoldGroup(page, 'Create fields');
    await page.getByRole('button', { name: /^Radio group/ }).click();
    await dragOnPage(page, RADIO_FIELD);
    await page.waitForSelector('.field--radio');
    await page.getByRole('button', { name: /^Signature field/ }).click();
    await dragOnPage(page, SIGNATURE_FIELD);
    await page.waitForSelector('.field--signature');
    // The panel of the form has to stand open before a field in it can be
    // named: a group that stands folded away holds no name to fill.
    await frameInspector(page, 'Form');
    await page.getByLabel('Name of Radio group').fill('Approved by');
    await page.getByLabel('Name of Radio group').blur();
    await page.waitForTimeout(300);
    await parkPointer(page);
    await page.screenshot({ path: join(OUT, 'desktop-fields.png') });

    // The narrow view: one column, the canvas first.
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(700);
    await frameInspector(page, 'Documents');
    await parkPointer(page);
    await checkNarrowView(page);
    await page.screenshot({ path: join(OUT, 'mobile-workbench.png') });

    // Between a phone and a desk: a tablet in portrait stacks its zones like the
    // phone, half of a wide screen keeps three columns under a toolbar of two
    // rows. The layout is measured at each size before a shot is taken. A page
    // turned onto its side is measured in a window of its own.
    await checkLayout(page);
    await checkTurnedPage(context, BASE, bytes);
    const shoot = async (name, width, height, heading) => {
      await page.setViewportSize({ width, height });
      await page.waitForTimeout(600);
      await frameInspector(page, heading);
      await parkPointer(page);
      await page.screenshot({ path: join(OUT, name) });
    };
    await shoot('tablet-workbench.png', 820, 1180, 'Documents');
    await shoot('half-window-workbench.png', 960, 800, 'Markup');

    // A file that is not a PDF is refused by name, and the document stays as
    // it was.
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.waitForTimeout(600);
    await page.setInputFiles('.toolbar input[type="file"]', {
      name: 'notes.pdf',
      mimeType: 'application/pdf',
      buffer: Buffer.from('A text file that carries the name of a PDF.'),
    });
    await page.locator('.banner').waitFor();
    const message = (await page.locator('.banner').textContent()) ?? '';
    if (!message.startsWith('That file is not a PDF.')) {
      throw new Error(`The refused file is reported as "${message}", not as a file that is not a PDF.`);
    }
    await page.locator('.sheet__canvas').first().waitFor();
    await parkPointer(page);
    await page.screenshot({ path: join(OUT, 'error-banner.png') });

    // The work that is not exported is kept in the browser: a reload brings it
    // back, and a browser without a storage warns and asks before the page is left.
    await checkKeptWork(page, OUT);
    // Work kept on a sealed file waits for its password at the next start: its
    // question and its notice are shot, the notice on a phone as well.
    await checkKeptSealed(browser, BASE, bytes, OUT);
    // The report of a sealed export names the algorithm it wrote and the
    // rights it does not take: shot at the desk and on a phone.
    await checkSealedReport(browser, BASE, bytes, OUT);
    await checkNotKept(browser, BASE, bytes);
    // The switch of the keeping discards the copy, and outlives the page.
    await checkSwitchOff(browser, BASE, bytes);
    // The way out of everything closes the documents and empties the browser.
    await checkClearAll(browser, BASE, bytes);
    // On-page AcroForm touch targets at 393 x 852 (#119) and online help
    // sticky-topbar anchor clearances at desktop and phone (#118).
    await checkFormFieldsTouch(browser, BASE);
    await checkHilfeAnchors(browser, BASE);

    console.log(`[visual-proof] written to ${OUT}`);

    // The pictures of the tree are the ones the proof draws. The tree is only
    // read here: a gate that rewrites the pictures it compares itself with
    // would pass the second time it runs, whatever the tree holds.
    if (target.compare) {
      if (!existsSync(PICTURES)) {
        console.error(
          `[visual-proof] no pictures of the tree for this platform (${PICTURES}). ` +
            'Run "npm run proof:commit" on it once, and read the pictures before you do.',
        );
        process.exitCode = 1;
      } else {
        const differences = comparePictures(OUT, PICTURES);
        if (differences.length > 0) {
          for (const difference of differences) {
            const count = difference.count < 0 ? 'no picture of the tree' : `${difference.count} px`;
            console.error(`[visual-proof] ${difference.name} differs from the tree: ${count}`);
          }
          console.error(
            '[visual-proof] the pictures of the tree are not the ones of this run. ' +
              'Run "npm run proof:commit" to renew them, and read the difference before you do.',
          );
          process.exitCode = 1;
        } else {
          console.log('[visual-proof] the pictures of the tree are the ones of this run.');
        }
      }
    }
  } finally {
    if (browser) await browser.close();
    preview.kill();
    if (target.scratch) rmSync(target.dir, { recursive: true, force: true });
  }
}

await main();
