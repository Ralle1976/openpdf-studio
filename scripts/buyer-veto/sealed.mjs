/**
 * scripts/buyer-veto/sealed.mjs — the seal of a file, by the hand of the buyer.
 *
 * The suite writes sealed files and opens them back with the engine of the
 * reader; this walk proves the seam a suite cannot reach: the password is
 * written by a hand into the panel of the export, the sealed file is dropped
 * back on the workbench, the question stands on the screen, and the answers
 * of the hand — a wrong word, a refusal, the right word — do what the wall
 * promises (§4.22, AT-E10 to AT-E14).
 */
import { bytesOf, downloadFrom } from './harness.mjs';
import { unfoldGroup } from '../visual-proof/steps.mjs';

/** The password the hand of this walk seals the export with. */
const SEAL = 'hand-of-the-buyer';

/** The name the sealed file carries when it comes back through the door. */
const SEALED_NAME = 'sealed-report.pdf';

/** Drops a file on the fresh first screen of its own page. */
async function atTheDoor(context, base, name, bytes) {
  const page = await context.newPage();
  await page.goto(base, { waitUntil: 'networkidle' });
  await page.setInputFiles('.toolbar input[type="file"]', { name, mimeType: 'application/pdf', buffer: bytes });
  return page;
}

export async function sealed(report, { browser, base, sample }) {
  const context = await browser.newContext({ locale: 'en-US', viewport: { width: 1440, height: 900 } });
  try {
    // The hand seals an export through the panel, the way a buyer does it.
    const page = await context.newPage();
    await page.goto(base, { waitUntil: 'networkidle' });
    await page.setInputFiles('.toolbar input[type="file"]', {
      name: 'report.pdf',
      mimeType: 'application/pdf',
      buffer: sample,
    });
    await page.waitForSelector('.sheet__canvas');
    await unfoldGroup(page, 'Export');
    await page.getByLabel('Password of the file').fill(SEAL);
    const download = await downloadFrom(page, () =>
      page.getByRole('button', { name: 'Export document' }).click(),
    );
    const sealedBytes = await bytesOf(download);
    await page.close();

    // The sealed file comes back through the door of a fresh workbench.
    const door = await atTheDoor(context, base, SEALED_NAME, sealedBytes);

    await report.check('a sealed export asks the hand for its password', async () => {
      await door.waitForSelector('.dialog');
      const lead = await door.locator('.dialog__lead').innerText();
      if (!lead.includes(SEALED_NAME)) {
        throw new Error(`the question does not name the file: "${lead.trim()}".`);
      }
      if ((await door.locator('.sheet__canvas').count()) !== 0) {
        throw new Error('the page opened behind a question that was not answered.');
      }
    });

    // A word that does not open the file: the question says so and holds.
    await door.locator('#password-value').fill('not-the-word');
    await door.getByRole('button', { name: 'Open the file' }).click();

    await report.check('a password that does not open the file says so, and the question holds', async () => {
      await door.waitForSelector('.dialog__message');
      const message = await door.locator('.dialog__message').innerText();
      if (!message.includes('does not open the file')) {
        throw new Error(`the question says something else: "${message.trim()}".`);
      }
      if ((await door.locator('.sheet__canvas').count()) !== 0) {
        throw new Error('the wrong password opened the file.');
      }
    });

    // The question turned down: the file stays closed.
    await door.getByRole('button', { name: 'Close dialog' }).click();

    await report.check('a question turned down leaves the file closed', async () => {
      await door.waitForSelector('.dialog', { state: 'detached' });
      if ((await door.locator('.sheet__canvas').count()) !== 0) {
        throw new Error('the file opened after the question was turned down.');
      }
    });
    await door.close();

    // The word that opens it: the file reads like any other.
    const answered = await atTheDoor(context, base, SEALED_NAME, sealedBytes);
    await answered.waitForSelector('.dialog');
    await answered.locator('#password-value').fill(SEAL);
    await answered.getByRole('button', { name: 'Open the file' }).click();

    await report.check('the password of the hand opens the sealed file', async () => {
      await answered.waitForSelector('.sheet__canvas');
      const page = await answered.getByTestId('active-page').innerText();
      if (!page.includes('/ 6')) {
        throw new Error(`the opened file does not carry the six pages of the sample: "${page.trim()}".`);
      }
    });
    await answered.close();
  } finally {
    await context.close();
  }
}
