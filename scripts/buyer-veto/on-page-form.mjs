/**
 * scripts/buyer-veto/on-page-form.mjs — filling an AcroForm directly on the page.
 *
 * A buyer opening a PDF form expects to click and Tab directly through the
 * fields on the sheet itself — text, multiline text, checkboxes, radio
 * options and dropdowns — see the fields highlighted, and export either an
 * editable or a flattened PDF.
 */
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';

import { bytesOf, downloadFrom, textsOf } from './harness.mjs';
import { openWith } from './ink.mjs';

/** Builds a realistic single-page application form with all five field kinds. */
async function interactiveFormDocument() {
  const doc = await PDFDocument.create();
  const page = doc.addPage([595, 842]);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const form = doc.getForm();

  page.drawText('APPLICATION FORM', { x: 64, y: 782, size: 18, font: bold, color: rgb(0.1, 0.12, 0.16) });

  page.drawText('Full name', { x: 64, y: 742, size: 11, font });
  const fullName = form.createTextField('applicant.name');
  fullName.setText('Jane Doe');
  fullName.enableRequired();
  fullName.addToPage(page, { x: 64, y: 710, width: 220, height: 24 });
  fullName.setFontSize(12);

  page.drawText('Department', { x: 320, y: 742, size: 11, font });
  const dept = form.createDropdown('applicant.department');
  dept.setOptions(['Engineering', 'Operations', 'Finance']);
  dept.select('Engineering');
  dept.addToPage(page, { x: 320, y: 710, width: 190, height: 24 });
  dept.setFontSize(12);

  page.drawText('Notes', { x: 64, y: 672, size: 11, font });
  const notes = form.createTextField('applicant.notes');
  notes.enableMultiline();
  notes.addToPage(page, { x: 64, y: 590, width: 446, height: 72 });
  notes.setFontSize(11);

  const agree = form.createCheckBox('applicant.agree');
  agree.check();
  agree.addToPage(page, { x: 64, y: 544, width: 18, height: 18 });
  page.drawText('Confirm accuracy', { x: 92, y: 548, size: 11, font });

  const plan = form.createRadioGroup('applicant.tier');
  plan.addOptionToPage('standard', page, { x: 64, y: 500, width: 18, height: 18 });
  page.drawText('Standard', { x: 92, y: 504, size: 11, font });
  plan.addOptionToPage('priority', page, { x: 200, y: 500, width: 18, height: 18 });
  page.drawText('Priority', { x: 228, y: 504, size: 11, font });
  plan.select('standard');

  return Buffer.from(await doc.save());
}

/** Walks direct on-page AcroForm filling, Tab traversal, highlighting, and export. */
export async function onPageForm(report, { browser, base }) {
  const source = await interactiveFormDocument();
  const context = await browser.newContext({ locale: 'en-US', viewport: { width: 1440, height: 900 } });
  try {
    const page = await openWith(context, base, 'application-form.pdf', source);

    await report.check('a form PDF opens with its form panel unfolded and fields highlighted on the page', async () => {
      await page.waitForSelector('.sheet__form--highlighted .sheet__field');
      const nameOnPage = page.getByLabel('applicant.name on page 1', { exact: true });
      await nameOnPage.waitFor({ timeout: 5000 });
      const toggle = page.getByLabel('Highlight form fields');
      if (!(await toggle.isChecked())) {
        throw new Error('the field highlight switch did not start on.');
      }
      if (!(await page.locator('.formpanel__required').count())) {
        throw new Error('the required badge is missing from the form panel.');
      }
    });

    await report.check('Tab walks through on-page form controls in reading order', async () => {
      const sheetForm = page.locator('.sheet__form');
      const labels = await sheetForm.locator('.sheet__field').evaluateAll((nodes) =>
        nodes.map((node) => node.getAttribute('aria-label')),
      );
      const expected = [
        'applicant.name on page 1',
        'applicant.department on page 1',
        'applicant.notes on page 1',
        'applicant.agree on page 1',
        'applicant.tier: standard on page 1',
        'applicant.tier: priority on page 1',
      ];
      if (JSON.stringify(labels) !== JSON.stringify(expected)) {
        throw new Error(`reading order was ${JSON.stringify(labels)}.`);
      }
      const first = page.getByLabel('applicant.name on page 1', { exact: true });
      await first.click();
      await page.keyboard.press('Tab');
      const focused = await page.evaluate(() => document.activeElement?.getAttribute('aria-label'));
      if (focused !== 'applicant.department on page 1') {
        throw new Error(`Tab moved focus to "${String(focused)}".`);
      }
    });

    await report.check('filling, toggling, selecting and clearing directly on the page reaches editable export', async () => {
      const sheetForm = page.locator('.sheet__form');
      await sheetForm.getByLabel('applicant.name on page 1', { exact: true }).fill('Ada Lovelace');
      await sheetForm.getByLabel('applicant.department on page 1', { exact: true }).selectOption('Operations');
      await sheetForm.getByLabel('applicant.notes on page 1', { exact: true }).fill('Reviewed on bench\nReady to sign');
      await sheetForm.getByLabel('applicant.agree on page 1', { exact: true }).uncheck();
      await sheetForm.getByLabel('applicant.tier: priority on page 1', { exact: true }).check();

      // The cleared checkbox masks its stale source check mark on the sheet.
      if ((await page.locator('.sheet__field--cleared').count()) !== 1) {
        throw new Error('the cleared checkbox did not mask the page box.');
      }

      const download = await downloadFrom(page, () =>
        page.getByRole('button', { name: 'Export document' }).click(),
      );
      const written = await PDFDocument.load(await bytesOf(download), { updateMetadata: false });
      const form = written.getForm();
      if (form.getTextField('applicant.name').getText() !== 'Ada Lovelace') {
        throw new Error('editable export did not carry on-page text.');
      }
      if (form.getDropdown('applicant.department').getSelected()[0] !== 'Operations') {
        throw new Error('editable export did not carry on-page dropdown choice.');
      }
      if (!form.getTextField('applicant.notes').getText()?.includes('Reviewed on bench')) {
        throw new Error('editable export did not carry on-page multiline notes.');
      }
      if (form.getCheckBox('applicant.agree').isChecked()) {
        throw new Error('editable export kept the cleared checkbox checked.');
      }
      if (form.getRadioGroup('applicant.tier').getSelected() !== 'priority') {
        throw new Error('editable export did not carry on-page radio choice.');
      }
    });

    await report.check('turning off highlight removes the page wash, and flattening bakes all on-page entries', async () => {
      await page.getByLabel('Highlight form fields').uncheck();
      if ((await page.locator('.sheet__form--highlighted').count()) !== 0) {
        throw new Error('the page form highlight remained visible after unchecking.');
      }
      await page.getByLabel('Flatten fields on export').check();
      const download = await downloadFrom(page, () =>
        page.getByRole('button', { name: 'Export document' }).click(),
      );
      const bytes = await bytesOf(download);
      const written = await PDFDocument.load(bytes, { updateMetadata: false });
      if (written.getForm().getFields().length !== 0) {
        throw new Error('flattened export still contains interactive fields.');
      }
      const texts = (await textsOf(bytes)).join(' ');
      if (!texts.includes('Ada Lovelace') || !texts.includes('Reviewed on bench')) {
        throw new Error(`flattened export did not bake the on-page values into the page: "${texts}".`);
      }
    });
  } finally {
    await context.close();
  }
}
