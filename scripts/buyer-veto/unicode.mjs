/**
 * scripts/buyer-veto/unicode.mjs — the words of a foreign alphabet.
 *
 * The standard fonts of the format carry the Latin alphabet and a handful of
 * its marks: an export of Cyrillic or Greek ink used to die on the first
 * sign of it. This walk writes such ink with the tools of the workbench - a
 * watermark, a Bates prefix - and asks whether the words stand in the file
 * the reader reads, drawn by a font the file carries.
 */
import { PDFDict, PDFDocument, PDFName, PDFStream } from 'pdf-lib';

import { bytesOf, downloadFrom, fontNames, textsOf } from './harness.mjs';
import { openWith } from './ink.mjs';

/** The word the watermark writes. */
const MARK = 'Проверено';

/** The prefix the Bates stamp writes. */
const PREFIX = 'Π-';

/** The word of the Chinese alphabet the watermark writes. */
const CHINESE = '机密文件';

/** The words of the alphabet whose letters join, and the face that draws them. */
const ARABIC = 'وثيقة سرية';
const ARABIC_FACE = 'OpenPDFArabic';

/** The sign neither the standard fonts nor the carried faces carry. */
const REFUSED = '✓';

/** A quiet report of Latin alone, so the walk has a file to open. */
async function plainDocument() {
  const doc = await PDFDocument.create();
  const page = doc.addPage([595, 842]);
  page.drawText('Quarterly report', { x: 64, y: 700, size: 24 });
  return Buffer.from(await doc.save());
}

/** The ink of a foreign alphabet in the file the workbench writes. */
export async function unicode(report, { browser, base, sample }) {
  void sample;
  const written = await plainDocument();
  const context = await browser.newContext({ locale: 'en-US', viewport: { width: 1440, height: 900 } });
  try {
    const page = await openWith(context, base, 'report.pdf', written);
    // The panels of the export live in folded groups of the inspector: the
    // walk opens them the way a hand folds a sheet of the inspector open.
    await page.locator('summary', { hasText: 'Bates numbering' }).click();
    await page.locator('summary', { hasText: 'Watermark on export' }).click();
    let file;

    await report.check(
      'the watermark and the Bates prefix of a foreign alphabet are drawn',
      async () => {
        await page.getByLabel('Watermark the exported pages').check();
        await page.getByLabel('Watermark text').fill(MARK);
        await page.getByLabel('Stamp pages with a Bates number').check();
        await page.getByLabel('Bates prefix').fill(PREFIX);
        const download = await downloadFrom(page, () =>
          page.getByRole('button', { name: 'Export document' }).click(),
        );
        file = await bytesOf(download);
        const texts = await textsOf(file);
        if (!texts[0]?.includes(MARK)) {
          throw new Error(`the sheet carries "${texts[0]?.trim().slice(0, 30) ?? 'nothing'}".`);
        }
        if (!texts.some((text) => text.includes(PREFIX))) {
          throw new Error(`the Bates stamp carries no "${PREFIX}" prefix.`);
        }
      },
    );

    await report.check('the watermark of the Chinese alphabet is drawn', async () => {
      await page.getByLabel('Watermark text').fill(CHINESE);
      const download = await downloadFrom(page, () =>
        page.getByRole('button', { name: 'Export document' }).click(),
      );
      const chinese = await bytesOf(download);
      const texts = await textsOf(chinese);
      if (!texts.some((text) => text.includes(CHINESE))) {
        throw new Error(`the sheet carries "${texts[0]?.trim().slice(0, 30) ?? 'nothing'}".`);
      }
    });

    await report.check('the watermark of the alphabet whose letters join is drawn', async () => {
      await page.getByLabel('Watermark text').fill(ARABIC);
      const download = await downloadFrom(page, () =>
        page.getByRole('button', { name: 'Export document' }).click(),
      );
      const arabic = await bytesOf(download);
      const texts = await textsOf(arabic);
      if (!texts.some((text) => text.includes(ARABIC))) {
        throw new Error(`the sheet carries "${texts[0]?.trim().slice(0, 30) ?? 'nothing'}".`);
      }
      const faces = await fontNames(arabic);
      if (!faces.some((name) => name.includes(ARABIC_FACE))) {
        throw new Error('the file carries no face of the alphabet whose letters join.');
      }
    });

    await report.check('the file carries the font that draws the words', async () => {
      if (!file) throw new Error('the file was not written.');
      const doc = await PDFDocument.load(file, { updateMetadata: false });
      let embedded = false;
      for (const [, object] of doc.context.enumerateIndirectObjects()) {
        if (!(object instanceof PDFDict)) continue;
        if (object.lookupMaybe(PDFName.of('FontFile2'), PDFStream)) embedded = true;
      }
      if (!embedded) throw new Error('the file carries no font program of its own.');
    });

    await report.check('the sign no font carries refuses the export and names itself', async () => {
      await page.getByLabel('Watermark text').fill(`${MARK} ${REFUSED}`);
      await page.getByRole('button', { name: 'Export document' }).click();
      await page.getByText('cannot draw').waitFor({ timeout: 10000 });
    });
  } finally {
    await context.close();
  }
}
