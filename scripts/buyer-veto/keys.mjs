/**
 * scripts/buyer-veto/keys.mjs — the keys of the workbench.
 *
 * A key of the workbench has to run when a control of the interface has the
 * focus: a check box, a radio button and the colour well are fields a hand
 * works in, and a key that waits for a field of text would be dead in them.
 */
import { placeOf } from './harness.mjs';
import { unfoldGroup } from '../visual-proof/steps.mjs';

/** Whether the rail of the thumbnails is hidden. */
function railHidden(page) {
  return page
    .locator('.workbench')
    .evaluate((node) => node.classList.contains('workbench--no-rail'));
}

/** The hits the find panel shows. */
function findCount(page) {
  return page.locator('[data-testid="find-count"]').textContent();
}

/**
 * The find of the document, and the keys that walk the hits.
 */
export async function find(report, { browser, base, sample }) {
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

    const field = page.getByLabel('Find in document');

    await report.check('the find shows the hits of the document and where they are', async () => {
      await field.fill('the');
      await page.waitForFunction(
        () => (document.querySelector('[data-testid="find-count"]')?.textContent ?? '').includes('of'),
        undefined,
        { timeout: 10000 },
      );
      const count = (await findCount(page)) ?? '';
      const match = /^1 of (\d+)$/.exec(count.trim());
      if (!match) throw new Error(`the find reads "${count}" and not the first of the hits.`);
      if (Number(match[1]) < 2) throw new Error(`the find found ${match[1]} hit(s).`);
    });

    await report.check('F3 and Shift+F3 walk the hits while the field of the find has the focus', async () => {
      await field.focus();
      await page.keyboard.press('F3');
      await page.waitForTimeout(300);
      const next = ((await findCount(page)) ?? '').trim();
      if (!next.startsWith('2 of ')) {
        throw new Error(`after F3 the find reads "${next}" and not the second hit.`);
      }
      await page.keyboard.press('Shift+F3');
      await page.waitForTimeout(300);
      const back = ((await findCount(page)) ?? '').trim();
      if (!back.startsWith('1 of ')) {
        throw new Error(`after Shift+F3 the find reads "${back}" and not the first hit.`);
      }
    });

    await report.check('the hits turn around from the page as well', async () => {
      await page.locator('.sheet__canvas').first().click({ position: { x: 5, y: 5 } });
      await page.keyboard.press('F3');
      await page.waitForTimeout(300);
      const next = ((await findCount(page)) ?? '').trim();
      if (!next.startsWith('2 of ')) {
        throw new Error(`after F3 on the page the find reads "${next}" and not the second hit.`);
      }
      await page.keyboard.press('Shift+F3');
      await page.waitForTimeout(300);
      const back = ((await findCount(page)) ?? '').trim();
      if (!back.startsWith('1 of ')) {
        throw new Error(`after Shift+F3 on the page the find reads "${back}" and not the first hit.`);
      }
    });
  } finally {
    await context.close();
  }
}

/**
 * The keys behind a control of the interface.
 */
export async function keys(report, { browser, base, sample }) {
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

    // The watermark brings a check box, radio buttons and a colour well with
    // it, and all three are fields a hand works in. They stand in a group of
    // the inspector that is folded away, so the group is opened first.
    await unfoldGroup(page, 'Watermark on export');
    await page.getByLabel('Watermark the exported pages').check();
    await page.waitForTimeout(300);

    const controls = [
      ['a check box', page.getByLabel('Watermark the exported pages')],
      ['a radio button', page.getByLabel('Pages that carry the watermark').locator('input').first()],
      ['the colour well', page.getByLabel('Watermark colour')],
    ];

    for (const [name, control] of controls) {
      await report.check(`the keys of the workbench run while ${name} has the focus`, async () => {
        const place = await placeOf(control);
        if (place.x < 0) throw new Error('the control stands nowhere.');
        await control.focus();
        const focused = await page.evaluate(
          () => document.activeElement?.getAttribute('aria-label') ?? document.activeElement?.tagName ?? '',
        );
        if (!focused) throw new Error('nothing has the focus.');

        if (await railHidden(page)) throw new Error('the rail was hidden before the key was pressed.');
        await page.keyboard.press('Control+b');
        await page.waitForTimeout(300);
        if (!(await railHidden(page))) {
          throw new Error('Ctrl+B did not hide the rail.');
        }
        await page.keyboard.press('Control+b');
        await page.waitForTimeout(300);
        if (await railHidden(page)) {
          throw new Error('Ctrl+B did not show the rail again.');
        }
      });
    }
  } finally {
    await context.close();
  }
}
