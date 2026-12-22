/**
 * scripts/visual-proof/ribbon-bands.mjs — the lines of the ribbon over the
 * widths of a window.
 *
 * The ribbon of the operations wraps where the window is narrow, and the
 * buttons of the book view cost it a line in bands of widths that move with
 * the tongue: the German words are longer than the English ones. The bands
 * were written down once, as prose, and drifted from the tree. This module
 * counts the lines in a real browser at every width and names the bands where
 * two pages cost the ribbon a line.
 */
import { openWith } from '../buyer-veto/ink.mjs';

/** Where the sweep begins and ends: every phone and every desk. */
export const FROM = 320;
export const TO = 2560;

/** How many lines the ribbon of the operations needs: the distinct tops of its buttons. */
export const LINES = () =>
  new Set(
    [...document.querySelectorAll('.toolbar__ops button')].map((button) =>
      Math.round(button.getBoundingClientRect().top),
    ),
  ).size;

/** Two frames of the page: a change the browser has to paint is done then. */
const painted = () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));

/** Whether the window is a flat landscape one, where the ribbon starts folded. */
const flat = (width, height) => width <= 960 && height <= 500 && width > height;

/**
 * Counts the lines at every width from `FROM` to `TO`, with one page and with
 * two beside each other.
 *
 * The zoom is set to 100 % first, the widest readout the ribbon can show: at
 * another zoom the readout is narrower and a band moves by a few pixels. A
 * layout that depends on the width alone is counted the moment the window
 * changes; only where the window becomes a flat landscape one, or stops being
 * one, the page is given two frames — the ribbon is folded there by the page
 * and is opened again by the sweep.
 */
export async function sweepRibbon(context, base, bytes, locale, height) {
  const page = await openWith(context, base, 'report.pdf', bytes);
  await page.locator('.toolbar__zoomselect').first().selectOption('100');
  const counts = { one: [], two: [] };
  let wasFlat = flat(TO, height);
  for (const way of ['one', 'two']) {
    if (way === 'two') {
      await page.keyboard.press('Control+2');
      await page.waitForTimeout(300);
    }
    for (let width = FROM; width <= TO; width += 1) {
      await page.setViewportSize({ width, height });
      if (flat(width, height) !== wasFlat) {
        await page.evaluate(painted);
        wasFlat = flat(width, height);
      }
      if ((await page.locator('.toolbar__ops').count()) === 0) {
        await page.locator('.toolbar__ribbontoggle').click();
        await page.locator('.toolbar__ops').waitFor();
      }
      counts[way].push(await page.evaluate(LINES));
    }
  }
  return bandsOf(counts.one, counts.two);
}

/**
 * The bands where two pages cost the ribbon a line, from the lines of the two
 * ways at every width: each the first and the last width of a run, with the
 * lines the ribbon needs there.
 */
export function bandsOf(one, two) {
  const bands = [];
  let band = null;
  one.forEach((lines, at) => {
    const width = FROM + at;
    if (two[at] > lines) {
      band ??= { from: width, to: width, one: lines, two: two[at] };
      band.to = width;
    } else if (band) {
      bands.push(band);
      band = null;
    }
  });
  if (band) bands.push(band);
  return bands;
}

/** The bands as one line, the way the specification names them. */
export function namedBands(bands) {
  return bands.map((band) => `${band.from}–${band.to} (${band.one} -> ${band.two})`).join(', ') || 'none';
}

/** Whether the bands a sweep found are the bands the tree documents. */
export function sameBands(found, documented) {
  return JSON.stringify(found) === JSON.stringify(documented);
}
