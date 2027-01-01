#!/usr/bin/env node
/**
 * scripts/book-view-proof.mjs — the picture of the book view.
 *
 * The suite names the place of every page while two pages are shown (AT-Y02,
 * AT-Y06), but it names classes: the tree it runs in lays nothing out, and no
 * line of two pages stands behind the names. This script builds the bundle,
 * opens a document in a real browser and measures where the pages lie — at a
 * desk and on a phone, with six pages of one size, and with six pages of two
 * shapes whose spreads are not equally wide: a page that lies on its side has
 * to hold its own beside an upright one, and the widest spread has to fit the
 * canvas although the document opens on a narrower one (AT-Y10).
 *
 * The pictures are written into `docs/visual-proof-book/`:
 *
 *   book-desktop.png         two pages beside each other
 *   book-desktop-cover.png   the first page alone, the pages after it in pairs
 *   book-phone.png           two pages beside each other in the width of a phone
 *   book-mixed.png           a page lying on its side beside an upright one, in
 *                            a document whose spreads are not equally wide
 *
 * Run it with `node scripts/book-view-proof.mjs`. `--out <dir>` writes the
 * files somewhere else.
 */
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

import { PDFDocument, StandardFonts } from 'pdf-lib';
import { chromium } from 'playwright';

import { openWith } from './buyer-veto/ink.mjs';
import { sampleDocument } from './visual-proof/sample-document.mjs';
import { DETERMINISTIC, SILENT } from './visual-proof/pictures.mjs';
import { freePort, waitForServer } from './visual-proof/server.mjs';
import { parkPointer } from './visual-proof/steps.mjs';

// The desk and the phone, at the sizes the pictures of the tree are taken at.
const DESKTOP = { width: 1440, height: 900 };
const PHONE = { width: 390, height: 844 };

/** What a zoom rounded to a tenth of a percent may be off by; more is a defect. */
const TOLERANCE = 1;

/**
 * How far the spread the fit was made for may miss the room. The zoom is named
 * in tenths of a percent and is never rounded over the room (§12): a spread of
 * two pages lying on their side, 1684 pt, leaves up to 2.5 px of it unused.
 */
const FIT = 2.5;

/**
 * How far a seated page may lie from its place. The canvas seats the page by
 * the size it counts for it, and the paint rounds that size to the pixel.
 */
const SEAT = 2;

/** The places of the six pages of the sample: three spreads, and with the cover the cover and the last page alone. */
const SPREADS = ['left', 'right', 'left', 'right', 'left', 'right'];
const WITH_COVER = ['alone', 'left', 'right', 'left', 'right', 'alone'];

/**
 * Six pages of two shapes, in three kinds of spread: one lying on its side
 * beside an upright one, two upright, and two lying on their side — the widest
 * spread, which is not the one the document opens on. The fit has to take it,
 * or the canvas scrolls sideways.
 */
async function mixedDocument() {
  const doc = await PDFDocument.create();
  const sans = await doc.embedFont(StandardFonts.HelveticaBold);
  const shapes = [
    [842, 595],
    [595, 842],
    [595, 842],
    [595, 842],
    [842, 595],
    [842, 595],
  ];
  shapes.forEach(([width, height], at) => {
    const page = doc.addPage([width, height]);
    page.drawText(`Page ${at + 1}`, { x: 64, y: height - 104, size: 24, font: sans });
  });
  // The date of the file is part of its bytes, and the status bar names the
  // size: a file of the clock reads 1.8 KB in one run and 1.9 KB in the next.
  doc.setCreationDate(new Date('2026-01-01T00:00:00.000Z'));
  doc.setModificationDate(new Date('2026-01-01T00:00:00.000Z'));
  return Buffer.from(await doc.save());
}

/** Where the pages lie, read out of the page itself. */
async function laid(page) {
  return page.evaluate(() => {
    const port = document.querySelector('.canvas');
    const stack = document.querySelector('.canvas__pages');
    if (!port || !stack) throw new Error('The page shows no canvas.');
    const box = (node) => {
      const { left, right, top, bottom, width, height } = node.getBoundingClientRect();
      return { left, right, top, bottom, width, height };
    };
    const style = getComputedStyle(stack);
    const inset = (side) => Number.parseFloat(side) || 0;
    const padding = {
      left: inset(style.paddingLeft),
      right: inset(style.paddingRight),
      top: inset(style.paddingTop),
      bottom: inset(style.paddingBottom),
    };
    const places = [...stack.querySelectorAll('.canvas__slot')].map((slot) => ({
      place:
        [...slot.classList].find((name) => name.startsWith('canvas__slot--'))?.slice('canvas__slot--'.length) ??
        'column',
      ...box(slot),
    }));
    const { top, height } = port.getBoundingClientRect();
    return {
      two: stack.classList.contains('canvas__pages--two'),
      gap: inset(style.columnGap),
      sideways: port.scrollWidth - port.clientWidth,
      room: {
        width: port.clientWidth - padding.left - padding.right,
        height: port.clientHeight - padding.top - padding.bottom,
      },
      edge: box(stack).left + padding.left,
      ceiling: top + padding.top,
      middle: top + height / 2,
      places,
    };
  });
}

/**
 * Where the page does not lie as the canvas seats it, and nothing where it
 * does: the first page at the top edge of the room, any other under the middle.
 */
function seated(view, at) {
  const slot = view.places[at];
  if (!slot) return [`the canvas shows no page ${at + 1}`];
  const off = at === 0 ? slot.top - view.ceiling : slot.top + slot.height / 2 - view.middle;
  if (Math.abs(off) <= SEAT) return [];
  return [
    at === 0
      ? `page 1 starts ${Math.round(Math.abs(off))} px ${off < 0 ? 'above' : 'below'} the top edge of the room`
      : `page ${at + 1} lies ${Math.round(Math.abs(off))} px off the middle`,
  ];
}

/**
 * What is wrong with the way the pages lie, one line each, and nothing where
 * all is well.
 *
 * `places` names the place of every page, in their order. `fitted` names the
 * first page of the widest spread: what lies beside it has to fill the room of
 * the canvas, the gap included — the fit takes the widest spread, so no spread
 * of the document is wider than the canvas.
 */
function wrongWith(view, places, fitted) {
  const wrong = [];
  const shown = view.places.map((slot) => slot.place);
  if (!view.two) wrong.push('the stack shows its pages one under the other');
  if (shown.join(', ') !== places.join(', ')) wrong.push(`the pages lie as ${shown.join(', ')}`);

  const near = (one, other) => Math.abs(one - other) <= TOLERANCE;
  const middle = view.edge + view.room.width / 2;

  for (let at = 0; at < view.places.length; at += 1) {
    const first = view.places[at];
    const alone = first.place === 'alone';
    const second = alone ? first : view.places[at + 1];
    if (!alone && (first.place !== 'left' || second?.place !== 'right')) {
      wrong.push(`page ${at + 1} lies as ${first.place} beside ${second?.place ?? 'nothing'}`);
      continue;
    }
    const name = alone ? `page ${at + 1}` : `pages ${at + 1} and ${at + 2}`;
    const breadth = (alone ? first.width * 2 : first.width + second.width) + view.gap;
    if (!near((first.left + second.right) / 2, middle)) {
      wrong.push(`${name} ${alone ? 'stands' : 'lie'} ${Math.round(Math.abs((first.left + second.right) / 2 - middle))} px off the middle`);
    }
    if (at === fitted && Math.abs(breadth - view.room.width) > FIT) {
      wrong.push(`${name} take ${Math.round(breadth)} px in a room of ${Math.round(view.room.width)} px`);
    }
    if (alone) continue;

    if (!near(first.top, second.top)) {
      wrong.push(`${name} do not share a top edge: ${Math.round(second.top - first.top)} px apart`);
    }
    if (!near(second.left - first.right, view.gap)) {
      wrong.push(
        `the gap between ${name} is ${(second.left - first.right).toFixed(1)} px, the stack names ${view.gap} px`,
      );
    }
    if (first.left < view.edge - TOLERANCE || second.right > view.edge + view.room.width + TOLERANCE) {
      wrong.push(`${name} do not lie inside the canvas`);
    }
    at += 1;
  }
  if (view.sideways > 0) wrong.push(`the canvas scrolls sideways by ${view.sideways} px`);
  return wrong;
}

/** The buttons of the book view that are smaller than a finger reaches. */
async function smallButtons(page, names) {
  const small = [];
  for (const name of names) {
    const box = await page.getByRole('button', { name }).boundingBox();
    if (!box) {
      small.push(`the page shows no button "${name}"`);
    } else if (box.width < 43.5 || box.height < 43.5) {
      small.push(`"${name}" is ${Math.round(box.width)} x ${Math.round(box.height)} px`);
    }
  }
  return small;
}

/** How many lines the ribbon of the operations needs. */
function ribbonLines(page) {
  return page.evaluate(
    () =>
      new Set(
        [...document.querySelectorAll('.toolbar__ops button')].map((button) => Math.round(button.getBoundingClientRect().top)),
      ).size,
  );
}

/** Presses a button of the ribbon and lets the pages take their places. */
async function press(page, name) {
  await page.getByRole('button', { name }).click();
  await page.waitForTimeout(400);
}

/** Shoots a page with the pointer parked where it hovers nothing, from the top of the workbench. */
async function shoot(page, path) {
  await parkPointer(page);
  // On a phone the workbench itself scrolls, and pressing a button of the
  // ribbon may have moved it. The canvas keeps the place it stands in.
  await page.evaluate(() => {
    for (const node of document.querySelectorAll('*')) {
      if (node.scrollTop > 0 && !node.classList.contains('canvas')) node.scrollTop = 0;
    }
  });
  await page.waitForTimeout(250);
  await page.screenshot({ path });
}

async function statusCheck(page, expectedPage, expectedSpread, spreadVisible) {
  const problems = [];
  const active = (await page.getByTestId('active-page').textContent())?.trim() ?? '';
  if (active !== expectedPage) {
    problems.push(`active-page reads "${active}" instead of "${expectedPage}"`);
  }
  const indicator = page.getByTestId('spread-indicator');
  const text = (await indicator.textContent())?.trim() ?? '';
  if (text !== expectedSpread) {
    problems.push(`spread-indicator reads "${text}" instead of "${expectedSpread}"`);
  }
  const visible = await indicator.isVisible();
  if (visible !== spreadVisible) {
    problems.push(`spread-indicator is ${visible ? 'visible' : 'hidden'} (expected ${spreadVisible ? 'visible' : 'hidden'})`);
  }
  // The strip ends before the padding of the bar, not at its outer edge: the
  // link to the source stands between the two. What the bar does when it is
  // too narrow for its readings is measured by scripts/bands-proof.mjs.
  const measure = await page.locator('.status__measure').boundingBox();
  const status = await page.locator('.status').boundingBox();
  const padding = await page.locator('.status').evaluate((node) => Number.parseFloat(getComputedStyle(node).paddingRight));
  if (measure && status && measure.right > status.right - padding + 0.5) {
    problems.push(
      `measure strip runs into the padding of the status bar (${Math.round(measure.right)} > ${Math.round(status.right - padding)})`,
    );
  }
  return problems;
}

/**
 * Measures the sample of six pages: three spreads, then the cover alone.
 *
 * `pictures` names the picture of each way, where one is wanted.
 */
async function proveTheSample(page, OUT, pictures, place) {
  const isPhone = place === 'on the phone';
  const lines = await ribbonLines(page);
  await press(page, 'Two pages');
  const spreads = await laid(page);
  const problems = [
    ...wrongWith(spreads, SPREADS, 0),
    ...seated(spreads, 0),
    ...(await smallButtons(page, ['Two pages', 'Cover page'])),
    ...(await statusCheck(page, 'Pages 1–2 / 6', 'Spread 1 / 3', !isPhone)),
  ];
  if (pictures.spreads) await shoot(page, join(OUT, pictures.spreads));

  await press(page, 'Cover page');
  const cover = await laid(page);
  problems.push(
    ...wrongWith(cover, WITH_COVER, 0),
    ...seated(cover, 0),
    ...(await statusCheck(page, 'Page 1 / 6', 'Spread 1 / 4', !isPhone)),
  );
  // The two buttons have to fit the lines the ribbon had without them: a line
  // more is taken off the canvas.
  const withCover = await ribbonLines(page);
  if (withCover !== lines) problems.push(`the ribbon needs ${withCover} lines with the cover offered, ${lines} without`);
  if (pictures.cover) await shoot(page, join(OUT, pictures.cover));

  // A page from the middle of the document, shown one under the other, then two
  // beside each other: it stays under the middle. The sheets have to lie at
  // their new size the moment the way changes — a sheet that keeps the size of
  // the paint that is over seats the page where that paint stood.
  await press(page, 'Two pages');
  await page.evaluate(() => document.querySelector('.canvas [data-position="3"]')?.scrollIntoView({ block: 'center' }));
  await page.waitForTimeout(500);
  await press(page, 'Two pages');
  const again = await laid(page);
  problems.push(...wrongWith(again, WITH_COVER, -1), ...seated(again, 3));

  if (problems.length > 0) throw new Error(`${place}: ${problems.join('; ')}.`);
  console.log(
    `${place}: the spread is ${Math.round(spreads.places[0].width + spreads.places[1].width + spreads.gap)} px wide ` +
      `in a room of ${Math.round(spreads.room.width)} px, the pages ${spreads.gap} px apart, ` +
      `and the canvas scrolls ${spreads.sideways} px sideways; the cover stands alone, ` +
      `the two buttons leave the ribbon its ${lines} lines, ` +
      `and the active page keeps its place when the way of lying changes.`,
  );
}

async function main() {
  const outIndex = process.argv.indexOf('--out');
  const OUT = resolve(outIndex > -1 ? (process.argv[outIndex + 1] ?? '') : 'docs/visual-proof-book');
  mkdirSync(OUT, { recursive: true });
  // The bundle is built into a scratch directory outside the tree, the way
  // the proof of the tree does: the run leaves the tree as it found it.
  const SCRATCH = mkdtempSync(join(tmpdir(), 'openpdf-book-'));
  const PORT = await freePort();
  const BASE = `http://localhost:${PORT}/`;

  // The picture has to show the code of this working tree, not a bundle that
  // was built earlier. The command lock of Vite refuses a second build for a
  // tree, and the suite runs the proof of the tree at the same time: this build
  // writes into a directory of its own and takes nothing from that one.
  const build = spawn(
    process.execPath,
    [
      'node_modules/vite/bin/vite.js',
      'build',
      '--outDir',
      SCRATCH,
      '--emptyOutDir',
      '--bypass-lock',
    ],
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
    const sample = await sampleDocument();

    const desk = await browser.newContext({ locale: 'en-US', viewport: DESKTOP });
    try {
      const page = await openWith(desk, BASE, 'report.pdf', sample);
      await proveTheSample(
        page,
        OUT,
        { spreads: 'book-desktop.png', cover: 'book-desktop-cover.png' },
        'at the desk',
      );
    } finally {
      await desk.close();
    }

    const mixed = await browser.newContext({ locale: 'en-US', viewport: DESKTOP });
    try {
      const page = await openWith(mixed, BASE, 'sheets.pdf', await mixedDocument());
      await press(page, 'Two pages');
      const shapes = await laid(page);
      // The third spread, two pages lying on their side, is the widest.
      const problems = wrongWith(shapes, ['left', 'right', 'left', 'right', 'left', 'right'], 4);
      await shoot(page, join(OUT, 'book-mixed.png'));
      if (problems.length > 0) throw new Error(`among pages of two shapes: ${problems.join('; ')}.`);
      const widest = shapes.places[4];
      console.log(
        'among pages of two shapes: every spread shares a top edge, ' +
          `the widest spread fills the room in ${Math.round(widest.width + shapes.places[5].width)} px ` +
          `of ${Math.round(shapes.room.width)} px, and the canvas scrolls ${shapes.sideways} px sideways.`,
      );
    } finally {
      await mixed.close();
    }

    const phone = await browser.newContext({ locale: 'en-US', viewport: PHONE, hasTouch: true, isMobile: true });
    try {
      const page = await openWith(phone, BASE, 'report.pdf', sample);
      await proveTheSample(page, OUT, { spreads: 'book-phone.png' }, 'on the phone');
    } finally {
      await phone.close();
    }
  } finally {
    if (browser) await browser.close();
    preview.kill();
  }

  console.log(`The pictures are in ${OUT}.`);
}

await main();
