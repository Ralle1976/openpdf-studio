/**
 * scripts/visual-proof/kept-sealed.mjs — the work kept on a sealed file, in a picture.
 *
 * The suite proves that work kept on a sealed file waits for its password and
 * comes back with it (§2.13, §4.22). What a buyer sees of it is measured here
 * against the built bundle, in contexts of their own: the question of a start
 * says that the work comes back with the password, and its way out is no
 * refusal; the notice of the waiting work names where the work stands, offers
 * its two ways, and every way lies whole in the window, with its label on one
 * line and under a finger — on the first screen, where the notice stands in
 * the row of the ways, and over a page, where it stands fixed as every message
 * is and has to leave the page operations free; at the desk; in the windows
 * between, where a fixed message gets the half of the window and the half
 * grows narrower with it; and on a phone, where the row of the first screen
 * is taller than the window. Last the password brings the page back as it was
 * turned.
 */
import { join } from 'node:path';

import { keptKeys, listen } from './kept-work.mjs';
import { PHONE, stripBeforeLink } from './layout-checks.mjs';
import { noticeCovers, waysWithinReach } from './reach.mjs';
import { parkPointer, sealExport } from './steps.mjs';

const SWITCH = 'Keep unsaved work in this browser';
const SEAL = 'hand-of-the-proof';
const SEALED_NAME = 'sealed-report.pdf';
const DESK = { width: 1440, height: 900 };

/**
 * Between the desk and the phone: the window of a laptop, and the smallest
 * window that keeps the columns of a desk. The banner stands fixed in the
 * middle of both and may take the half of the window — 640 px and 512 px.
 */
const BETWEEN = [
  {
    size: { width: 1280, height: 720 },
    place: 'laptop with a document open',
    picture: 'kept-sealed-open-laptop.png',
  },
  {
    size: { width: 1024, height: 768 },
    place: 'small landscape window with a document open',
    picture: 'kept-sealed-open-landscape.png',
  },
];

/** The ways of the waiting work: the sentence that names it, and the file that carries it away. */
const WAYS = [
  { name: 'notice', selector: '[data-testid="kept-notice"]' },
  { name: 'session file', selector: '.stage__session' },
];

/** What a notice over a page may not stand over. The thumbnails are not among them: a phone has no lower place. */
const UNDER = [
  { name: 'toolbar', selector: '.toolbar' },
  { name: 'page operations', selector: '.rail__ops' },
  { name: 'inspector', selector: '.inspector' },
  { name: 'status bar', selector: '.status' },
];

/** Whether the page of the document in front lies on its side, as a turn leaves it. */
function liesOnItsSide() {
  const canvas = document.querySelector('.sheet__canvas');
  return canvas !== null && canvas.width > canvas.height;
}

/**
 * Opens the sealed file with its password, turns a page and comes back after
 * a reload: the start asks for the password of the work that was kept.
 */
async function comeBackToQuestion(page, base, sealedBytes) {
  await page.goto(base, { waitUntil: 'networkidle' });
  await page.setInputFiles('.toolbar input[type="file"]', {
    name: SEALED_NAME,
    mimeType: 'application/pdf',
    buffer: sealedBytes,
  });
  await page.waitForSelector('.dialog');
  await page.locator('#password-value').fill(SEAL);
  await page.getByRole('button', { name: 'Open the file' }).click();
  await page.waitForSelector('.sheet__canvas');
  await page.getByRole('button', { name: 'Rotate page clockwise' }).click();
  await page.locator('[data-testid="kept-indicator"]').waitFor();
  await page.waitForTimeout(800);
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForSelector('.dialog');
}

/** Opens a document beside the work that waits, and measures the notice over the page. */
async function noticeOverPage(page, place, bytes, picture, out) {
  await page.setInputFiles('.toolbar input[type="file"]', {
    name: 'report.pdf',
    mimeType: 'application/pdf',
    buffer: bytes,
  });
  await page.waitForSelector('.sheet__canvas');
  await page.waitForTimeout(600);
  // The notice left the row of the first screen and stands over the page,
  // fixed as every message is: its ways have to lie whole there, and nothing
  // of the tools may lie under it. The picture comes before the measurement
  // is judged — a state that fails is the one a reader has to see.
  const problems = [
    ...(await waysWithinReach(page, place, [WAYS[0]])),
    ...(await noticeCovers(page, WAYS[0].selector, UNDER)),
    ...(await stripBeforeLink(page)),
  ];
  await parkPointer(page);
  await page.screenshot({ path: join(out, picture) });
  return problems;
}

/** Turns the question of a start down, so that the work waits over the first screen. */
async function turnTheQuestionDown(page) {
  await page.getByRole('button', { name: 'Close dialog' }).click();
  await page.waitForSelector('[data-testid="kept-notice"]');
}

export async function checkKeptSealed(browser, base, bytes, out) {
  const context = await browser.newContext({ locale: 'en-US', viewport: DESK });
  let sealedBytes;
  try {
    // The keeping is opt-in, and the hand seals an export through the panel.
    const first = await context.newPage();
    await first.goto(base, { waitUntil: 'networkidle' });
    await first.getByRole('switch', { name: SWITCH }).click();
    sealedBytes = await sealExport(first, 'report.pdf', bytes, SEAL);
    await first.close();

    const page = await context.newPage();
    const dialogs = listen(page);
    // The keeping stands in this context: the switch was turned on above.
    await comeBackToQuestion(page, base, sealedBytes);
    if ((await keptKeys(page)).length < 2) {
      throw new Error('The browser holds no copy of the work kept on the sealed file.');
    }

    // The question of a start says what it is asked for, and its way out is no refusal.
    const lead = (await page.locator('.dialog__lead').innerText()).trim();
    if (!lead.includes(SEALED_NAME) || !lead.includes('The work kept on it comes back with the password.')) {
      throw new Error(`The question of a start reads "${lead}", not as one that names the kept work.`);
    }
    const wayOut = (await page.getByRole('button', { name: 'Close dialog' }).innerText()).trim();
    if (wayOut !== 'Not now') throw new Error(`The way out of the question reads "${wayOut}".`);
    if ((await page.locator('.sheet__canvas').count()) !== 0) {
      throw new Error('The file opened behind a question that was not answered.');
    }
    if (dialogs.some((dialog) => dialog.type === 'beforeunload')) {
      throw new Error('The browser asked before a page with kept work was left.');
    }
    await parkPointer(page);
    await page.screenshot({ path: join(out, 'kept-sealed-question.png') });

    // The question refused: the work waits, the notice says where, and the
    // picture is taken before the measurement is judged.
    await turnTheQuestionDown(page);
    const notice = (await page.locator('[data-testid="kept-notice"]').innerText()).trim();
    if (!notice.includes(`The work on ${SEALED_NAME} is still kept in this browser: it comes back with the password.`)) {
      throw new Error(`The notice of the waiting work reads "${notice}".`);
    }
    if ((await page.getByRole('button', { name: 'Dismiss message' }).count()) !== 0) {
      throw new Error('The notice of work kept in this browser can be waved away.');
    }
    const firstScreen = await waysWithinReach(page, 'first screen', WAYS);
    await parkPointer(page);
    await page.screenshot({ path: join(out, 'kept-sealed-notice.png') });
    if (firstScreen.length > 0) {
      throw new Error(`On the first screen over work that waits: ${firstScreen.join('; ')}.`);
    }

    const overPage = await noticeOverPage(page, 'desk with a document open', bytes, 'kept-sealed-open.png', out);
    if (overPage.length > 0) {
      throw new Error(`At the desk with a document open over work that waits: ${overPage.join('; ')}.`);
    }

    // The notice asks for the password again, and the word brings the work
    // back: the document of the sealed file comes in front, as it was turned.
    await page.getByRole('button', { name: 'Enter password' }).click();
    await page.waitForSelector('.dialog');
    await page.locator('#password-value').fill(SEAL);
    await page.getByRole('button', { name: 'Open the file' }).click();
    await page.locator('[data-testid="kept-indicator"]').waitFor();
    const turned = await page.waitForFunction(liesOnItsSide, null, { timeout: 10000 }).then(
      () => true,
      () => false,
    );
    if (!turned) throw new Error('The page does not lie on its side after the kept work came back.');
    if ((await page.locator('[data-testid="kept-notice"]').count()) !== 0) {
      throw new Error('The notice of the waiting work stands over the work that came back.');
    }

    // The way out of everything throws the work away, and nothing stays in the browser.
    await page.getByRole('button', { name: 'Close everything and clear this browser' }).click();
    await page.waitForSelector('[data-testid="empty-state"]');
    let keys = await keptKeys(page);
    for (let wait = 0; wait < 20 && keys.length > 0; wait += 1) {
      await page.waitForTimeout(100);
      keys = await keptKeys(page);
    }
    if (keys.length > 0) throw new Error(`${keys.length} key(s) of the kept copy stayed in the browser.`);
  } finally {
    await context.close();
  }

  for (const { size, place, picture } of BETWEEN) {
    const middle = await browser.newContext({ locale: 'en-US', viewport: size });
    try {
      const page = await middle.newPage();
      await page.goto(base, { waitUntil: 'networkidle' });
      await page.getByRole('switch', { name: SWITCH }).click();
      await comeBackToQuestion(page, base, sealedBytes);
      await turnTheQuestionDown(page);
      const problems = await noticeOverPage(page, place, bytes, picture, out);
      if (problems.length > 0) {
        throw new Error(`In a ${place} over work that waits: ${problems.join('; ')}.`);
      }
    } finally {
      await middle.close();
    }
  }

  // A phone is shot as a phone: a finger, nothing that hovers. Its row of
  // first screen is taller than its window, so the ways are measured where a
  // scroll brings them.
  const phone = await browser.newContext({ locale: 'en-US', viewport: PHONE, hasTouch: true, isMobile: true });
  try {
    const page = await phone.newPage();
    await page.goto(base, { waitUntil: 'networkidle' });
    await page.getByRole('switch', { name: SWITCH }).click();
    await comeBackToQuestion(page, base, sealedBytes);
    await parkPointer(page);
    await page.screenshot({ path: join(out, 'kept-sealed-question-phone.png') });

    await turnTheQuestionDown(page);
    // The picture shows the first screen as it comes, before any scroll.
    const firstScreen = await waysWithinReach(page, 'first screen of a phone', WAYS);
    await page.locator('.stage__stack').evaluate((node) => node.closest('.stage').scrollTo(0, 0));
    await parkPointer(page);
    await page.screenshot({ path: join(out, 'kept-sealed-notice-phone.png') });
    if (firstScreen.length > 0) {
      throw new Error(`On the first screen of a phone over work that waits: ${firstScreen.join('; ')}.`);
    }

    const overPage = await noticeOverPage(page, 'phone with a document open', bytes, 'kept-sealed-open-phone.png', out);
    if (overPage.length > 0) {
      throw new Error(`On a phone with a document open over work that waits: ${overPage.join('; ')}.`);
    }
  } finally {
    await phone.close();
  }
}
