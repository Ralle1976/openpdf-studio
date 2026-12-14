/**
 * scripts/visual-proof/turned-page.mjs — the strip under a page turned onto its side.
 *
 * A turned page is a flat thumbnail. In a strip where every number stands right
 * under its picture, the number of the flat page hangs above the line of the
 * other numbers (AT-U100). The page is turned in a window of its own, so the
 * shots of the proof keep the document as it was opened.
 */
export async function checkTurnedPage(context, base, bytes) {
  const page = await context.newPage();
  try {
    await page.goto(base, { waitUntil: 'networkidle' });
    await page.setInputFiles('.toolbar input[type="file"]', {
      name: 'quarterly-report.pdf',
      mimeType: 'application/pdf',
      buffer: bytes,
    });
    await page.waitForSelector('.sheet__canvas');
    await page.getByRole('button', { name: 'Rotate page clockwise' }).click();
    await page.setViewportSize({ width: 375, height: 812 });
    await page.waitForTimeout(600);

    const strip = await page.evaluate(() => {
      const top = (node) => node.getBoundingClientRect().top;
      const numbers = [...document.querySelectorAll('.rail__number')].map(top);
      const heights = [...document.querySelectorAll('.rail__frame')].map(
        (frame) => frame.getBoundingClientRect().height,
      );
      return {
        pages: numbers.length,
        shapes: new Set(heights.map((height) => Math.round(height))).size,
        spread: Math.max(...numbers) - Math.min(...numbers),
      };
    });
    if (strip.pages < 2 || strip.shapes < 2) {
      throw new Error(
        `The strip shows ${strip.pages} pages in ${strip.shapes} shape(s), not a page turned onto its side.`,
      );
    }
    // Boxes lie on fractions of a pixel; half a pixel is rounding, not a defect.
    if (strip.spread > 0.5) {
      throw new Error(`The numbers of the pages lie on lines ${strip.spread.toFixed(1)} px apart.`);
    }
  } finally {
    await page.close();
  }
}
