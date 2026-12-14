/**
 * scripts/buyer-veto/ink.mjs — what the file the workbench writes carries.
 *
 * The walk asks the question a screenshot cannot answer: does the file carry
 * what the buyer put into it? Every file the walk writes is read back with the
 * engine, and the ink of the workbench is looked for in it.
 */
import { PDFArray, PDFDocument, PDFName } from 'pdf-lib';

import { bytesOf, downloadFrom, fontNames, textsOf } from './harness.mjs';
import { FIELD, formDocument } from './form-document.mjs';
import { unfoldGroup } from '../visual-proof/steps.mjs';

/** The value the buyer types into the field of the form. */
const TYPED = 'Ada Lovelace';

/** A value of the Arabic alphabet, the way a buyer writes a name into a form. */
const SHAPED = 'أحمد يوسف';

/** The face that draws the words of the alphabet whose letters join. */
const ARABIC_FACE = 'OpenPDFArabic';

/**
 * The subtypes of the annotations of a page of a file.
 */
async function annotationTypes(bytes, index = 0) {
  const doc = await PDFDocument.load(bytes, { updateMetadata: false });
  const page = doc.getPage(index);
  const raw = page.node.get(PDFName.of('Annots'));
  if (!raw) return [];
  const annots = raw instanceof PDFArray ? raw.asArray() : (doc.context.lookup(raw)?.asArray?.() ?? []);
  return annots.map((ref) => {
    const dict = doc.context.lookup(ref);
    const subtype = dict?.get(PDFName.of('Subtype'));
    return subtype ? subtype.toString() : '?';
  });
}

/**
 * The value of a text field of the form of a file.
 */
async function fieldValue(bytes, name) {
  const doc = await PDFDocument.load(bytes, { updateMetadata: false });
  return doc.getForm().getTextField(name).getText();
}

/**
 * The pages of the workbench, opened with the given file.
 */
export async function openWith(context, base, name, buffer) {
  const page = await context.newPage();
  await page.goto(base, { waitUntil: 'networkidle' });
  await page.setInputFiles('.toolbar input[type="file"]', {
    name,
    mimeType: 'application/pdf',
    buffer,
  });
  await page.waitForSelector('.sheet__canvas');
  return page;
}

/**
 * The ink of the workbench in the file it writes.
 */
export async function ink(report, { browser, base, sample }) {
  const context = await browser.newContext({ locale: 'en-US', viewport: { width: 1440, height: 900 } });
  try {
    const page = await openWith(context, base, 'report.pdf', sample);

    await report.check('the rotation of a page survives the export', async () => {
      await page.getByRole('button', { name: 'Rotate page clockwise' }).first().click();
      await page.waitForTimeout(500);
      const download = await downloadFrom(page, () =>
        page.getByRole('button', { name: 'Export document' }).click(),
      );
      const doc = await PDFDocument.load(await bytesOf(download), { updateMetadata: false });
      const angle = doc.getPage(0).getRotation().angle;
      if (angle !== 90) throw new Error(`the exported page carries ${angle}° and not 90°.`);
    });

    await report.check('a markup reaches the export as a real annotation', async () => {
      await page.getByRole('button', { name: /^Highlight/ }).click();
      const sheet = await page.locator('.sheet__canvas').first().boundingBox();
      await page.mouse.move(sheet.x + 60, sheet.y + 120);
      await page.mouse.down();
      await page.mouse.move(sheet.x + 300, sheet.y + 140, { steps: 10 });
      await page.mouse.up();
      await page.waitForTimeout(500);
      const download = await downloadFrom(page, () =>
        page.getByRole('button', { name: 'Export document' }).click(),
      );
      const types = await annotationTypes(await bytesOf(download), 0);
      if (!types.includes('/Highlight')) {
        throw new Error(`the exported page carries ${types.join(', ') || 'no annotation'}.`);
      }
    });

    await report.check('the properties of the panel reach the export', async () => {
      await unfoldGroup(page, 'Properties');
      await page.getByLabel('Title', { exact: true }).fill('Quarterly report');
      await page.getByLabel('Author', { exact: true }).fill('Operations');
      await page.waitForTimeout(300);
      const download = await downloadFrom(page, () =>
        page.getByRole('button', { name: 'Export document' }).click(),
      );
      const doc = await PDFDocument.load(await bytesOf(download), { updateMetadata: false });
      if (doc.getTitle() !== 'Quarterly report' || doc.getAuthor() !== 'Operations') {
        throw new Error(
          `the file carries the title "${doc.getTitle()}" and the author "${doc.getAuthor()}".`,
        );
      }
    });
  } finally {
    await context.close();
  }

  const form = await browser.newContext({ locale: 'en-US', viewport: { width: 1440, height: 900 } });
  try {
    const page = await openWith(form, base, 'form.pdf', await formDocument());

    await report.check('the value the buyer typed reaches the exported form', async () => {
      await unfoldGroup(page, 'Form');
      const field = page.locator('.formpanel').getByLabel(FIELD, { exact: true });
      await field.waitFor({ timeout: 10000 });
      await field.fill(TYPED);
      await page.waitForTimeout(300);
      const download = await downloadFrom(page, () =>
        page.getByRole('button', { name: 'Export document' }).click(),
      );
      const value = await fieldValue(await bytesOf(download), FIELD);
      if (value !== TYPED) throw new Error(`the exported field holds "${value}".`);
    });

    await report.check('the page shows the value the buyer typed', async () => {
      // The look of the source keeps painting the value of the file, so the
      // page would say "UNKNOWN" while the panel holds "Ada Lovelace". The
      // value stands in the box of its widget, in the place the file gives it.
      // The reset of a changed field answers to "Reset applicant" as well, so
      // the box is asked for by its own name.
      await unfoldGroup(page, 'Form');
      const field = page.getByLabel(FIELD, { exact: true });
      await field.waitFor({ timeout: 10000 });
      await field.fill(TYPED);
      await page.waitForTimeout(300);

      const shown = page.locator('.sheet .field--typed .field__value').first();
      await shown.waitFor({ timeout: 5000 });
      const text = (await shown.textContent())?.trim();
      if (text !== TYPED) throw new Error(`the page shows "${String(text)}".`);

      // The widget of the document stands at x 64, y 700, 220 x 24 in a page
      // of 595 x 842; the value has to stand in that box, on the sheet. The box
      // the browser measures for a text is its line box — taller than the ink
      // and cut by the clip of the widget — so the check asks where the value
      // starts: its own corner has to lie inside the box of the field.
      const value = await shown.boundingBox();
      const sheet = await page.locator('.sheet__canvas').first().boundingBox();
      if (!value || !sheet) throw new Error('the value stands nowhere on the sheet.');
      const scale = sheet.width / 595;
      const left = sheet.x + 64 * scale;
      const top = sheet.y + (842 - 724) * scale;
      const right = left + 220 * scale;
      const bottom = top + 24 * scale;
      const slack = 2;
      const inside =
        value.x >= left - slack &&
        value.x <= right + slack &&
        value.y >= top - slack &&
        value.y <= bottom + slack;
      if (!inside) {
        throw new Error(
          `the value starts at ${Math.round(value.x)},${Math.round(value.y)}, outside the box ${Math.round(left)},${Math.round(top)} to ${Math.round(right)},${Math.round(bottom)}.`,
        );
      }
    });

    await report.check('the flattened form bakes the value into the page', async () => {
      // The panels of the document stand folded in the inspector.
      await unfoldGroup(page, 'Form');
      await page.getByLabel('Flatten fields on export').check();
      await page.waitForTimeout(300);
      const download = await downloadFrom(page, () =>
        page.getByRole('button', { name: 'Export document' }).click(),
      );
      const bytes = await bytesOf(download);
      const doc = await PDFDocument.load(bytes, { updateMetadata: false });
      const fields = doc.getForm().getFields().length;
      if (fields !== 0) throw new Error(`the exported file holds ${fields} field(s).`);
      const texts = await textsOf(bytes);
      if (!texts.some((text) => text.includes(TYPED))) {
        throw new Error('the value of the field does not stand on the page.');
      }
    });

    await report.check(
      'a value of the Arabic alphabet, in a form that is flattened, stands on the page',
      async () => {
        // The panels of the document stand folded in the inspector again.
        await unfoldGroup(page, 'Form');
        const flatten = page.getByLabel('Flatten fields on export');
        if (!(await flatten.isChecked())) await flatten.check();
        // Once the value differs from the one of the document, the panel also
        // carries a button to reset the field: the field is asked for as what
        // it is, a text box.
        await page.getByRole('textbox', { name: FIELD, exact: true }).fill(SHAPED);
        await page.waitForTimeout(300);
        const download = await downloadFrom(page, () =>
          page.getByRole('button', { name: 'Export document' }).click(),
        );
        const bytes = await bytesOf(download);
        const doc = await PDFDocument.load(bytes, { updateMetadata: false });
        const fields = doc.getForm().getFields().length;
        if (fields !== 0) throw new Error(`the exported file holds ${fields} field(s).`);
        const texts = await textsOf(bytes);
        if (!texts.some((text) => text.includes(SHAPED))) {
          throw new Error(
            `the shaped value does not stand on the page: "${texts.join(' ').trim().slice(0, 40)}".`,
          );
        }
        const faces = await fontNames(bytes);
        if (!faces.some((name) => name.includes(ARABIC_FACE))) {
          throw new Error('the file carries no face of the alphabet whose letters join.');
        }
      },
    );
  } finally {
    await form.close();
  }
}

/**
 * The stamp of the export, and the scope it is limited to.
 */
export async function stamp(report, { browser, base, sample }) {
  const context = await browser.newContext({ locale: 'en-US', viewport: { width: 1440, height: 900 } });
  try {
    const page = await openWith(context, base, 'report.pdf', sample);

    await report.check('the Bates stamp reaches the exported pages', async () => {
      await unfoldGroup(page, 'Bates numbering');
      await page.getByLabel('Stamp pages with a Bates number').check();
      await page.getByLabel('Bates prefix').fill('W6-');
      await page.waitForTimeout(300);
      const download = await downloadFrom(page, () =>
        page.getByRole('button', { name: 'Export document' }).click(),
      );
      const texts = await textsOf(await bytesOf(download));
      const stamped = texts.filter((text) => text.includes('W6-')).length;
      if (stamped !== texts.length) {
        throw new Error(`${stamped} of ${texts.length} pages carry the stamp.`);
      }
    });

    await report.check('the Bates stamp stands on the selected pages only', async () => {
      await page.getByLabel('Stamp selected pages').check();
      await page.getByRole('option', { name: 'Page 2' }).click();
      await page.getByRole('option', { name: 'Page 4' }).click({ modifiers: ['Control'] });
      await page.waitForTimeout(400);
      const download = await downloadFrom(page, () =>
        page.getByRole('button', { name: 'Export document' }).click(),
      );
      const texts = await textsOf(await bytesOf(download));
      const stamped = texts
        .map((text, index) => (text.includes('W6-') ? index + 1 : 0))
        .filter(Boolean);
      if (stamped.join(',') !== '2,4') {
        throw new Error(`the stamp stands on the pages ${stamped.join(', ') || 'none'}.`);
      }
    });
  } finally {
    await context.close();
  }
}
