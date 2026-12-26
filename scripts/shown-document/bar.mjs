/**
 * scripts/shown-document/bar.mjs — the version of the build in the bar.
 *
 * The bar names the version of the build on the start screen at every width,
 * and with a document wherever the zones lie beside each other. Where they
 * stack, a bar with a document leaves it out.
 */
import { join } from 'node:path';

import { sampleDocument } from '../visual-proof/sample-document.mjs';
import { PHONE, demand, shoot, versionOf } from './view.mjs';

/** The windows of the start screen, from a phone lying on its side to a large desk. */
const START_WINDOWS = [
  [852, 393],
  [393, 852],
  [820, 1180],
  [1180, 820],
  [1920, 1080],
  [2560, 1440],
];

/** Windows with a document whose zones lie beside each other, with the desk left out. */
const DOCUMENT_WINDOWS = [
  [800, 600],
  [1024, 768],
  [1180, 820],
];

/** The words of the version of a build: the number of the release, and the commit it was built from. */
const VERSION = /^v\d+\.\d+\.\d+ #[0-9a-f]{7}$/;

/** Opens a window of the given shape, with a document or without, and returns the page and its context. */
async function openWindow(browser, BASE, [width, height], sample) {
  // A window of the shape of a phone is emulated as one: the bar is laid out for a touch.
  const phone = Math.min(width, height) <= 430;
  const context = await browser.newContext({
    locale: 'en-US',
    viewport: { width, height },
    hasTouch: phone,
    isMobile: phone,
  });
  const page = await context.newPage();
  await page.goto(BASE, { waitUntil: 'networkidle' });
  if (sample) {
    await page.setInputFiles('.toolbar input[type="file"]', {
      name: 'report.pdf',
      mimeType: 'application/pdf',
      buffer: sample,
    });
    await page.waitForSelector('.sheet__canvas');
  }
  return { context, page };
}

/** The walk along the bar; returns the windows in which the version was read and hit. */
export async function versionInTheBar(report, browser, BASE, OUT) {
  const sample = await sampleDocument();
  const seen = [];
  await report.check('the version of the build stands in the bar wherever the zones lie beside each other', async () => {
    const walks = [
      [START_WINDOWS, null, (width) => width === 852 || width === 393],
      [DOCUMENT_WINDOWS, sample, (width) => width === 800 || width === 1024],
    ];
    for (const [windows, document, picture] of walks) {
      for (const window of windows) {
        const [width, height] = window;
        const { context, page } = await openWindow(browser, BASE, window, document);
        try {
          const version = await versionOf(page);
          demand(VERSION.test(version.text), `the bar reads "${version.text}" at ${width}x${height}.`);
          demand(version.read && version.hit, `the version ${version.text} is not read and hit at ${width}x${height}.`);
          seen.push(`${width}x${height}${document ? ' with a document' : ''}`);
          if (picture(width)) {
            await shoot(page, join(OUT, `version-${width}x${height}${document ? '-document' : ''}.png`));
          }
        } finally {
          await context.close();
        }
      }
    }

    // Where the zones stack, the bar with a document leaves the version out on purpose.
    const { context, page } = await openWindow(browser, BASE, [PHONE.width, PHONE.height], sample);
    try {
      const version = await versionOf(page);
      demand(!version.read, `the version ${version.text} stands in the stacked bar beside a document.`);
    } finally {
      await context.close();
    }
  });
  return seen;
}
