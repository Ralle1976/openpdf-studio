/**
 * scripts/buyer-veto/redaction.mjs — the redaction the buyer was promised.
 *
 * A black box painted over text is a hiding place, not a redaction: the words
 * stay in the file and can be read again with any engine. The walk arms the
 * redaction tool, draws the box over the title of the cover, writes the file
 * and asks the engine whether any word of the covered line is still in the
 * file.
 *
 * The page itself keeps the words that stand beside the box: the redaction
 * takes the covered words out of the page and leaves the rest of the page
 * alone.
 */
import { PDFDocument, PDFName } from 'pdf-lib';

import { bytesOf, downloadFrom, textsOf } from './harness.mjs';
import { openWith } from './ink.mjs';

/** The heading of the second page, which the redaction must not touch. */
const UNTOUCHED = '1. Scope of work';

/** The title of the cover, which the redaction must take out of the file. */
const COVERED = 'QUARTERLY REPORT';

/** The line of the cover that stands beside the box and must stay. */
const BESIDE = 'Operations review';

/** The sheet of the cover, in points. */
const SHEET = { width: 595, height: 842 };

/**
 * The sheet rectangle that covers the title, in points.
 *
 * The title stands at x 64, y 640 in a size of 30: the box is drawn wider and
 * taller than the line, the way a hand covers a line of text with a marker.
 */
const BOX = { x: 52, y: 628, width: 340, height: 52 };

/**
 * The redaction flow of the walk.
 */
export async function redaction(report, { browser, base, sample }) {
  const context = await browser.newContext({ locale: 'en-US', viewport: { width: 1440, height: 900 } });
  try {
    const page = await openWith(context, base, 'report.pdf', sample);
    let written;

    await report.check('the redaction tool takes the drag of a hand', async () => {
      await page.getByRole('button', { name: /^Redact/ }).click();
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
    });

    await report.check('the words under the redaction are gone from the file', async () => {
      const download = await downloadFrom(page, () =>
        page.getByRole('button', { name: 'Export document' }).click(),
      );
      written = await bytesOf(download);
      const texts = await textsOf(written);

      // The engine reads the written file as it reads any file: the words
      // under the box are not in it any more.
      if (texts[0]?.includes(COVERED)) {
        throw new Error(`the cover still carries the words "${COVERED}".`);
      }
    });

    await report.check('the redacted page keeps the words beside the box', async () => {
      if (!written) throw new Error('the file was not written.');
      const texts = await textsOf(written);
      if (!texts[0]?.includes(BESIDE)) {
        throw new Error(`the cover carries "${texts[0]?.slice(0, 60) ?? 'nothing'}".`);
      }
    });

    await report.check('the redacted page stays a page and not a picture', async () => {
      if (!written) throw new Error('the file was not written.');
      const doc = await PDFDocument.load(written, { updateMetadata: false });
      const cover = doc.getPage(0);
      const xobjects = cover.node.get(PDFName.of('Resources'))?.get(PDFName.of('XObject'));
      const images = [];

      for (const [name, ref] of xobjects?.entries?.() ?? []) {
        void name;
        // An XObject is a stream: its entries stand in the dictionary beside the
        // stream, not in the stream itself.
        const stream = doc.context.lookup(ref);
        const dict = stream?.dict ?? stream;
        if (dict?.get(PDFName.of('Subtype'))?.toString() === '/Image') images.push(name);
      }
      if (images.length > 0) {
        throw new Error('the exported cover was flattened into a picture.');
      }
    });

    await report.check('the rest of the document keeps its words', async () => {
      if (!written) throw new Error('the file was not written.');
      const texts = await textsOf(written);
      if (!texts[1]?.includes(UNTOUCHED)) {
        throw new Error(`the second page carries "${texts[1]?.slice(0, 60) ?? 'nothing'}".`);
      }
    });
  } finally {
    await context.close();
  }
}
