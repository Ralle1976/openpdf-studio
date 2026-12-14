/**
 * scripts/buyer-veto/kept-sealed.mjs — the work kept on a sealed file, by the hand of the buyer.
 *
 * The suite proves the keeper of a sealed file against a slot that stands in
 * for the storage of the browser; this walk proves what the real bundle does
 * with such work between two starts. A buyer opens a sealed file with its
 * password, turns a page and comes back after a reload: the work was kept, and
 * it comes back only with the password, which the workbench never kept. A
 * refusal of the question loses nothing, the session file carries the waiting
 * work to another machine, and the right word brings the page back as it was
 * turned (§2.13, §4.22; AT-E17 to AT-E21, AT-E25).
 */
import { bytesOf, downloadFrom } from './harness.mjs';
import { sealExport } from '../visual-proof/steps.mjs';

const SWITCH = 'Keep unsaved work in this browser';
const SEAL = 'hand-of-the-buyer';
const SEALED_NAME = 'sealed-report.pdf';
const SESSION_NAME = 'sealed-report-session.opsession';

/** Notes the questions of the browser and answers them, as a buyer does who wants to go on. */
function answer(page) {
  const questions = [];
  page.on('dialog', (dialog) => {
    questions.push({ type: dialog.type(), message: dialog.message() });
    void dialog.accept();
  });
  return questions;
}

/** How the first page of the document lies on the sheet: `tall` as it came, `wide` once it is turned. */
function lies(page) {
  return page.evaluate(() => {
    const canvas = document.querySelector('.sheet__canvas');
    if (!canvas) return 'closed';
    return canvas.width > canvas.height ? 'wide' : 'tall';
  });
}

export async function keptSealed(report, { browser, base, sample }) {
  const context = await browser.newContext({ locale: 'en-US', viewport: { width: 1440, height: 900 } });
  let other = null;
  try {
    // The keeping is opt-in, and the hand seals an export through the panel.
    const first = await context.newPage();
    await first.goto(base, { waitUntil: 'networkidle' });
    await first.getByRole('switch', { name: SWITCH }).click();
    const sealedBytes = await sealExport(first, 'report.pdf', sample, SEAL);
    await first.close();

    // The sealed file opens with its password, and a page turned on it is kept.
    const work = await context.newPage();
    const asked = answer(work);
    await work.goto(base, { waitUntil: 'networkidle' });
    await work.setInputFiles('.toolbar input[type="file"]', {
      name: SEALED_NAME,
      mimeType: 'application/pdf',
      buffer: sealedBytes,
    });
    await work.waitForSelector('.dialog');
    await work.locator('#password-value').fill(SEAL);
    await work.getByRole('button', { name: 'Open the file' }).click();
    await work.waitForSelector('.sheet__canvas');

    await report.check('the password opens the sealed file, and a page turned on it is kept', async () => {
      const before = await lies(work);
      await work.getByRole('button', { name: 'Rotate page clockwise' }).click();
      await work.locator('[data-testid="kept-indicator"]').waitFor();
      const after = await lies(work);
      if (before !== 'tall' || after !== 'wide') {
        throw new Error(`the page lies "${before}" before the turn and "${after}" after it.`);
      }
      const kept = (await work.locator('[data-testid="kept-indicator"]').textContent()) ?? '';
      if (!kept.includes('Kept in this browser')) throw new Error(`the status bar reads "${kept.trim()}".`);
    });

    // The next start: the work was kept, so the browser asked nothing on the way.
    await work.waitForTimeout(800);
    await work.reload({ waitUntil: 'networkidle' });

    await report.check('the next start asks for the password, and says that the work comes back with it', async () => {
      await work.waitForSelector('.dialog');
      const lead = (await work.locator('.dialog__lead').innerText()).trim();
      if (!lead.includes(SEALED_NAME) || !lead.includes('The work kept on it comes back with the password.')) {
        throw new Error(`the question reads "${lead}".`);
      }
      if ((await work.locator('.sheet__canvas').count()) !== 0) {
        throw new Error('the file opened behind a question that was not answered.');
      }
      const wayOut = (await work.getByRole('button', { name: 'Close dialog' }).innerText()).trim();
      if (wayOut !== 'Not now') throw new Error(`the way out of the question reads "${wayOut}".`);
      if (asked.length > 0) throw new Error(`the browser asked before the page was left: ${JSON.stringify(asked)}.`);
    });

    // The question refused: the work stays where it is, and the notice says so.
    await work.getByRole('button', { name: 'Close dialog' }).click();

    await report.check('a refusal of the question keeps the work, and the notice says where it waits', async () => {
      await work.waitForSelector('[data-testid="kept-notice"]');
      const notice = (await work.locator('[data-testid="kept-notice"]').innerText()).trim();
      if (!notice.includes(`The work on ${SEALED_NAME} is still kept in this browser: it comes back with the password.`)) {
        throw new Error(`the notice reads "${notice}".`);
      }
      if ((await work.getByRole('button', { name: 'Dismiss message' }).count()) !== 0) {
        throw new Error('the notice can be waved away: the work would wait without a word.');
      }
      if ((await work.locator('.sheet__canvas').count()) !== 0) {
        throw new Error('the file opened although its question was refused.');
      }
    });

    // The session file carries the waiting work to another machine.
    let session = null;
    await report.check('the session file is written while the work waits, under the name of its file', async () => {
      const file = await downloadFrom(work, () =>
        work.getByRole('button', { name: 'Save the session' }).click(),
      );
      const name = file.suggestedFilename();
      if (name !== SESSION_NAME) throw new Error(`the file is named ${name}.`);
      session = Buffer.from(await bytesOf(file));
    });

    if (session) {
      // The other machine: a context of its own holds nothing of the first.
      other = await browser.newContext({ locale: 'en-US', viewport: { width: 1440, height: 900 } });
      const arrived = await other.newPage();
      await arrived.goto(base, { waitUntil: 'networkidle' });
      await arrived.setInputFiles('.stage input[type="file"]', {
        name: SESSION_NAME,
        mimeType: 'application/octet-stream',
        buffer: session,
      });

      await report.check('the session file asks the other machine for the password, and a refusal leaves the work in the file', async () => {
        await arrived.waitForSelector('.dialog');
        const lead = (await arrived.locator('.dialog__lead').innerText()).trim();
        if (!lead.includes(SEALED_NAME) || !lead.includes('The work kept on it comes back with the password.')) {
          throw new Error(`the question on the other machine reads "${lead}".`);
        }
        await arrived.getByRole('button', { name: 'Close dialog' }).click();
        await arrived.waitForSelector('[data-testid="kept-notice"]');
        const notice = (await arrived.locator('[data-testid="kept-notice"]').innerText()).trim();
        if (!notice.includes(`The work on ${SEALED_NAME} is still in the session file`)) {
          throw new Error(`the notice on the other machine reads "${notice}".`);
        }
      });
      await other.close();
      other = null;
    }

    // The notice asks for the password again; a word that does not open the
    // file makes the question hold.
    await work.getByRole('button', { name: 'Enter password' }).click();

    await report.check('the notice asks for the password again, and a wrong word makes the question hold', async () => {
      await work.waitForSelector('.dialog');
      await work.locator('#password-value').fill('not-the-word');
      await work.getByRole('button', { name: 'Open the file' }).click();
      await work.waitForSelector('.dialog__message');
      const message = (await work.locator('.dialog__message').innerText()).trim();
      if (!message.includes('does not open the file')) throw new Error(`the question says "${message}".`);
      if ((await work.locator('.sheet__canvas').count()) !== 0) {
        throw new Error('the wrong word opened the file.');
      }
      // The way out is still no refusal of the work.
      await work.getByRole('button', { name: 'Close dialog' }).click();
      await work.waitForSelector('[data-testid="kept-notice"]');
    });

    // A start while the work waits asks again, and the browser is not asked on the way.
    await work.reload({ waitUntil: 'networkidle' });

    await report.check('a start while the work waits asks for the password again', async () => {
      await work.waitForSelector('.dialog');
      const lead = (await work.locator('.dialog__lead').innerText()).trim();
      if (!lead.includes(SEALED_NAME)) throw new Error(`the question reads "${lead}".`);
      if (asked.length > 0) throw new Error(`the browser asked before the page was left: ${JSON.stringify(asked)}.`);
    });

    // The word that opens the file brings the work back.
    await work.locator('#password-value').fill(SEAL);
    await work.getByRole('button', { name: 'Open the file' }).click();

    await report.check('the password brings the kept work back: the page lies as it was turned, and it is kept', async () => {
      await work.waitForSelector('.sheet__canvas');
      await work.locator('[data-testid="kept-indicator"]').waitFor();
      const after = await lies(work);
      if (after !== 'wide') throw new Error(`the page lies "${after}" after the work came back, not on its side.`);
      if ((await work.locator('[data-testid="kept-notice"]').count()) !== 0) {
        throw new Error('the notice of the waiting work stands over the work that came back.');
      }
    });

    // The way out of everything: the documents close and the browser is emptied.
    await work.getByRole('button', { name: 'Close everything and clear this browser' }).click();

    await report.check('the way out of everything throws the work away, and nothing comes back', async () => {
      await work.waitForSelector('[data-testid="empty-state"]');
      await work.reload({ waitUntil: 'networkidle' });
      await work.waitForSelector('[data-testid="empty-state"]');
      const left = await work.locator('[data-testid="kept-notice"], .dialog, .sheet__canvas').count();
      if (left !== 0) throw new Error('something of the work came back after everything was cleared.');
    });
  } finally {
    if (other) await other.close();
    await context.close();
  }
}
