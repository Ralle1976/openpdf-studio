/**
 * scripts/visual-proof/steps.mjs — the steps the proof takes in front of the camera.
 *
 * The small moves that more than one shot of the proof needs, kept apart from
 * the driver so that the driver reads as the workflow it proves.
 */

import { bytesOf, downloadFrom } from '../buyer-veto/harness.mjs';

/**
 * The size of the page of the sample document, in points.
 *
 * The steps that draw on a page count its places in the points of the page,
 * the way the specification of the workbench counts them.
 */
const PAGE = { width: 595, height: 842 };

/**
 * Draws a rectangle of the page with the drag of a hand.
 *
 * A page of a document stands taller than the window that shows it, so a
 * rectangle that lies below the fold cannot be reached with the pointer: the
 * pointer of the window stops at its edge, the drag reaches no canvas, and
 * nothing is drawn at all. The helper scrolls the canvas until the rectangle
 * stands inside the port — and only when it does not stand there already, so
 * a picture is not moved by a scroll it does not need — takes the place of the
 * page in the window after that scroll, and drags the rectangle where it
 * stands.
 *
 * The rectangle is given in the points of the page, measured from its bottom
 * left, the way the workbench counts them.
 */
export async function dragOnPage(page, rect) {
  await page.evaluate(
    ({ rect: target, size }) => {
      const canvas = document.querySelector('.sheet__canvas');
      const port = document.querySelector('.canvas');
      if (!canvas || !port) return;

      const canvasBox = canvas.getBoundingClientRect();
      const portBox = port.getBoundingClientRect();
      const scale = canvasBox.width / size.width;
      // Where the canvas stands inside the content of the port.
      const offset = canvasBox.top - portBox.top + port.scrollTop;
      const top = offset + (size.height - (target.y + target.height)) * scale;
      const bottom = offset + (size.height - target.y) * scale;

      const inside = top >= port.scrollTop && bottom <= port.scrollTop + portBox.height;
      if (!inside) port.scrollTop = Math.max(0, top - 24);
    },
    { rect, size: PAGE },
  );

  await page.waitForTimeout(250);
  const sheet = await page.locator('.sheet__canvas').first().boundingBox();
  if (!sheet) throw new Error('The page canvas was not found.');
  const scale = sheet.width / PAGE.width;
  await page.mouse.move(
    sheet.x + rect.x * scale,
    sheet.y + (PAGE.height - (rect.y + rect.height)) * scale,
  );
  await page.mouse.down();
  await page.mouse.move(
    sheet.x + (rect.x + rect.width) * scale,
    sheet.y + (PAGE.height - rect.y) * scale,
    { steps: 12 },
  );
  await page.mouse.up();
  await page.waitForTimeout(400);
}

/**
 * Draws a signature into the pad of the dialog.
 */
export async function drawSignature(page) {
  const pad = await page.locator('.sigpad__canvas').boundingBox();
  if (!pad) throw new Error('The signature pad was not found.');

  const points = [
    [0.08, 0.62],
    [0.18, 0.28],
    [0.28, 0.68],
    [0.38, 0.3],
    [0.5, 0.62],
    [0.6, 0.42],
    [0.72, 0.6],
    [0.86, 0.34],
    [0.95, 0.5],
  ];

  const first = points[0];
  await page.mouse.move(pad.x + pad.width * first[0], pad.y + pad.height * first[1]);
  await page.mouse.down();
  for (const [x, y] of points.slice(1)) {
    await page.mouse.move(pad.x + pad.width * x, pad.y + pad.height * y, { steps: 6 });
  }
  await page.mouse.up();
}

/**
 * Opens the group of the inspector that carries a heading.
 *
 * A group that stands folded away is not in the tree a reader sees: the
 * controls in it cannot be reached, and a proof that reaches for them would
 * wait for something no user can see either.
 */
export async function unfoldGroup(page, heading) {
  await page.evaluate((name) => {
    const inspector = document.querySelector('.inspector');
    if (!inspector) return;
    const element = [...inspector.querySelectorAll('h2')].find(
      (candidate) => candidate.textContent?.trim() === name,
    );
    if (!element) throw new Error(`The inspector has no heading "${name}".`);

    for (let group = element.closest('details'); group; group = group.parentElement?.closest('details')) {
      group.open = true;
    }
  }, heading);
}

/**
 * Frames a section of the inspector.
 *
 * A screenshot that catches a heading half-way at the edge of the panel reads
 * as a defect, so every shot puts one section at the top edge, with nothing cut
 * in half. A section that stands folded away is opened first: a shot of a
 * folded group would prove nothing.
 */
export async function frameInspector(page, heading) {
  await unfoldGroup(page, heading);
  await page.evaluate((name) => {
    const inspector = document.querySelector('.inspector');
    if (!inspector) return;
    const element = [...inspector.querySelectorAll('h2')].find(
      (candidate) => candidate.textContent?.trim() === name,
    );
    if (!element) return;

    const top =
      element.getBoundingClientRect().top -
      inspector.getBoundingClientRect().top +
      inspector.scrollTop;
    inspector.scrollTop = Math.max(0, top - 10);
  }, heading);
  await page.waitForTimeout(200);
}

/**
 * Seals an export through the panel, the way a hand does, and hands back the
 * bytes of the file. The document the export is made of stays open.
 */
export async function sealExport(page, name, bytes, password) {
  await page.setInputFiles('.toolbar input[type="file"]', { name, mimeType: 'application/pdf', buffer: bytes });
  await page.waitForSelector('.sheet__canvas');
  await unfoldGroup(page, 'Export');
  await page.getByLabel('Password of the file').fill(password);
  const download = await downloadFrom(page, () =>
    page.getByRole('button', { name: 'Export document' }).click(),
  );
  return bytesOf(download);
}

/**
 * Parks the pointer where it hovers nothing.
 *
 * A hovered button is drawn in another colour, and the compositor rounds that
 * colour differently from one run to the next — the same proof would write a
 * different picture every time. The pointer waits in the corner of the window,
 * where no control is under it.
 */
export async function parkPointer(page) {
  await page.mouse.move(0, 0);
  await page.waitForTimeout(120);
}
