/**
 * scripts/buyer-veto/navigation.mjs — the ways the user moves through a file.
 *
 * A hit of the find brings its page into view, and a page can be dragged to
 * another place in the rail. Both are movements of the workbench that a buyer
 * has to be able to leave again.
 */
import { bytesOf, downloadFrom, textsOf } from './harness.mjs';

/**
 * The page the workbench shows, as the status bar names it.
 */
async function shownPage(page) {
  const text = ((await page.locator('.status').textContent()) ?? '').replace(/\s+/g, ' ');
  const match = /Page (\d+) \//.exec(text);
  return match ? Number(match[1]) : -1;
}

/**
 * The navigation of the workbench.
 */
export async function navigation(report, { browser, base, sample }) {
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

    await report.check('a hit of the find does not hold the user on its page', async () => {
      await page.getByLabel('Find in document').fill('Measurements');
      await page.waitForFunction(
        () => (document.querySelector('[data-testid="find-count"]')?.textContent ?? '').includes('of'),
        undefined,
        { timeout: 15000 },
      );
      await page.waitForTimeout(800);

      // The user clicks another thumbnail in the rail.
      await page.getByRole('option', { name: 'Page 1' }).click();
      await page.waitForTimeout(700);

      const shown = await shownPage(page);
      if (shown !== 1) {
        throw new Error(`the workbench shows page ${shown} and not the page the user clicked.`);
      }
    });

    await report.check('a page dragged downwards lands where the drop line stands', async () => {
      // The first page is dropped on the upper half of the third one, so the
      // drop line stands before the third page.
      await page.getByRole('option', { name: 'Page 1' }).dragTo(page.getByRole('option', { name: 'Page 3' }), {
        targetPosition: { x: 20, y: 5 },
      });
      await page.waitForTimeout(600);

      const download = await downloadFrom(page, () =>
        page.getByRole('button', { name: 'Export document' }).click(),
      );
      const texts = await textsOf(await bytesOf(download));
      const first = texts[0] ?? '';
      const second = texts[1] ?? '';
      if (!/Scope of work/i.test(first) || !/QUARTERLY REPORT/i.test(second)) {
        throw new Error(
          `the file begins with "${first.slice(0, 40)}" and then with "${second.slice(0, 40)}".`,
        );
      }
    });
  } finally {
    await context.close();
  }
}
