#!/usr/bin/env node
/**
 * scripts/bands-proof.mjs — the bands of the ribbon and the room of the status bar.
 *
 * Two things of the workbench were written down as prose and drifted from the
 * tree: the bands of window widths in which the two buttons of the book view
 * cost the ribbon a line (§12), and what fits the status bar. This proof
 * measures both in a real browser, in English and in German:
 *
 * - the lines of the ribbon at every width from 320 to 2560 px, in a flat
 *   window, in a tall one and at a desk; the bands where two pages cost a line
 *   have to be the bands `BANDS` names, the ones §12 names;
 * - the room of the status bar at the windows where it was too narrow — with a
 *   document of three-digit pages, with the cover and a tool armed, with the
 *   warning that nothing is kept and with the reading that the work is kept;
 * - the bar while a file of 600 pages is written: the progress lies in the
 *   bar, and its button is reached where it stands and ends the export.
 *
 * Run it with `npm run proof:bands`. The tree is left as it was found.
 */
import { spawn } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { PDFDocument, StandardFonts } from 'pdf-lib';
import { chromium } from 'playwright';

import { openWith } from './buyer-veto/ink.mjs';
import { namedBands, sameBands, sweepRibbon, TO } from './visual-proof/ribbon-bands.mjs';
import { DETERMINISTIC, SILENT } from './visual-proof/pictures.mjs';
import { sampleDocument } from './visual-proof/sample-document.mjs';
import { BAR, CANCEL_REACHED, barProblems } from './visual-proof/status-room.mjs';
import { freePort, waitForServer } from './visual-proof/server.mjs';

/** The tongues the proof speaks. */
const TONGUES = ['en-US', 'de-DE'];

/** The heights of the sweep: a flat window, a tall phone and a desk. */
const HEIGHTS = [440, 844, 900];

/**
 * The bands where two pages cost the ribbon a line — the first and the last
 * width, and the lines the ribbon needs with one page and with two — as §12
 * names them. A word of the ribbon that changes width moves a band, and this
 * table has to move with it. A flat window reads the ribbon another way than a
 * tall one; a tall one and a desk read it the same.
 */
const BANDS = {
  'en-US': {
    440: [
      [500, 525, 2, 3],
      [970, 1017, 1, 2],
      [1489, 1596, 1, 2],
    ],
    844: [
      [709, 756, 2, 3],
      [1489, 1596, 1, 2],
    ],
  },
  'de-DE': {
    440: [
      [500, 525, 2, 3],
      [970, 1017, 1, 2],
      [1751, 1850, 1, 2],
    ],
    844: [
      [838, 844, 2, 3],
      [854, 895, 2, 3],
      [1751, 1850, 1, 2],
    ],
  },
};
/** The 900 px high window reads the ribbon like the 844 px high one — except in German,
 * where the band at 900 px runs wider than at 844 px. */
for (const bands of Object.values(BANDS)) bands[900] = bands[844];
BANDS['de-DE'][900] = [
  [838, 871, 2, 3],
  [1751, 1850, 1, 2],
];

/** The windows the bar is measured in: the phones, the three columns and two desks. */
const WINDOWS = [
  { width: 360, height: 740, phone: true },
  { width: 390, height: 844, phone: true },
  { width: 800, height: 600 },
  { width: 960, height: 800 },
  { width: 1024, height: 768 },
  { width: 1366, height: 768 },
];

/** The windows a file is written in: a desk, three columns and a phone. */
const EXPORTS = [
  { width: 1024, height: 768 },
  { width: 800, height: 600 },
  { width: 390, height: 844, phone: true },
];

/** The cover, as the ribbon names it in a tongue. */
const COVER = { 'en-US': 'Cover page', 'de-DE': 'Deckblatt' };

/**
 * The states that make the order itself the question — the two the
 * cross-audit of the QA measured: a reading under `hidden` gave way there, one
 * under `shown` stood. Keyed by window, tongue and state, the way
 * `proveTheBar` names them.
 */
const YIELDED = {
  '800x600 de-DE: two pages with the cover and a tool armed': { hidden: ['hint'], shown: [] },
  '800x600 de-DE: two pages with the cover, a tool armed and nothing kept': { hidden: ['hint', 'privacy', 'spread'], shown: ['warning'] },
  '360x740 de-DE: two pages with the cover, a tool armed and the work kept': { hidden: ['zoom'], shown: ['kept'] },
};

/** A document of `count` A4 pages with `lines` lines of text on each. */
async function pages(count, lines) {
  const doc = await PDFDocument.create();
  const sans = await doc.embedFont(StandardFonts.Helvetica);
  for (let at = 0; at < count; at += 1) {
    const page = doc.addPage([595, 842]);
    for (let line = 0; line < lines; line += 1) {
      page.drawText(`Page ${at + 1}, line ${line + 1}: a quarterly report of the operations`, {
        x: 64,
        y: 790 - line * 16,
        size: 11,
        font: sans,
      });
    }
  }
  return Buffer.from(await doc.save());
}

const newContext = (browser, locale, size) =>
  browser.newContext(
    size.phone
      ? { locale, viewport: { width: size.width, height: size.height }, hasTouch: true, isMobile: true }
      : { locale, viewport: { width: size.width, height: size.height } },
  );

/** The readings a state was expected to give way or to keep, and did not. */
function expectedOf(bar, state) {
  const wanted = YIELDED[state.key];
  if (!wanted) return [];
  return [
    ...wanted.hidden.filter((name) => bar[name] && !bar[name].hidden).map((name) => `the ${name} stood`),
    ...wanted.shown.filter((name) => !bar[name] || bar[name].hidden).map((name) => `the ${name} gave way`),
  ];
}

/** Measures the bar in every state that makes it narrow, at one window. */
async function proveTheBar(browser, base, locale, size, bytes, keeping, problems) {
  const context = await newContext(browser, locale, size);
  try {
    const page = await context.newPage();
    await page.goto(base, { waitUntil: 'networkidle' });
    if (keeping) await page.getByRole('switch').first().click();
    await page.setInputFiles('.toolbar input[type="file"]', {
      name: 'report.pdf',
      mimeType: 'application/pdf',
      buffer: bytes,
    });
    await page.waitForSelector('.sheet__canvas');
    await page.waitForTimeout(300);
    const at = `${size.width}x${size.height} ${locale}`;
    const inWords = `${size.width} x ${size.height} in ${locale}`;
    const measure = async (state) => {
      const bar = await page.evaluate(BAR);
      const found = [...barProblems(bar), ...expectedOf(bar, { key: `${at}: ${state}` })];
      if (found.length > 0) problems.push(`${inWords}, ${state}: ${found.join('; ')}.`);
    };
    await measure('a document of 120 pages');
    await page.keyboard.press('Control+2');
    await page.waitForTimeout(300);
    await page.getByRole('button', { name: COVER[locale] }).click();
    await page.waitForTimeout(200);
    await measure('two pages with the cover');
    await page.keyboard.press('h');
    await page.waitForTimeout(200);
    await measure('two pages with the cover and a tool armed');
    await page.keyboard.press('r');
    const reading = keeping ? '[data-testid="kept-indicator"]' : '[data-testid="keep-warning"]';
    await page.waitForSelector(reading, { timeout: 8000 });
    await measure(keeping ? 'two pages with the cover, a tool armed and the work kept' : 'two pages with the cover, a tool armed and nothing kept');
  } finally {
    await context.close();
  }
}

/** Measures the bar while a file is written, and takes the way out. */
async function proveTheExport(browser, base, locale, size, bytes, problems) {
  const context = await newContext(browser, locale, size);
  const where = `${size.width} x ${size.height} in ${locale}`;
  try {
    const page = await openWith(context, base, 'report.pdf', bytes);
    const waiting = page.waitForSelector('[data-testid="status-export-progress"]', { timeout: 90_000 });
    await page.keyboard.press('Control+s');
    await waiting;
    const bar = await page.evaluate(BAR);
    const found = barProblems(bar);
    if (!bar.export || bar.export.hidden) found.push('the bar shows no progress');
    else if (bar.export.h > bar.bar.b - bar.bar.t) {
      found.push(`the progress is ${bar.export.h} px high in a bar of ${bar.bar.b - bar.bar.t} px`);
    }
    const reached = await page.evaluate(CANCEL_REACHED);
    if (reached) found.push(reached);
    // The button is pressed the way a hand presses it, and the export ends.
    await page.locator('.status__export .btn').click({ timeout: 30_000 });
    const ended = await page
      .waitForSelector('[data-testid="status-export-progress"]', { state: 'detached', timeout: 30_000 })
      .then(() => true)
      .catch(() => false);
    if (!ended) found.push('the export went on after its button was pressed');
    found.push(...barProblems(await page.evaluate(BAR)).map((problem) => `after the export: ${problem}`));
    if (found.length > 0) problems.push(`the export at ${where}: ${found.join('; ')}.`);
    else console.log(`[bands-proof] the export at ${where}: the progress lies in the bar, and its button is reached and ends the export.`);
  } finally {
    await context.close();
  }
}

/**
 * Runs jobs side by side, at most `atOnce` at a time: every job opens a
 * context of its own, and the contexts share nothing.
 */
async function together(jobs, atOnce) {
  const queue = [...jobs];
  const workers = Array.from({ length: Math.min(atOnce, queue.length) }, async () => {
    while (queue.length > 0) await queue.shift()();
  });
  await Promise.all(workers);
}

async function main() {
  // The bundle is built into a scratch directory, the way the proof of the
  // book view builds it: the run leaves the tree as it found it.
  const SCRATCH = mkdtempSync(join(tmpdir(), 'openpdf-bands-'));
  const PORT = await freePort();
  const BASE = `http://localhost:${PORT}/`;
  const build = spawn(
    process.execPath,
    ['node_modules/vite/bin/vite.js', 'build', '--outDir', SCRATCH, '--emptyOutDir', '--bypass-lock'],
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

  const problems = [];
  let browser;
  try {
    await waitForServer(BASE, preview);
    browser = await chromium.launch({
      headless: true,
      args: ['--disable-partial-raster', ...DETERMINISTIC, ...SILENT],
    });
    const sample = await sampleDocument();

    const sweeps = await Promise.all(
      TONGUES.flatMap((locale) =>
        HEIGHTS.map(async (height) => {
          const context = await browser.newContext({ locale, viewport: { width: TO, height } });
          try {
            return { locale, height, bands: await sweepRibbon(context, BASE, sample, locale, height) };
          } finally {
            await context.close();
          }
        }),
      ),
    );
    for (const { locale, height, bands } of sweeps) {
      const documented = BANDS[locale][height].map(([from, to, one, two]) => ({ from, to, one, two }));
      console.log(`[bands-proof] ${locale}, ${height} px high: two pages cost the ribbon a line in ${namedBands(bands)}.`);
      if (!sameBands(bands, documented)) {
        problems.push(
          `the bands of the ribbon in ${locale} at ${height} px are ${namedBands(bands)}, and §12 names ${namedBands(documented)}`,
        );
      }
    }

    const many = await pages(120, 2);
    const bars = TONGUES.flatMap((locale) =>
      WINDOWS.flatMap((size) => [false, true].map((keeping) => () => proveTheBar(browser, BASE, locale, size, many, keeping, problems))),
    );
    await together(bars, 6);
    console.log(
      `[bands-proof] the status bar: nothing leaves the bar at ${WINDOWS.length} windows in both tongues, with three-digit pages, the cover, a tool armed, nothing kept and the work kept.`,
    );

    const heavy = await pages(600, 60);
    const exports = TONGUES.flatMap((locale) =>
      EXPORTS.map((size) => () => proveTheExport(browser, BASE, locale, size, heavy, problems)),
    );
    await together(exports, 3);
  } finally {
    if (browser) await browser.close();
    preview.kill();
  }

  if (problems.length > 0) {
    for (const problem of problems) console.error(`[bands-proof] ${problem}`);
    console.error(`[bands-proof] ${problems.length} problem(s) found.`);
    process.exitCode = 1;
  } else {
    console.log('[bands-proof] the bands of the ribbon are the ones §12 names, in both tongues and at three heights.');
  }
}

await main();
