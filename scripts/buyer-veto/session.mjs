/**
 * scripts/buyer-veto/session.mjs — the session as a file (§2.17).
 *
 * A buyer carries the work to another machine: the session goes into one
 * file, the file travels, and the workbench brings the documents, the work
 * and the settings back. The walk writes the session of a changed document,
 * reloads the workbench as the other machine would, hands the file back
 * through the picker of the page, and asks a file that lies about being a
 * session for its refusal.
 */
import { bytesOf, downloadFrom } from './harness.mjs';
import { unfoldGroup } from '../visual-proof/steps.mjs';

const WATERMARK_SWITCH = 'Watermark the exported pages';

export async function session(report, { browser, base, sample }) {
  const context = await browser.newContext({ locale: 'en-US', viewport: { width: 1440, height: 900 } });
  let other = null;
  try {
    const page = await context.newPage();
    await page.goto(base, { waitUntil: 'networkidle' });

    await page.setInputFiles('.toolbar input[type="file"]', {
      name: 'report.pdf',
      mimeType: 'application/pdf',
      buffer: sample,
    });
    await page.waitForSelector('.sheet__canvas');
    await page.getByRole('button', { name: 'Rotate page clockwise' }).click();
    await unfoldGroup(page, 'Watermark on export');
    await page.getByLabel(WATERMARK_SWITCH).check();
    await page.waitForTimeout(300);

    await unfoldGroup(page, 'Keeping');
    let bytes = null;
    await report.check('the session file is named after the document and speaks the word', async () => {
      const download = await downloadFrom(page, () =>
        page.getByRole('button', { name: 'Save the session' }).click(),
      );
      const name = download.suggestedFilename();
      if (name !== 'report-session.opsession') {
        throw new Error(`the file is named ${name}.`);
      }
      bytes = new Uint8Array(await bytesOf(download));
      const word = new TextDecoder().decode(bytes.subarray(0, 8));
      if (word !== 'OPDFSESS') {
        throw new Error(`the file speaks "${word}".`);
      }
    });

    if (bytes) {
      // The other machine: a context of its own holds nothing of the first,
      // the way a second machine holds nothing of the first.
      other = await browser.newContext({ locale: 'en-US', viewport: { width: 1440, height: 900 } });
      const arrived = await other.newPage();
      await arrived.goto(base, { waitUntil: 'networkidle' });
      await arrived.setInputFiles('.stage input[type="file"]', {
        name: 'report-session.opsession',
        mimeType: 'application/octet-stream',
        buffer: Buffer.from(bytes),
      });
      await arrived.waitForSelector('.sheet__canvas');

      await report.check('the session file brings the work and the settings back', async () => {
        const save = arrived.getByRole('button', { name: 'Save the session' });
        if (await save.isDisabled()) throw new Error('the work did not come back as unsaved.');
        await unfoldGroup(arrived, 'Watermark on export');
        if (!(await arrived.getByLabel(WATERMARK_SWITCH).isChecked())) {
          throw new Error('the switch of the watermark did not come back.');
        }
      });

      await report.check('a file that lies about being a session is refused in the words of the workbench', async () => {
        const word = Buffer.from('OPDFSESS', 'utf8');
        const liar = Buffer.concat([word, Buffer.from([1]), Buffer.from([0, 0, 0, 3]), Buffer.from('"x"', 'utf8')]);
        await arrived.setInputFiles('.toolbar input[type="file"]', {
          name: 'liar.opsession',
          mimeType: 'application/octet-stream',
          buffer: liar,
        });
        await arrived.getByText('That file is not a session this workbench wrote.').waitFor({ timeout: 15000 });
      });
    }
  } finally {
    if (other) await other.close();
    await context.close();
  }
}
