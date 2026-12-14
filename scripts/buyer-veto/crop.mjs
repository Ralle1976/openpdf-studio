/**
 * scripts/buyer-veto/crop.mjs — the crop the buyer was promised.
 *
 * A crop is a view of the page: the written file carries the box the hand
 * drew as its crop box, the sheet a reader shows is that box, and the words
 * outside it stay in the file — the redaction is the tool that takes words
 * out. The walk arms the crop tool, draws a box on the cover, writes the file
 * and reads the box back with the engine; then it resets the crop and reads
 * the whole sheet back.
 */
import { PDFDocument } from 'pdf-lib';

import { bytesOf, downloadFrom, textsOf } from './harness.mjs';
import { openWith } from './ink.mjs';

/** The title of the cover, which no crop takes out of the file. */
const TITLE = 'QUARTERLY REPORT';

/** The sheet of the cover, in points. */
const SHEET = { width: 595, height: 842 };

/** The box the hand keeps of the cover, in points, measured from the sheet. */
const BOX = { x: 60, y: 80, width: 470, height: 700 };

/** How far the written box may stand from the drawn one, in points. */
const TOLERANCE = 2;

/**
 * The crop flow of the walk.
 */
export async function crop(report, { browser, base, sample }) {
  const context = await browser.newContext({ locale: 'en-US', viewport: { width: 1440, height: 900 } });
  try {
    const page = await openWith(context, base, 'report.pdf', sample);
    let written;

    await report.check('the crop tool takes the drag of a hand', async () => {
      await page.getByRole('button', { name: 'Crop page' }).click();
      const sheet = await page.locator('.sheet__canvas').first().boundingBox();
      if (!sheet) throw new Error('the sheet stands nowhere.');

      const scale = sheet.width / SHEET.width;
      const left = sheet.x + BOX.x * scale;
      const top = sheet.y + (SHEET.height - (BOX.y + BOX.height)) * scale;
      const right = sheet.x + (BOX.x + BOX.width) * scale;
      const bottom = sheet.y + (SHEET.height - BOX.y) * scale;

      await page.mouse.move(left, top);
      await page.mouse.down();
      await page.mouse.move(right, bottom, { steps: 8 });
      await page.mouse.up();
      await page.waitForTimeout(500);

      const marked = await page.locator('.rail__crop').count();
      if (marked !== 1) throw new Error(`${marked} pages are marked as cropped.`);
    });

    await report.check('the written page carries the box the hand drew', async () => {
      const download = await downloadFrom(page, () =>
        page.getByRole('button', { name: 'Export document' }).click(),
      );
      written = await bytesOf(download);
      const doc = await PDFDocument.load(written, { updateMetadata: false });
      const box = doc.getPage(0).getCropBox();
      const off =
        Math.abs(box.x - BOX.x) > TOLERANCE ||
        Math.abs(box.y - BOX.y) > TOLERANCE ||
        Math.abs(box.width - BOX.width) > TOLERANCE ||
        Math.abs(box.height - BOX.height) > TOLERANCE;
      if (off) {
        throw new Error(
          `the written box is ${box.x}, ${box.y}, ${box.width} × ${box.height} and the hand drew ${BOX.x}, ${BOX.y}, ${BOX.width} × ${BOX.height}.`,
        );
      }
      const media = doc.getPage(0).getMediaBox();
      if (media.width !== SHEET.width || media.height !== SHEET.height) {
        throw new Error(`the sheet became ${media.width} × ${media.height}.`);
      }
    });

    await report.check('a crop takes no words out of the file', async () => {
      if (!written) throw new Error('the file was not written.');
      const texts = await textsOf(written);
      if (!texts[0]?.includes(TITLE)) {
        throw new Error(`the cover carries "${texts[0]?.slice(0, 60) ?? 'nothing'}".`);
      }
    });

    await report.check('Reset crop returns the whole sheet to the file', async () => {
      await page.getByRole('button', { name: 'Reset crop' }).click();
      await page.waitForTimeout(300);
      const download = await downloadFrom(page, () =>
        page.getByRole('button', { name: 'Export document' }).click(),
      );
      const doc = await PDFDocument.load(await bytesOf(download), { updateMetadata: false });
      const box = doc.getPage(0).getCropBox();
      if (box.x !== 0 || box.y !== 0 || box.width !== SHEET.width || box.height !== SHEET.height) {
        throw new Error(
          `the written box is ${box.x}, ${box.y}, ${box.width} × ${box.height} after the reset.`,
        );
      }
    });
  } finally {
    await context.close();
  }
}
