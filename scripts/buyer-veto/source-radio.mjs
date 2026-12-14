/**
 * scripts/buyer-veto/source-radio.mjs — the choice of the radio of the source.
 *
 * The radio group of a source file is not ink: its widgets and its export
 * values travel with the file. The walk opens a file that carries such a
 * group with a choice of its own, chooses another option in the panel of the
 * form, writes the file and reads the choice back the way a reader does.
 */
import { PDFDocument } from 'pdf-lib';

import { bytesOf, downloadFrom } from './harness.mjs';
import { openWith } from './ink.mjs';
import { unfoldGroup } from '../visual-proof/steps.mjs';

/** A file whose radio group carries both options on its page, chosen as `basic`. */
async function chosenRadioFile() {
  const doc = await PDFDocument.create();
  const page = doc.addPage([595, 842]);
  const radio = doc.getForm().createRadioGroup('order.plan');
  radio.addOptionToPage('basic', page, { x: 72, y: 700, width: 20, height: 20 });
  radio.addOptionToPage('pro', page, { x: 72, y: 660, width: 20, height: 20 });
  radio.select('basic');
  return Buffer.from(await doc.save());
}

/** The flow of the radio of the source in the walk. */
export async function sourceRadio(report, { browser, base }) {
  const source = await chosenRadioFile();
  const context = await browser.newContext({ locale: 'en-US', viewport: { width: 1440, height: 900 } });
  try {
    const page = await openWith(context, base, 'plan.pdf', source);
    let written;

    await report.check('the panel offers the words the radio of the source speaks', async () => {
      await unfoldGroup(page, 'Form');
      const select = page.locator('.formpanel').getByLabel('order.plan', { exact: true });
      const words = await select.locator('option').allTextContents();
      if (!words.includes('basic') || !words.includes('pro')) {
        throw new Error(`the panel offers ${JSON.stringify(words)}.`);
      }
      const held = await select.inputValue();
      if (held !== 'basic') {
        throw new Error(`the panel holds "${held}" as the choice of the file.`);
      }
    });

    await report.check('the choice made in the panel is the choice of the written file', async () => {
      await page.locator('.formpanel').getByLabel('order.plan', { exact: true }).selectOption('pro');
      const download = await downloadFrom(page, () =>
        page.getByRole('button', { name: 'Export document' }).click(),
      );
      written = await bytesOf(download);
      const doc = await PDFDocument.load(written);
      const group = doc.getForm().getRadioGroup('order.plan');
      const chosen = group.getSelected();
      if (chosen !== 'pro') {
        throw new Error(`the file holds "${String(chosen)}" as the choice.`);
      }
      const options = JSON.stringify(group.getOptions());
      if (options !== JSON.stringify(['basic', 'pro'])) {
        throw new Error(`the group carries the options ${options}.`);
      }
      // The widgets travel with the page: both circles stand where the source had them.
      const annots = doc.getPage(0).node.Annots?.() ?? [];
      if (annots.size() !== 2) {
        throw new Error(`the page carries ${annots.size()} annotations.`);
      }
    });
  } finally {
    await context.close();
  }
}
