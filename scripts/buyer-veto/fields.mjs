/**
 * scripts/buyer-veto/fields.mjs — the fields the workbench authors.
 *
 * A field a buyer draws on the page has to reach the file as a field of the
 * form, not as ink: a radio group the reader can click, a signature field a
 * reader can sign. The walk draws both with the drag of a hand, names and
 * values them in the panel of the form, and reads them back out of the
 * written file.
 */
import { PDFDocument, PDFName } from 'pdf-lib';

import { bytesOf, downloadFrom } from './harness.mjs';
import { openWith } from './ink.mjs';
import { dragOnPage, unfoldGroup } from '../visual-proof/steps.mjs';

/**
 * Where the fields of the workbench are drawn on the cover, in the points of
 * the page.
 *
 * The radio group stands beside the title of the cover and the signature
 * field below its words — both in the band of the page that the window shows,
 * so the drag of the hand reaches the canvas. A page of a document stands
 * taller than the window, and a rectangle below the fold is drawn by nothing.
 */
const RADIO = { x: 390, y: 555, width: 160, height: 90 };
const SIGN = { x: 60, y: 350, width: 200, height: 60 };

/**
 * The flow of the fields in the walk.
 */
export async function fields(report, { browser, base, sample }) {
  const context = await browser.newContext({ locale: 'en-US', viewport: { width: 1440, height: 900 } });
  try {
    const page = await openWith(context, base, 'report.pdf', sample);
    let written;

    await report.check('the tools of the inspector lay the fields on the page with the drag of a hand', async () => {
      await unfoldGroup(page, 'Create fields');
      await page.getByRole('button', { name: /^Radio group/ }).click();
      await dragOnPage(page, RADIO);
      await page.waitForSelector('.field--radio');
      await page.getByRole('button', { name: /^Signature field/ }).click();
      await dragOnPage(page, SIGN);
      await page.waitForSelector('.field--signature');
    });

    await report.check('the panel of the form names the fields the hand laid', async () => {
      await unfoldGroup(page, 'Form');
      const name = page.getByLabel('Name of Radio group');
      if ((await name.inputValue()) !== 'Radio group') {
        throw new Error('the radio group is not named "Radio group".');
      }
      const options = page.getByLabel('Options of Radio group');
      if ((await options.inputValue()) !== 'Yes, No') {
        throw new Error('the radio group does not carry the options Yes and No.');
      }
      const sign = page.getByLabel('Name of Signature');
      if ((await sign.inputValue()) !== 'Signature') {
        throw new Error('the signature field is not named "Signature".');
      }
    });

    await report.check('the choice of the panel lands in the file as a radio group the reader can click', async () => {
      await page.getByLabel('Value of Radio group').selectOption('Yes');
      const download = await downloadFrom(page, () =>
        page.getByRole('button', { name: 'Export document' }).click(),
      );
      written = await bytesOf(download);
      const group = (await PDFDocument.load(written)).getForm().getRadioGroup('Radio group');
      const chosen = group.getSelected();
      if (chosen !== 'Yes') {
        throw new Error(`the file holds "${String(chosen)}" as the choice.`);
      }
      const options = JSON.stringify(group.getOptions());
      if (options !== JSON.stringify(['Yes', 'No'])) {
        throw new Error(`the group carries the options ${options}.`);
      }
    });

    await report.check('the signature field is written as a field a reader can sign', async () => {
      if (!written) throw new Error('the file was not written.');
      const doc = await PDFDocument.load(written, { updateMetadata: false });
      const annots = doc.getPage(0).node.Annots?.() ?? [];
      const names = [];
      for (let index = 0; index < annots.size(); index += 1) {
        const dict = doc.context.lookup(annots.get(index));
        if (dict?.get(PDFName.of('FT'))?.toString() !== '/Sig') continue;
        names.push(dict.get(PDFName.of('T'))?.decodeText?.() ?? '');
      }
      if (!names.includes('Signature')) {
        throw new Error(`the file carries the signature fields ${names.join(', ') || 'none'}.`);
      }
    });
  } finally {
    await context.close();
  }
}
