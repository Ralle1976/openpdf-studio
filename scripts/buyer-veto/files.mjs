/**
 * scripts/buyer-veto/files.mjs — the files the workbench writes.
 *
 * Every file that leaves the workbench is read back with the engine: the
 * number of its pages, the order of them and the ink that was burned into it.
 * A file that carries something else than what the buyer saw is a veto.
 */
import { bytesOf, downloadFrom, downloadsFrom, pagesOf, textsOf } from './harness.mjs';
import { unfoldGroup } from '../visual-proof/steps.mjs';

/** The mark of the watermark, as it is written into the file. */
const MARK = 'CONFIDENTIAL';

/**
 * The radio button of one scope of the watermark.
 *
 * The panel carries the word of the scope twice once the scope is a range:
 * once on the radio and once on the field. The radio is named by its own row.
 */
function scopeRadio(page, label) {
  return page.locator('.watermarkpanel__radio', { hasText: label }).locator('input');
}

/** The pages that carry the mark, as the engine reads them. */
async function markedPages(bytes) {
  const texts = await textsOf(bytes);
  return texts.map((text, index) => (text.includes(MARK) ? index + 1 : 0)).filter(Boolean);
}

/**
 * The exports of the working document.
 */
export async function exports(report, { browser, base, sample }) {
  const context = await browser.newContext({ locale: 'en-US', viewport: { width: 1440, height: 900 } });
  try {
    const page = await context.newPage();
    await page.goto(base, { waitUntil: 'networkidle' });
    await page.setInputFiles('.toolbar input[type="file"]', {
      name: 'report.pdf',
      mimeType: 'application/pdf',
      buffer: sample,
    });
    await page.waitForSelector('.sheet__canvas');

    await report.check('four exports in a row carry a counter from the second one on', async () => {
      const names = [];
      for (let round = 0; round < 4; round += 1) {
        const download = await downloadFrom(page, () =>
          page.getByRole('button', { name: 'Export document' }).click(),
        );
        names.push(download.suggestedFilename());
      }
      const expected = [
        'report-edited.pdf',
        'report-edited-2.pdf',
        'report-edited-3.pdf',
        'report-edited-4.pdf',
      ];
      if (names.join(', ') !== expected.join(', ')) {
        throw new Error(`the exports are named ${names.join(', ')}.`);
      }
    });

    await report.check('the exported file carries the pages of the document', async () => {
      const download = await downloadFrom(page, () =>
        page.getByRole('button', { name: 'Export document' }).click(),
      );
      const bytes = await bytesOf(download);
      const pages = await pagesOf(bytes);
      if (pages !== 6) throw new Error(`the export has ${pages} pages and not six.`);
    });

    await report.check('the mark of the watermark stands on the pages its scope names', async () => {
      await unfoldGroup(page, 'Watermark on export');
      await page.getByLabel('Watermark the exported pages').check();
      await page.getByLabel('Watermark text').fill(MARK);
      await page.waitForTimeout(300);

      const scopes = [
        ['All pages', [1, 2, 3, 4, 5, 6]],
        ['Even pages', [2, 4, 6]],
        ['Odd pages', [1, 3, 5]],
      ];
      for (const [label, expected] of scopes) {
        await scopeRadio(page, label).click();
        await page.waitForTimeout(200);
        const download = await downloadFrom(page, () =>
          page.getByRole('button', { name: 'Export document' }).click(),
        );
        const marked = await markedPages(await bytesOf(download));
        if (marked.join(',') !== expected.join(',')) {
          throw new Error(`with the scope "${label}" the mark stands on the pages ${marked.join(', ')}.`);
        }
      }

      await scopeRadio(page, 'Page range').click();
      await page.getByLabel('Watermark page range').fill('2-4');
      await page.waitForTimeout(200);
      const download = await downloadFrom(page, () =>
        page.getByRole('button', { name: 'Export document' }).click(),
      );
      const marked = await markedPages(await bytesOf(download));
      if (marked.join(',') !== '2,3,4') {
        throw new Error(`with the range 2-4 the mark stands on the pages ${marked.join(', ')}.`);
      }

      await page.getByLabel('Watermark the exported pages').uncheck();
      await page.waitForTimeout(300);
      const downloadWithout = await downloadFrom(page, () =>
        page.getByRole('button', { name: 'Export document' }).click(),
      );
      const none = await markedPages(await bytesOf(downloadWithout));
      if (none.length > 0) {
        throw new Error(`without a watermark the mark stands on the pages ${none.join(', ')}.`);
      }
    });
  } finally {
    await context.close();
  }
}

/**
 * The counter of the export, when the page is loaded afresh.
 *
 * A context of its own, because the counter of a page that has already
 * exported would carry the exports of the walk before it.
 */
export async function counter(report, { browser, base, sample }) {
  const context = await browser.newContext({ locale: 'en-US', viewport: { width: 1440, height: 900 } });
  try {
    const page = await context.newPage();
    await page.goto(base, { waitUntil: 'networkidle' });
    await page.setInputFiles('.toolbar input[type="file"]', {
      name: 'report.pdf',
      mimeType: 'application/pdf',
      buffer: sample,
    });
    await page.waitForSelector('.sheet__canvas');

    await report.check('the counter of the export stays in memory when keeping is off', async () => {
      const first = await downloadFrom(page, () =>
        page.getByRole('button', { name: 'Export document' }).click(),
      );
      const firstName = first.suggestedFilename();

      await page.reload({ waitUntil: 'networkidle' });
      await page.waitForSelector('[data-testid="empty-state"]');
      const persisted = await page.evaluate(() => window.localStorage.getItem('openpdf-studio-export-count'));
      if (persisted !== null) {
        throw new Error(`the export counter persisted in localStorage while keeping was off: ${persisted}`);
      }
      await page.setInputFiles('.toolbar input[type="file"]', {
        name: 'report.pdf',
        mimeType: 'application/pdf',
        buffer: sample,
      });
      await page.waitForSelector('.sheet__canvas');
      const second = await downloadFrom(page, () =>
        page.getByRole('button', { name: 'Export document' }).click(),
      );
      const secondName = second.suggestedFilename();
      if (secondName !== firstName || secondName !== 'report-edited.pdf') {
        throw new Error(
          `expected "${firstName}" ("report-edited.pdf") after reload with keeping off, got "${secondName}".`,
        );
      }
    });

    await report.check('the counter of the export survives a reload of the page when keeping is on', async () => {
      const keptPage = await context.newPage();
      await keptPage.goto(base, { waitUntil: 'networkidle' });
      await keptPage.getByRole('switch', { name: 'Keep unsaved work in this browser' }).click();
      await keptPage.setInputFiles('.toolbar input[type="file"]', {
        name: 'report.pdf',
        mimeType: 'application/pdf',
        buffer: sample,
      });
      await keptPage.waitForSelector('.sheet__canvas');
      const first = await downloadFrom(keptPage, () =>
        keptPage.getByRole('button', { name: 'Export document' }).click(),
      );
      const firstName = first.suggestedFilename();

      await keptPage.reload({ waitUntil: 'networkidle' });
      await keptPage.waitForSelector('[data-testid="empty-state"]');
      await keptPage.setInputFiles('.toolbar input[type="file"]', {
        name: 'report.pdf',
        mimeType: 'application/pdf',
        buffer: sample,
      });
      await keptPage.waitForSelector('.sheet__canvas');
      const second = await downloadFrom(keptPage, () =>
        keptPage.getByRole('button', { name: 'Export document' }).click(),
      );
      const secondName = second.suggestedFilename();
      if (secondName === firstName) {
        throw new Error(
          `the second export of the same document is named "${secondName}" and carries no counter of its own.`,
        );
      }
      if (secondName !== 'report-edited-2.pdf') {
        throw new Error(`the second export of the same document is named "${secondName}".`);
      }
      await keptPage.close();
    });
  } finally {
    await context.close();
  }
}

/**
 * The pages that leave the workbench as files of their own.
 */
export async function pages(report, { browser, base, sample }) {
  const context = await browser.newContext({ locale: 'en-US', viewport: { width: 1440, height: 900 } });
  try {
    const page = await context.newPage();
    await page.goto(base, { waitUntil: 'networkidle' });
    await page.setInputFiles('.toolbar input[type="file"]', {
      name: 'report.pdf',
      mimeType: 'application/pdf',
      buffer: sample,
    });
    await page.waitForSelector('.sheet__canvas');

    await report.check('a split at the fourth page writes two files of three pages', async () => {
      await page.getByRole('button', { name: 'Split document' }).click();
      await page.waitForSelector('.dialog__panel');
      await page.locator('#split-separator').fill('4');
      await page.waitForTimeout(300);
      const downloads = await downloadsFrom(page, 2, () =>
        page.getByRole('button', { name: 'Split and export' }).click(),
      );
      const counts = [];
      for (const download of downloads) counts.push(await pagesOf(await bytesOf(download)));
      if (counts.join(',') !== '3,3') {
        throw new Error(`the parts have ${counts.join(' and ')} pages and not three and three.`);
      }
      await page.keyboard.press('Escape');
      await page.waitForSelector('.dialog__panel', { state: 'detached' });
    });

    await report.check('an extract of "1-3, 5" writes one file of four pages, in order', async () => {
      await page.getByRole('button', { name: 'Extract pages' }).click();
      await page.waitForSelector('.dialog__panel');
      await page.locator('#extract-expression').fill('1-3, 5');
      await page.waitForTimeout(300);
      const download = await downloadFrom(page, () =>
        page.getByRole('button', { name: 'Extract & export' }).click(),
      );
      const bytes = await bytesOf(download);
      const count = await pagesOf(bytes);
      if (count !== 4) throw new Error(`the extract has ${count} pages and not four.`);
      const texts = await textsOf(bytes);
      const first = texts[0] ?? '';
      if (!first.includes('QUARTERLY')) {
        throw new Error('the first page of the extract is not the first page of the document.');
      }
      if ((texts[3] ?? '').includes('QUARTERLY')) {
        throw new Error('the extract carries the first page twice.');
      }
      await page.keyboard.press('Escape');
      await page.waitForSelector('.dialog__panel', { state: 'detached' });
    });
  } finally {
    await context.close();
  }
}

/**
 * The merge of two documents.
 */
export async function merge(report, { browser, base, sample }) {
  const context = await browser.newContext({ locale: 'en-US', viewport: { width: 1440, height: 900 } });
  try {
    const page = await context.newPage();
    await page.goto(base, { waitUntil: 'networkidle' });
    await page.setInputFiles('.toolbar input[type="file"]', {
      name: 'first.pdf',
      mimeType: 'application/pdf',
      buffer: sample,
    });
    await page.waitForSelector('.sheet__canvas');
    await page.setInputFiles('.toolbar input[type="file"]', {
      name: 'second.pdf',
      mimeType: 'application/pdf',
      buffer: sample,
    });
    await page.waitForFunction(
      () => document.querySelectorAll('[aria-label="Open documents"] li').length > 1,
      undefined,
      { timeout: 15000 },
    );

    await report.check('two documents merge into one file of twelve pages', async () => {
      await page.getByRole('button', { name: 'Merge documents' }).click();
      await page.waitForSelector('.dialog__panel');
      await page.waitForTimeout(300);
      const download = await downloadFrom(page, () =>
        page.getByRole('button', { name: 'Merge and export' }).click(),
      );
      const bytes = await bytesOf(download);
      const count = await pagesOf(bytes);
      if (count !== 12) throw new Error(`the merge has ${count} pages and not twelve.`);
    });
  } finally {
    await context.close();
  }
}
