/**
 * scripts/visual-proof/form-help-checks.mjs — real-browser verification for:
 *   - Issue #119: on-page AcroForm touch targets (>= 44 × 44 CSS px, every
 *     field's PDF visual center reaches that field via elementFromPoint) on a
 *     393 × 852 phone viewport.
 *   - Issue #118: online help (`hilfe.html`) hash anchors land below the
 *     sticky `.topbar` on desktop (1920 × 1080) and phone (393 × 852).
 */

const TOUCH_PHONE = { width: 393, height: 852 };
const DESKTOP = { width: 1920, height: 1080 };
const HILFE_ANCHORS = [
  '#videos',
  '#handbuch',
  '#shortcuts',
  '#faq',
  '#video-01',
  '#video-02',
  '#video-03',
  '#video-04',
  '#video-05',
  '#video-06',
];

/**
 * Opens `/?action=open-form-demo` on a 393 × 852 touch phone and verifies that
 * every `.sheet__field` has a touch target of at least 44 × 44 CSS px and that
 * tapping the center of every field's PDF visual rectangle reaches that exact
 * field (never stolen by a neighboring widget).
 */
export async function checkFormFieldsTouch(browser, base) {
  const context = await browser.newContext({
    locale: 'en-US',
    viewport: TOUCH_PHONE,
    hasTouch: true,
    isMobile: true,
  });
  try {
    const page = await context.newPage();
    await page.goto(`${base}?action=open-form-demo`, { waitUntil: 'networkidle' });
    await page.waitForSelector('.sheet__field', { timeout: 15_000 });
    await page.waitForTimeout(500);

    const report = await page.evaluate(() => {
      const fields = [...document.querySelectorAll('.sheet__field')];
      const problems = [];
      for (const field of fields) {
        const label = field.getAttribute('aria-label') ?? field.getAttribute('data-field-name') ?? 'unknown';
        const rect = field.getBoundingClientRect();
        if (rect.width < 43.5 || rect.height < 43.5) {
          problems.push(
            `field "${label}" is ${Math.round(rect.width)} x ${Math.round(rect.height)} px, under 44 x 44 px`,
          );
        }
        const visual = field.nextElementSibling;
        if (!visual || !visual.classList.contains('sheet__fieldvisual')) {
          problems.push(`field "${label}" is missing its .sheet__fieldvisual companion`);
          continue;
        }
        visual.scrollIntoView({ block: 'center', inline: 'center' });
        const vbox = visual.getBoundingClientRect();
        const cx = vbox.left + vbox.width / 2;
        const cy = vbox.top + vbox.height / 2;
        const hit = document.elementFromPoint(cx, cy);
        if (hit !== field) {
          const hitDesc = hit
            ? `${hit.tagName.toLowerCase()}.${[...hit.classList].join('.')} (${hit.getAttribute('aria-label') ?? ''})`
            : 'null';
          problems.push(`field "${label}" center (${Math.round(cx)}, ${Math.round(cy)}) hit ${hitDesc}`);
        }
      }
      return { count: fields.length, problems };
    });

    if (report.count === 0) {
      throw new Error('At 393 x 852: open-form-demo rendered no .sheet__field controls.');
    }
    if (report.problems.length > 0) {
      throw new Error(`At 393 x 852 form fields: ${report.problems.join('; ')}.`);
    }
  } finally {
    await context.close();
  }
}

/**
 * Verifies that every hash anchor in `hilfe.html` scrolls below the sticky
 * `.topbar` on both desktop (1920 × 1080) and phone (393 × 852).
 */
export async function checkHilfeAnchors(browser, base) {
  const runs = [
    { name: '1920 x 1080', viewport: DESKTOP, hasTouch: false, isMobile: false },
    { name: '393 x 852', viewport: TOUCH_PHONE, hasTouch: true, isMobile: true },
  ];

  for (const run of runs) {
    const context = await browser.newContext({
      locale: 'de-DE',
      viewport: run.viewport,
      hasTouch: run.hasTouch,
      isMobile: run.isMobile,
    });
    try {
      const page = await context.newPage();
      const problems = [];
      for (const anchor of HILFE_ANCHORS) {
        await page.goto(`${base}hilfe.html${anchor}`, { waitUntil: 'networkidle' });
        await page.waitForTimeout(150);
        const check = await page.evaluate((id) => {
          const bar = document.querySelector('.topbar');
          const target = document.getElementById(id);
          if (!bar || !target) return { ok: false, reason: `missing .topbar or #${id}` };
          const barBox = bar.getBoundingClientRect();
          const targetBox = target.getBoundingClientRect();
          if (targetBox.top < barBox.bottom - 0.5) {
            return {
              ok: false,
              reason: `#${id} top (${Math.round(targetBox.top)} px) lies under .topbar bottom (${Math.round(barBox.bottom)} px)`,
            };
          }
          const probeX = Math.min(window.innerWidth - 10, Math.max(10, targetBox.left + 20));
          const probeY = Math.min(window.innerHeight - 10, targetBox.top + 8);
          const hit = document.elementFromPoint(probeX, probeY);
          if (hit && hit.closest('.topbar')) {
            return {
              ok: false,
              reason: `#${id} top (${Math.round(probeX)}, ${Math.round(probeY)}) is covered by .topbar`,
            };
          }
          return { ok: true };
        }, anchor.slice(1));
        if (!check.ok) problems.push(check.reason);
      }
      if (problems.length > 0) {
        throw new Error(`hilfe.html anchors at ${run.name}: ${problems.join('; ')}.`);
      }
    } finally {
      await context.close();
    }
  }
}
