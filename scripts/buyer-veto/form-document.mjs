/**
 * scripts/buyer-veto/form-document.mjs — a document with a form.
 *
 * The walk needs a file that carries an interactive form, so it can ask
 * whether the value the buyer types reaches the exported file. The document is
 * built in code, so the repository carries no binary fixture.
 */
import { PDFDocument } from 'pdf-lib';

/** The name of the text field of the document. */
export const FIELD = 'applicant';

/** The value the document carries when it is opened. */
export const INITIAL = 'UNKNOWN';

/**
 * A document of one A4 page with a text field and a check box.
 */
export async function formDocument() {
  const doc = await PDFDocument.create();
  const page = doc.addPage([595, 842]);
  const form = doc.getForm();

  const text = form.createTextField(FIELD);
  text.setText(INITIAL);
  text.addToPage(page, { x: 64, y: 700, width: 220, height: 24 });

  const check = form.createCheckBox('agree');
  check.addToPage(page, { x: 64, y: 650, width: 18, height: 18 });

  return Buffer.from(await doc.save());
}
