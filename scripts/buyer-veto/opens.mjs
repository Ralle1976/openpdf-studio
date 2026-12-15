/**
 * scripts/buyer-veto/opens.mjs — the way a document is opened.
 *
 * The first screen, the open workbench and the dialog that stands open: a
 * file is dropped on the page, and the page has to take the drop, open what
 * can be opened and refuse what cannot be opened.
 */
import { dropFile, dropsTaken, fileOnDisk, reachOf, watchDrops } from './harness.mjs';

/** The number of documents the workbench holds. */
function documentCount(page) {
  return page.locator('[aria-label="Open documents"] li').count();
}

/**
 * The first screen: the drop area of a hand that has no document yet.
 */
export async function firstScreen(report, { browser, base, sample, scratch }) {
  const context = await browser.newContext({ locale: 'en-US', viewport: { width: 1440, height: 900 } });
  try {
    const page = await context.newPage();
    await page.goto(base, { waitUntil: 'networkidle' });
    await watchDrops(page);

    const pdf = fileOnDisk(scratch, 'dropped.pdf', sample, 'application/pdf');
    const text = fileOnDisk(
      scratch,
      'notes.txt',
      Buffer.from('A text file that carries the name of a PDF.'),
      'text/plain',
    );
    const area = await reachOf(page.getByLabel('Drop a PDF here or choose a file'));

    await report.check('a PDF dropped on the first screen opens it', async () => {
      await dropFile(context, page, pdf, area.x, area.y);
      await page.waitForSelector('.sheet__canvas', { timeout: 15000 });
      const name = (await page.locator('.toolbar__name').textContent()) ?? '';
      if (!name.includes('dropped.pdf')) {
        throw new Error(`the toolbar names "${name}" and not the file that was dropped.`);
      }
      const measure = (await page.locator('[data-testid="active-page"]').textContent()) ?? '';
      if (!measure.includes('1 / 6')) {
        throw new Error(`the status bar reads "${measure}" and not the first page of six.`);
      }
    });

    await report.check('the first screen takes every drop, so the browser stays on the page', async () => {
      const taken = await dropsTaken(page);
      const over = taken.find((entry) => entry.name === 'dragover');
      const drop = taken.find((entry) => entry.name === 'drop');
      if (!over?.taken) throw new Error('the page did not take the drag.');
      if (!drop?.taken) throw new Error('the page did not take the drop.');
    });

    await report.check('a file that is not a PDF, dropped on the open workbench, is refused by name', async () => {
      const before = await documentCount(page);
      const sheet = await reachOf(page.locator('.sheet__canvas').first());
      await dropFile(context, page, text, sheet.x, sheet.y);
      await page.locator('.banner').waitFor({ timeout: 10000 });
      const message = (await page.locator('.banner').textContent()) ?? '';
      if (!message.includes('That file is not a PDF.')) {
        throw new Error(`the banner reads "${message}" and not the refusal of a file that is not a PDF.`);
      }
      if ((await documentCount(page)) !== before) {
        throw new Error('a document was opened for a file that is not a PDF.');
      }
    });
  } finally {
    await context.close();
  }
}

/**
 * The open workbench: a file is dropped on a document that is already open.
 */
export async function openWorkbench(report, { browser, base, sample, scratch }) {
  const context = await browser.newContext({ locale: 'en-US', viewport: { width: 1440, height: 900 } });
  try {
    const page = await context.newPage();
    await page.goto(base, { waitUntil: 'networkidle' });
    await watchDrops(page);
    await page.setInputFiles('.toolbar input[type="file"]', {
      name: 'first.pdf',
      mimeType: 'application/pdf',
      buffer: sample,
    });
    await page.waitForSelector('.sheet__canvas');

    const pdf = fileOnDisk(scratch, 'second.pdf', sample, 'application/pdf');

    await report.check('a PDF dropped on the open workbench opens and becomes the working document', async () => {
      const before = await documentCount(page);
      const sheet = await reachOf(page.locator('.sheet__canvas').first());
      await dropFile(context, page, pdf, sheet.x, sheet.y);
      await page.waitForFunction(
        (count) => document.querySelectorAll('[aria-label="Open documents"] li').length > count,
        before,
        { timeout: 15000 },
      );
      const name = (await page.locator('.toolbar__name').textContent()) ?? '';
      if (!name.includes('second.pdf')) {
        throw new Error(`the toolbar names "${name}" and not the file that was dropped.`);
      }
      if ((await documentCount(page)) !== before + 1) {
        throw new Error('the list of documents did not grow by one row.');
      }
    });

    await report.check('the history of a document that was just opened stands empty', async () => {
      const undo = page.getByRole('button', { name: 'Undo' });
      const redo = page.getByRole('button', { name: 'Redo' });
      if (!(await undo.isDisabled())) throw new Error('Undo is switched on for a new document.');
      if (!(await redo.isDisabled())) throw new Error('Redo is switched on for a new document.');
    });

    await report.check('a PDF dropped while a dialog stands open opens nothing', async () => {
      await page.getByRole('button', { name: 'Extract pages' }).click();
      await page.waitForSelector('.dialog__panel');
      const before = await documentCount(page);
      const sheet = await reachOf(page.locator('.sheet__canvas').first());
      const other = fileOnDisk(scratch, 'third.pdf', sample, 'application/pdf');
      await dropFile(context, page, other, sheet.x, sheet.y);
      await page.waitForTimeout(1200);
      if ((await documentCount(page)) !== before) {
        throw new Error('a document was opened while a dialog stood open.');
      }
      if ((await page.locator('.dialog__panel').count()) !== 1) {
        throw new Error('the dialog went away for a drop.');
      }
      const taken = await dropsTaken(page);
      if (!taken.some((entry) => entry.name === 'drop' && entry.taken)) {
        throw new Error('the page did not take the drop beside the dialog.');
      }
      await page.keyboard.press('Escape');
      await page.waitForSelector('.dialog__panel', { state: 'detached' });
    });
  } finally {
    await context.close();
  }
}
