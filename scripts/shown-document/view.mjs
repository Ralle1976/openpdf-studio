/**
 * scripts/shown-document/view.mjs — how the walk looks at the view.
 *
 * Where the canvas and the workbench stand, which page the bar names, and
 * whether the version of the build can be read and reached in a window.
 */
import { parkPointer } from '../visual-proof/steps.mjs';

/** The desk and the phone the walks are made at. */
export const DESKTOP = { width: 1440, height: 900 };
export const PHONE = { width: 390, height: 844 };

export function demand(condition, message) {
  if (!condition) throw new Error(message);
}

/**
 * Waits until the canvas has stopped moving. A smooth scroll starts on a
 * frame of its own, and a busy page takes a moment to draw one: a port that
 * stands still right after a click has not necessarily arrived.
 */
export async function settled(page) {
  const start = Date.now();
  const where = () => page.evaluate(() => document.querySelector('.canvas').scrollTop);
  let last = await where();
  for (let quiet = 0, tries = 0; (quiet < 4 || Date.now() - start < 800) && tries < 100; tries += 1) {
    await page.waitForTimeout(100);
    const now = await where();
    quiet = now === last ? quiet + 1 : 0;
    last = now;
  }
}

/** Where the view stands, and which page the bar names. */
export const viewOf = (page) =>
  page.evaluate(() => ({
    canvas: document.querySelector('.canvas').scrollTop,
    workbench: document.querySelector('.workbench').scrollTop,
    active: document.querySelector('[data-testid="active-page"]')?.textContent.trim() ?? '',
  }));

/** Opens the groups of the inspector a control stands in. */
export const unfoldAbove = (locator) =>
  locator.evaluate((element) => {
    for (let group = element.closest('details'); group; group = group.parentElement?.closest('details')) {
      group.open = true;
    }
  });

/** Shoots a page with the pointer parked where it hovers nothing. */
export async function shoot(page, path) {
  await parkPointer(page);
  await page.waitForTimeout(250);
  await page.screenshot({ path });
}

/**
 * Jumps to the first page from another one and says where the view stood
 * before and after. The port of the canvas scrolls and nothing above it: the
 * jump to the first page has to bring the port to its top, and the workbench
 * has to stay where it is.
 */
export async function jumpToFirst(page, from, touch) {
  const option = (n) => page.getByRole('option', { name: `Page ${n}`, exact: true });
  const go = async (n) => (touch ? option(n).tap() : option(n).click());
  await go(from);
  await settled(page);
  const before = await viewOf(page);
  demand(before.canvas > 0, `page ${from} lies at the top of the canvas already (${before.canvas} px).`);
  await go(1);
  await settled(page);
  await page.waitForTimeout(400);
  const after = await viewOf(page);
  demand(after.canvas === 0, `the canvas stands at ${after.canvas} px after the jump to page 1.`);
  demand(
    after.workbench === before.workbench,
    `the workbench moved from ${before.workbench} px to ${after.workbench} px.`,
  );
  demand(/^Page 1\b/.test(after.active), `the active page reads "${after.active}" after the jump to page 1.`);
  return { before, after };
}

/**
 * The version of the build as the bar shows it: its words, whether it is read
 * in the window, and whether the pointer reaches it.
 */
export const versionOf = (page) =>
  page.evaluate(() => {
    const badge = document.querySelector('[data-testid="status-version"]');
    if (!badge) return { text: '', read: false, hit: false };
    const box = badge.getBoundingClientRect();
    const inWindow =
      box.width > 0 &&
      box.height > 0 &&
      box.left >= 0 &&
      box.right <= innerWidth &&
      box.top >= 0 &&
      box.bottom <= innerHeight;
    return {
      text: badge.textContent.trim(),
      read: inWindow && getComputedStyle(badge).visibility !== 'hidden',
      hit:
        inWindow &&
        badge.contains(document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2)),
    };
  });
