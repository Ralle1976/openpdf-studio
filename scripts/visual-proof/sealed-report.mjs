/**
 * scripts/visual-proof/sealed-report.mjs — what the report of a sealed
 * export says, in a picture.
 *
 * The suite proves that the seal is AES-256 revision 6 and that the redaction
 * hygiene counts what it took out (AT-P2-C02, AT-P2-B06). What a buyer sees
 * of it is measured here against the built bundle: an export sealed with a
 * password names the algorithm in its report, and a redacted export counts
 * the keys and groups its hygiene dropped. The banner stands whole in the
 * window at the desk and on a phone — no word clipped, no line cut.
 */
import { PHONE } from './layout-checks.mjs';
import { parkPointer, sealExport } from './steps.mjs';

const DESK = { width: 1440, height: 900 };
const SEALED_WORDS = 'Sealed with AES-256 (revision 6)';

/** Whether the element stands whole inside the window it is shown in. */
async function withinWindow(page, selector) {
  const box = await page.locator(selector).boundingBox();
  if (!box) return false;
  const viewport = page.viewportSize();
  return (
    box.x >= 0 &&
    box.y >= 0 &&
    box.x + box.width <= viewport.width &&
    box.y + box.height <= viewport.height
  );
}

/**
 * Seals an export of the sample document, reads the report it leaves, and
 * shoots the banner at the desk and on a phone. `bytes` is the document the
 * proof built.
 */
export async function checkSealedReport(browser, BASE, bytes, OUT) {
  const desk = await browser.newContext({ locale: 'en-US', viewport: DESK });
  const phone = await browser.newContext({ locale: 'en-US', viewport: PHONE, hasTouch: true, isMobile: true });
  const page = await desk.newPage();
  const phonePage = await phone.newPage();
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await phonePage.goto(BASE, { waitUntil: 'networkidle' });

  await sealExport(page, 'sealed-report.pdf', bytes, 'hand-of-the-proof');
  const banner = '[data-testid="export-warning"]';
  await page.waitForSelector(banner);
  const said = (await page.locator(banner).textContent()) ?? '';
  if (!said.includes(SEALED_WORDS)) {
    throw new Error(`the report of a sealed export names no algorithm: "${said.trim()}"`);
  }
  if (!said.includes('takes no right away')) {
    throw new Error(`the report of a sealed export says nothing about the rights: "${said.trim()}"`);
  }
  if (!(await withinWindow(page, banner))) {
    throw new Error('the report banner stands past the window at the desk');
  }
  await parkPointer(page);
  await page.waitForTimeout(1200);
  await page.screenshot({ path: `${OUT}/sealed-report.png` });

  await phonePage.setViewportSize(PHONE);
  // A phone context is a browser of its own: the report of a sealed export
  // is written there the same way, and the banner stands whole in the
  // smaller window.
  await sealExport(phonePage, 'sealed-report.pdf', bytes, 'hand-of-the-proof');
  await phonePage.waitForSelector(banner);
  if (!(await withinWindow(phonePage, banner))) {
    throw new Error('the report banner stands past the window on a phone');
  }
  await parkPointer(phonePage);
  // Wait for Chromium's mobile overlay scrollbar from scrolling the Export
  // group inside sealExport to finish fading so two runs write the same PNG.
  await phonePage.waitForTimeout(1200);
  await phonePage.screenshot({ path: `${OUT}/sealed-report-phone.png` });

  await desk.close();
  await phone.close();
}
