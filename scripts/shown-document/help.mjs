/**
 * scripts/shown-document/help.mjs — the lines of the help a finger taps.
 *
 * The narration of a video and the answer of a question open by a tap on
 * their line, and a line of text alone is shorter than a finger. The help is
 * opened from the first screen at the desk, on a phone and on a phone lying
 * on its side, in both languages, and every line is measured.
 */
import { join } from 'node:path';

import { demand, shoot } from './view.mjs';

/** What a finger reaches, in pixels: the target the theme names. */
export const FINGER = 44;

/** The windows the help is opened in, with the language of each. */
const WINDOWS = [
  ['desk', 1440, 900, 'en-US', false],
  ['phone', 393, 852, 'de-DE', true],
  ['landscape', 852, 393, 'en-US', true],
];

/** What the filter of the videos names all of them, in the language of the session. */
const ALL_VIDEOS = { 'en-US': 'All videos', 'de-DE': 'Alle Videos' };

/**
 * Opens the help from the first screen the way a hand does, and returns the
 * page and its context.
 */
async function openHelp(browser, BASE, [, width, height, locale, touch]) {
  const context = await browser.newContext({
    locale,
    viewport: { width, height },
    hasTouch: touch,
    isMobile: touch,
  });
  const page = await context.newPage();
  await page.goto(BASE, { waitUntil: 'networkidle' });
  const watch = page.getByTestId('start-help-strip').getByRole('button');
  if (touch) await watch.tap();
  else await watch.click();
  await page.getByRole('dialog').waitFor();
  return { context, page };
}

/** How tall the shortest line of a list is. */
const shortestLine = (page, list) =>
  page.locator(`${list} > summary`).evaluateAll((lines) =>
    lines.length ? Math.min(...lines.map((line) => line.getBoundingClientRect().height)) : 0,
  );

/** The walk along the lines of the help; returns what each window measured. */
export async function helpLines(report, browser, BASE, OUT) {
  const seen = [];
  await report.check('the lines of the help a finger taps are as tall as a finger', async () => {
    for (const window of WINDOWS) {
      const [name, width, height, locale, touch] = window;
      const { context, page } = await openHelp(browser, BASE, window);
      try {
        const dialog = page.getByRole('dialog');
        const go = (locator) => (touch ? locator.tap() : locator.click());
        const english = locale === 'en-US';

        // The help speaks the language of the session.
        const words = (await dialog.innerText()).replace(/\s+/g, ' ');
        demand(words.includes(ALL_VIDEOS[locale]), `the help does not speak the language of the session at ${width}x${height}.`);
        demand(
          !words.includes(ALL_VIDEOS[english ? 'de-DE' : 'en-US']),
          `the help speaks two languages at ${width}x${height}.`,
        );

        // The videos: the line that opens the narration of one.
        const narration = await shortestLine(page, '.helpcenter__transcript');
        demand(narration >= FINGER, `the line of a narration is ${narration} px tall at ${width}x${height}.`);
        await go(page.locator('.helpcenter__transcript > summary').first());
        // The videos are voiced in German alone: the English help says so.
        const said = await dialog.evaluate((root) =>
          [...root.querySelectorAll('.helpcenter__transcript[open]')].some((item) =>
            item.textContent.includes('The narration is in German.'),
          ),
        );
        demand(said === english, `the open narration ${said ? '' : 'does not '}says in ${locale} that it is German.`);
        await shoot(page, join(OUT, `help-${name}.png`));

        // The handbook: the questions.
        await go(dialog.getByRole('tab').nth(2));
        const question = await shortestLine(page, '.helpcenter__faqitem');
        demand(question >= FINGER, `a question is ${question} px tall at ${width}x${height}.`);
        await go(page.locator('.helpcenter__faqitem > summary').first());
        const opened = await page.locator('.helpcenter__faqitem').first().evaluate((item) => item.open);
        demand(opened, `the first question does not open at ${width}x${height}.`);

        seen.push(`${name} ${Math.round(narration)}/${Math.round(question)} px`);
      } finally {
        await context.close();
      }
    }
  });
  return seen;
}
