/**
 * scripts/buyer-veto/hidden.mjs — the boxes a document keeps off the screen.
 *
 * A file can mark a widget Invisible, Hidden or NoView. A reader shows
 * nothing for such a box, and the workbench has to agree: the page writes no
 * value the user types into it, and the exported file keeps the flag instead
 * of turning the box visible. The walk opens a file with three fields — one
 * shown, one NoView, one Invisible — fills all three in the panel, and reads
 * the flags and the values out of the written file.
 */
import { AnnotationFlags, PDFDocument, StandardFonts } from 'pdf-lib';

import { bytesOf, downloadFrom } from './harness.mjs';
import { openWith } from './ink.mjs';
import { unfoldGroup } from '../visual-proof/steps.mjs';

/** The three boxes of the file and the flags each one carries. */
const BOXES = [
  { name: 'shown', label: 'VISIBLE', flags: AnnotationFlags.Print },
  { name: 'noview', label: 'SECRET', flags: AnnotationFlags.Print | AnnotationFlags.NoView },
  { name: 'invisible', label: 'HIDDEN', flags: AnnotationFlags.Print | AnnotationFlags.Invisible },
];

/** A file with one box the reader shows and two it keeps off the screen. */
async function hiddenFieldsFile() {
  const doc = await PDFDocument.create();
  const page = doc.addPage([595, 842]);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  page.drawText('A form with boxes the reader keeps off the screen', {
    x: 72,
    y: 760,
    size: 12,
    font,
  });
  for (const [index, box] of BOXES.entries()) {
    const field = doc.getForm().createTextField(box.name);
    field.setText(box.label);
    field.addToPage(page, { x: 72, y: 700 - index * 40, width: 200, height: 24 });
    field.acroField.getWidgets()[0].setFlags(box.flags);
  }
  return Buffer.from(await doc.save());
}

/** The flow of the boxes a document keeps off the screen. */
export async function hiddenFields(report, { browser, base }) {
  const context = await browser.newContext({ locale: 'en-US', viewport: { width: 1440, height: 900 } });
  try {
    const page = await openWith(context, base, 'hidden-fields.pdf', await hiddenFieldsFile());

    await report.check(
      'the panel names the boxes the document keeps off the screen',
      async () => {
        await unfoldGroup(page, 'Form');
        const marks = page.locator('.formpanel__hidden');
        if ((await marks.count()) !== 2) {
          throw new Error(`the panel marks ${await marks.count()} of the two hidden fields.`);
        }
      },
    );

    await report.check('a value typed into a box the document hides stays off the page', async () => {
      await page.getByLabel('noview').fill('TYPED NOVIEW');
      await page.getByLabel('invisible').fill('TYPED INVISIBLE');
      await page.waitForTimeout(300);
      const typed = await page.locator('.field--typed').count();
      if (typed !== 0) {
        throw new Error(`the page drew ${typed} values for boxes no reader shows.`);
      }
    });

    await report.check('a value typed into a box the document shows stands on the page', async () => {
      await page.locator('.formpanel').getByLabel('shown', { exact: true }).fill('TYPED SHOWN');
      await page.waitForSelector('.field--typed');
    });

    await report.check('the written file keeps the flag that hid each box', async () => {
      const download = await downloadFrom(page, () =>
        page.getByRole('button', { name: 'Export document' }).click(),
      );
      const doc = await PDFDocument.load(await bytesOf(download));
      const form = doc.getForm();
      for (const box of BOXES) {
        const widget = form.getTextField(box.name).acroField.getWidgets()[0];
        const hiding =
          widget.getFlags() &
          (AnnotationFlags.Invisible | AnnotationFlags.Hidden | AnnotationFlags.NoView);
        const expected =
          box.flags & (AnnotationFlags.Invisible | AnnotationFlags.Hidden | AnnotationFlags.NoView);
        if (hiding !== expected) {
          throw new Error(`the box "${box.name}" carries ${hiding} instead of ${expected}.`);
        }
      }
      if (form.getTextField('noview').getText() !== 'TYPED NOVIEW') {
        throw new Error('the value typed into the NoView box did not travel.');
      }
      if (form.getTextField('invisible').getText() !== 'TYPED INVISIBLE') {
        throw new Error('the value typed into the Invisible box did not travel.');
      }
    });
  } finally {
    await context.close();
  }
}
