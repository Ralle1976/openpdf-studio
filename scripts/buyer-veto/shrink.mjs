/**
 * scripts/buyer-veto/shrink.mjs — the words that stay while the pictures
 * shrink.
 *
 * A scanned page is a picture in the file, and the compression that writes
 * every page as a picture takes the words with it. The mode of images takes
 * the other road: only the pictures of the pages are written again, and the
 * words stay words (AT-X81). The walk drives the built bundle the way a hand
 * does and asks the questions the buyer asks:
 *
 *   - the export at Off carries the words and the picture whole;
 *   - the export at Medium with "Keep the words" keeps the words, the file is
 *     smaller, and the picture in the file has fewer pixels;
 *   - the export at Medium without "Keep the words" leaves no words: the
 *     trade the panel promises is the trade the file keeps.
 */
import { deflateSync } from 'node:zlib';

import { PDFDocument, PDFName, PDFNumber, PDFRawStream, StandardFonts, rgb } from 'pdf-lib';

import { bytesOf, downloadFrom, textsOf } from './harness.mjs';
import { unfoldGroup } from '../visual-proof/steps.mjs';

/** The words the walk reads back out of the written files. */
const WORDS = 'The quarter in pictures, and the words that stay.';

/** The checksum the format of a picture asks of every piece of it. */
function crc32(bytes) {
  if (!crc32.table) {
    crc32.table = new Int32Array(256);
    for (let n = 0; n < 256; n += 1) {
      let c = n;
      for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      crc32.table[n] = c;
    }
  }
  let crc = -1;
  for (const byte of bytes) crc = (crc >>> 8) ^ crc32.table[(crc ^ byte) & 0xff];
  return (crc ^ -1) >>> 0;
}

/** One piece of a picture: its length, its kind, its bytes, its checksum. */
function chunkOf(type, data) {
  const head = Buffer.alloc(8);
  head.writeUInt32BE(data.length, 0);
  head.write(type, 4, 'ascii');
  const tail = Buffer.alloc(4);
  tail.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), data])), 0);
  return Buffer.concat([head, data, tail]);
}

/**
 * A picture of noise, in the format the workbench reads: the bytes are
 * different from their neighbours, so no writer of files can fold them, and
 * the compression has real pixels to shrink.
 */
function noisePng(width, height) {
  const raw = Buffer.alloc(height * (1 + width * 3));
  let seed = 0x2f6e2b1;
  for (let row = 0; row < height; row += 1) {
    const at = row * (1 + width * 3);
    raw[at] = 0;
    for (let column = 0; column < width * 3; column += 1) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      raw[at + 1 + column] = seed >>> 24;
    }
  }
  const head = Buffer.alloc(13);
  head.writeUInt32BE(width, 0);
  head.writeUInt32BE(height, 4);
  head[8] = 8;
  head[9] = 2;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunkOf('IHDR', head),
    chunkOf('IDAT', deflateSync(raw)),
    chunkOf('IEND', Buffer.alloc(0)),
  ]);
}

/** The document of the walk: words beside a picture of noise, wide as a sheet. */
async function documentOf() {
  const doc = await PDFDocument.create();
  const helv = await doc.embedFont(StandardFonts.Helvetica);
  const picture = await doc.embedPng(noisePng(2000, 1200));
  const page = doc.addPage([595, 842]);
  page.drawImage(picture, { x: 0, y: 0, width: 595, height: 357 });
  page.drawText(WORDS, { x: 64, y: 700, size: 14, font: helv, color: rgb(0.11, 0.13, 0.17) });
  return Buffer.from(await doc.save());
}

/** The widest picture a written file carries, in pixels. */
async function widestPicture(bytes) {
  const doc = await PDFDocument.load(bytes);
  let widest = 0;
  for (const [, object] of doc.context.enumerateIndirectObjects()) {
    if (!(object instanceof PDFRawStream)) continue;
    const subtype = object.dict.get(PDFName.of('Subtype'));
    if (!(subtype instanceof PDFName) || subtype.asString() !== '/Image') continue;
    const width = object.dict.get(PDFName.of('Width'));
    if (width instanceof PDFNumber) widest = Math.max(widest, width.asNumber());
  }
  return widest;
}

/** Whether the words of the walk stand in a written file. */
async function carriesWords(bytes) {
  return (await textsOf(bytes)).some((text) => text.includes(WORDS));
}

/**
 * The walk of the shrinking pictures: one file dropped, three exports read
 * against each other.
 */
export async function shrink(report, { browser, base }) {
  // The walk speaks to the English workbench; a browser takes the language of
  // the machine it stands on, so the walk pins its own.
  const context = await browser.newContext({ locale: 'en-US', viewport: { width: 1440, height: 900 } });
  try {
    const page = await context.newPage();
    await page.goto(base, { waitUntil: 'networkidle' });
    await page.setInputFiles('.toolbar input[type="file"]', {
      name: 'pictures.pdf',
      mimeType: 'application/pdf',
      buffer: await documentOf(),
    });
    await page.waitForSelector('.sheet__canvas');
    await unfoldGroup(page, 'Export');

    const plain = await bytesOf(
      await downloadFrom(page, async () => {
        await page.getByLabel('Compression of the export').selectOption('off');
        await page.getByRole('button', { name: 'Export document' }).click();
      }),
    );
    await report.check('the export at Off carries the words and the picture whole', async () => {
      if (!(await carriesWords(plain))) throw new Error('the words of the page are not in the file.');
      const width = await widestPicture(plain);
      if (width < 2000) throw new Error(`the picture of the page stands at ${width} pixels.`);
    });

    const kept = await bytesOf(
      await downloadFrom(page, async () => {
        await page.getByLabel('Compression of the export').selectOption('medium');
        await page.getByLabel('Keep the words').check();
        await page.getByRole('button', { name: 'Export document' }).click();
      }),
    );
    await report.check('the export with the words kept shrinks the file', async () => {
      if (!(await carriesWords(kept))) {
        throw new Error('the words of the page are not in the file any more.');
      }
      if (kept.length >= plain.length) {
        throw new Error(`the file grew from ${plain.length} to ${kept.length} bytes.`);
      }
      const width = await widestPicture(kept);
      if (width >= 2000) throw new Error(`the picture of the page still stands at ${width} pixels.`);
    });

    const painted = await bytesOf(
      await downloadFrom(page, async () => {
        await page.getByLabel('Keep the words').uncheck();
        await page.getByRole('button', { name: 'Export document' }).click();
      }),
    );
    await report.check('the export without the words leaves none', async () => {
      if (await carriesWords(painted)) {
        throw new Error('the pages became pictures, and the words are still in the file.');
      }
    });
  } finally {
    await context.close();
  }
}
