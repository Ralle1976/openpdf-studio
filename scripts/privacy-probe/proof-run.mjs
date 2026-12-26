/**
 * scripts/privacy-probe/proof-run.mjs — the proof of a picture, driven in a browser.
 *
 * The pixel proof is the one part of the workbench that asks its origin for
 * something after the bundle is loaded: the engine that reads a written picture
 * and its language data travel beside the bundle and are taken from the origin
 * when a page is written as its picture (§8 of the wall). A probe that never
 * writes a picture measures nothing of it. Every request a proof run makes has
 * to be seen to be held to the origin (AT-V05), so this module makes a page
 * that is only a picture, covers a line of it the way a hand does and writes
 * the file — and reads what the run asked for and what it left behind.
 */
import { PDFDocument } from 'pdf-lib';

import { bytesOf, textsOf } from '../buyer-veto/harness.mjs';
import { dragOnPage } from '../visual-proof/steps.mjs';
import { browserState, PREFERENCES, watchBeacons, watchNetwork } from './registers.mjs';

/** The name of the switch of the keeping. */
const SWITCH = 'Keep unsaved work in this browser';

/** The page of the scan, in points: a sheet of A4. */
const SHEET = { width: 595, height: 842 };

/** Two pixels for every point of the page, the way the export writes a page. */
const PIXELS = 2;

/**
 * The words of the scan: a title and lines of fourteen points on a leading of
 * sixteen, the way a letter is set. The third line is the one the box covers.
 */
const TITLE = 'Invoice 2026-0417';
const TITLE_FONT = 'bold 56px Arial, sans-serif';
const LINE_FONT = '28px Arial, sans-serif';
const LINES = [
  'Harbor Trading Ltd, pier four',
  'The harbour fee of the night is paid in cash.',
  'Reference ORCHID-7731 names the account.',
  'The crane of pier four is paid by the hour.',
  'Every line of this page was scanned from paper.',
  'Nothing of this page is text: it was scanned.',
];

/** Where the lines stand, in pixels of the scan from its top: the first baseline and the pitch of the rest. */
const FIRST_BASELINE = 330;
const LINE_PITCH = 32;
const COVERED = 2;

/**
 * The rectangle that covers the line, in the points of the page measured from
 * its bottom left — the way the workbench counts them. It stands five pixels
 * above the capitals of the line and five below its tails: the line beside it
 * above and the line beside it below each stay whole inside the band of sixteen
 * points that the proof reads to measure the page.
 */
const COVERED_BASELINE = FIRST_BASELINE + COVERED * LINE_PITCH;
const BOX = {
  x: 40,
  y: SHEET.height - (COVERED_BASELINE + 11) / PIXELS,
  width: SHEET.width - 80,
  height: 18,
};

/**
 * How long one write may take: the proof starts an engine and reads a page
 * within budgets of its own, and a slow machine takes longer for both.
 */
const WRITE_BUDGET_MS = 120_000;

/** What the banner says of a picture the proof read back. */
const PROVEN = 'The picture was proven by reading it back';

/** What the proof takes from the origin: the worker of the engine and the data of its two languages. */
const ASSETS = ['/ocr/engine/worker.min.js', '/ocr/lang/eng.traineddata.gz', '/ocr/lang/deu.traineddata.gz'];

/** The core of the engine, which the worker takes out of the folder of the engine. */
const CORE = /\/ocr\/engine\/tesseract-core[^/]*\.wasm\.js$/;

/**
 * What a host can lack or hand over wrongly, made before the request reaches
 * the server. The proof has to name what is missing, and the export waits
 * (AT-V04). An answer is given where the fault is not an absent file.
 */
const FAULTS = [
  {
    name: 'a proof without its language data names what is missing, and writes no file',
    on: '**/ocr/lang/*.traineddata.gz',
    said: /language data \((eng|deu)\)/,
  },
  {
    name: 'a proof whose language data is not what it claims to be names it, and writes no file',
    on: '**/ocr/lang/*.traineddata.gz',
    said: /language data \((eng|deu)\).*not what it claims to be/,
    answer: { status: 200, contentType: 'application/octet-stream', body: 'not the data' },
  },
  {
    name: 'a proof without its engine names what is missing, and writes no file',
    on: '**/ocr/engine/**',
    said: /engine/i,
  },
];

/**
 * A scanned page: a PDF of one page that carries nothing but a picture.
 *
 * The words of a scan are pixels, so no cut can take them out of the page: the
 * export writes the page as its picture and proves it by reading it back. The
 * page is drawn on a canvas of the browser itself, and nothing is asked of the
 * network for it.
 */
export async function scannedDocument(context) {
  const paper = await context.newPage();
  let png;
  try {
    png = await paper.evaluate(
      async ({ width, height, title, titleFont, lineFont, lines, first, pitch }) => {
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const brush = canvas.getContext('2d');
        brush.fillStyle = '#ffffff';
        brush.fillRect(0, 0, width, height);
        brush.fillStyle = '#101010';
        brush.font = titleFont;
        brush.fillText(title, 96, 190);
        brush.font = lineFont;
        for (const [index, line] of lines.entries()) {
          brush.fillText(line, 96, first + index * pitch);
        }
        return canvas.toDataURL('image/png').slice('data:image/png;base64,'.length);
      },
      {
        width: SHEET.width * PIXELS,
        height: SHEET.height * PIXELS,
        title: TITLE,
        titleFont: TITLE_FONT,
        lineFont: LINE_FONT,
        lines: LINES,
        first: FIRST_BASELINE,
        pitch: LINE_PITCH,
      },
    );
  } finally {
    await paper.close();
  }

  const doc = await PDFDocument.create();
  const page = doc.addPage([SHEET.width, SHEET.height]);
  const picture = await doc.embedPng(Buffer.from(png, 'base64'));
  page.drawImage(picture, { x: 0, y: 0, width: SHEET.width, height: SHEET.height });
  return Buffer.from(await doc.save());
}

/**
 * Opens the scan in the page and covers a line of it, the way a hand does: the
 * tool of the redaction is taken, and the box is drawn with a drag.
 */
async function coverLine(page, scan) {
  await page.setInputFiles('.toolbar input[type="file"]', {
    name: 'scan.pdf',
    mimeType: 'application/pdf',
    buffer: scan,
  });
  await page.waitForSelector('.sheet__canvas');
  await page.getByRole('button', { name: /^Redact/ }).click();
  await dragOnPage(page, BOX);
}

/**
 * Writes the covered scan and waits for the file. Returns its bytes, what the
 * banner said of the picture, and how long the write took from the click.
 *
 * A proof that refuses says so in the banner of the error, and no file comes:
 * the wait for the file stands against that banner, so a refusal is read by
 * its word instead of by the budget running out.
 */
async function write(page) {
  const began = Date.now();
  const refusal = page.locator('.banner[role="alert"]');
  const waiting = page.waitForEvent('download', { timeout: WRITE_BUDGET_MS }).catch(() => null);
  const said = refusal
    .waitFor({ timeout: WRITE_BUDGET_MS })
    .then(() => refusal.innerText(), () => '');
  await page.getByRole('button', { name: 'Export document' }).click();
  const outcome = await Promise.race([
    waiting.then((download) => ({ download })),
    said.then((text) => ({ text })),
  ]);
  if (!outcome.download) {
    throw new Error(
      outcome.text
        ? `no file was written: the page says "${outcome.text}".`
        : 'no file and no word came within the budget of the write.',
    );
  }
  const written = await bytesOf(outcome.download);
  const banner = page.locator('[data-testid="export-warning"]');
  await banner.waitFor();
  return { bytes: written, said: await banner.innerText(), took: Date.now() - began };
}

/**
 * Clicks the export of a covered scan and waits for the refusal. Returns what
 * the banner of the error said and how many files were written. The page is
 * watched a moment longer than the answer, because a refusal that still writes
 * the file a moment later is the failure the criterion names.
 */
async function refuse(page) {
  const files = [];
  page.on('download', (download) => files.push(download));
  const banner = page.locator('.banner[role="alert"]');
  const arrived = page.waitForEvent('download', { timeout: WRITE_BUDGET_MS }).catch(() => null);
  await page.getByRole('button', { name: 'Export document' }).click();
  await Promise.race([arrived, banner.waitFor({ timeout: WRITE_BUDGET_MS })]);
  await page.waitForTimeout(1500);
  return { said: (await banner.count()) > 0 ? await banner.innerText() : '', files: files.length };
}

/**
 * The proof run in a browser that keeps nothing: a first visitor writes a page
 * that is only a picture, and the run is held to the origin, to reading alone
 * and to leaving nothing behind. Then the two things a host can lack are taken
 * from the origin, and the export has to be refused by name.
 */
export async function checkProofRun(report, { browser, base, network, scan }) {
  // The walk speaks to the English workbench; a browser takes the language of
  // the machine it stands on, so the walk pins its own.
  const context = await browser.newContext({ locale: 'en-US', viewport: { width: 1440, height: 900 } });
  await watchBeacons(context, network);
  try {
    const page = await context.newPage();
    watchNetwork(page, network);
    await page.goto(base, { waitUntil: 'networkidle' });
    await coverLine(page, scan);
    const mark = network.requests.length;

    let written;
    await report.check('a page that is only a picture is written, and the proof says it read it back', async () => {
      written = await write(page);
      if (!written.said.includes(PROVEN)) throw new Error(`the banner says "${written.said}".`);
      // The page took the way of the picture: its words are pixels, and no text of the file carries them.
      const texts = await textsOf(written.bytes);
      if ((texts[0] ?? '').trim() !== '') {
        throw new Error(`the written page carries a text: "${texts[0].slice(0, 60)}".`);
      }
    });

    const asked = network.requests.slice(mark);
    console.log(
      `the proof run asked ${asked.length} requests and took ${((written?.took ?? 0) / 1000).toFixed(1)} s from the click to the file.`,
    );

    await report.check('the proof run asks its own origin alone, and only reads', async () => {
      if (asked.length === 0) throw new Error('the run asked nothing: no proof ran.');
      const sent = asked.filter((request) => request.method !== 'GET');
      if (sent.length > 0) throw new Error(`the run sent ${sent[0].method} ${sent[0].url}.`);
      const origin = new URL(base).origin;
      const outside = asked.filter((request) => new URL(request.url).origin !== origin);
      if (outside.length > 0) throw new Error(`the run asked ${outside[0].url}.`);
    });

    await report.check('the proof takes its engine and its language data from the origin', async () => {
      // The address is joined the way the browser joins it: the base ends in
      // a slash and the asset begins with one, and a plain concatenation made
      // a doubled slash that no request ever matched.
      for (const asset of ASSETS) {
        if (!asked.some((request) => request.url === new URL(asset, base).href)) {
          throw new Error(`the run did not ask the origin for ${asset}.`);
        }
      }
      if (!asked.some((request) => CORE.test(request.url))) {
        throw new Error('the run did not ask the origin for the core of the engine.');
      }
    });

    await report.check('a first visitor who writes a picture keeps nothing of the proof in the browser', async () => {
      const state = await browserState(page);
      const kept = Object.keys(state.entries).filter((key) => !PREFERENCES.includes(key));
      if (kept.length > 0) throw new Error(`the local storage holds ${JSON.stringify(kept)}.`);
      if (state.records !== 0) throw new Error(`${state.records} record(s) stand in the indexed store after a proof run.`);
      if (state.workers !== 0) throw new Error(`${state.workers} service worker(s) registered.`);
    });

    for (const fault of FAULTS) {
      const lacking = await context.newPage();
      watchNetwork(lacking, network);
      await lacking.route(fault.on, (route) => route.fulfill(fault.answer ?? { status: 404, body: '' }));
      await lacking.goto(base, { waitUntil: 'networkidle' });
      await coverLine(lacking, scan);
      await report.check(fault.name, async () => {
        const { said, files } = await refuse(lacking);
        if (files > 0) throw new Error(`${files} file(s) were written beside the refusal.`);
        if (!said) throw new Error('the page said nothing: no refusal was named.');
        if (!fault.said.test(said)) throw new Error(`the banner says "${said}".`);
        console.log(`without what the fault takes: ${said}`);
      });
      await lacking.close();
    }
  } finally {
    await context.close();
  }
}

/**
 * The proof run in a browser that keeps work: the proof is the one part of the
 * export that could keep a cache of its own, so the stores are read before the
 * run and after it. Then the way out of everything is walked once more.
 */
export async function checkKeptProof(report, { browser, base, network, scan }) {
  const context = await browser.newContext({ locale: 'en-US', viewport: { width: 1440, height: 900 } });
  await watchBeacons(context, network);
  const questions = [];
  try {
    const page = await context.newPage();
    watchNetwork(page, network);
    page.on('dialog', (dialog) => {
      questions.push(dialog.message());
      void dialog.accept();
    });
    await page.goto(base, { waitUntil: 'networkidle' });
    await page.getByRole('switch', { name: SWITCH }).click();
    await coverLine(page, scan);
    const before = await browserState(page);
    const mark = network.requests.length;

    // The write stands inside the check: a proof that is refused here is a
    // red check with its word, not a walk that ends before the clear-out.
    await report.check('the proof adds no store to a browser that keeps work', async () => {
      const written = await write(page);
      if (!written.said.includes(PROVEN)) throw new Error(`the banner says "${written.said}".`);
      const asked = network.requests.slice(mark);
      if (!asked.some((request) => request.url === new URL(ASSETS[0], base).href)) {
        throw new Error('no proof ran: the engine was not asked for.');
      }
      const after = await browserState(page);
      const opened = after.databases.filter((name) => !before.databases.includes(name));
      if (opened.length > 0) throw new Error(`the proof opened ${JSON.stringify(opened)}.`);
      const kept = Object.keys(after.entries).filter(
        (key) => !(key in before.entries) && !PREFERENCES.includes(key) && key !== 'openpdf-studio-export-count',
      );
      if (kept.length > 0) throw new Error(`the proof wrote ${JSON.stringify(kept)} into the local storage.`);
    });

    // A turn of the page after the write: the way out asks only about work
    // that stands nowhere else, and the write put the work of the proof into
    // its file. The turn is kept in the browser, as the work of the proof was
    // a moment ago — so the clear-out has a kept record to take with it.
    await page.getByRole('button', { name: 'Rotate page clockwise' }).click();
    await page.locator('[data-testid="kept-indicator"]').waitFor();
    await page.waitForTimeout(800);
    const held = await browserState(page);
    await page.getByRole('button', { name: 'Close everything and clear this browser' }).click();
    await page.waitForSelector('[data-testid="empty-state"]');

    await report.check('the way out of everything leaves nothing of a proof run behind', async () => {
      if (held.records === 0) {
        throw new Error('nothing was kept before the clear: the stores of an empty walk were measured twice.');
      }
      if (!questions.some((message) => message.includes('throw away what is kept in this browser'))) {
        throw new Error(`the clear-out asked ${JSON.stringify(questions)}.`);
      }
      const state = await browserState(page);
      const kept = Object.keys(state.entries).filter((key) => !PREFERENCES.includes(key));
      if (kept.length > 0) throw new Error(`the local storage holds ${JSON.stringify(kept)} after the clear.`);
      if (state.records !== 0) throw new Error(`${state.records} record(s) stayed in the indexed store.`);
      if (state.workers !== 0) throw new Error(`${state.workers} service worker(s) registered.`);
    });
  } finally {
    await context.close();
  }
}
