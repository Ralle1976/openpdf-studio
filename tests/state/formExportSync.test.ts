/**
 * A calculated value is derived state, not an edit (§11): it travels with every
 * export, it follows a typed value on the page and in the panel, and it never
 * adds an entry to the undo stack.
 */
import { PDFDict, PDFDocument, PDFName, PDFString, PDFTextField } from '@cantoo/pdf-lib';
import { describe, expect, it } from 'vitest';

import { resolveForm } from '../../src/core/formCalc';
import { loadPdf } from '../../src/pdf/document';
import { readForm } from '../../src/pdf/formRead';
import { initialState, reducer } from '../../src/state/reducer';
import { exportPages } from '../../src/state/delivery';
import { exportSettings } from '../../src/state/selectors';
import type { SessionState } from '../../src/state/types';
import { makeDocState, makeOrder } from './fixture';

const CALCULATE = 'AFSimple_Calculate("SUM", ["amount", "count"]);';

/** A form whose total is the sum of an amount and a count, in a file whose total still says 0. */
async function calculatingDocument(): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const page = doc.addPage([595, 842]);
  const form = doc.getForm();
  const text = (name: string, value: string, y: number) => {
    const field = form.createTextField(name);
    field.setText(value);
    field.addToPage(page, { x: 72, y, width: 200, height: 20 });
    return field;
  };
  text('amount', '10', 670);
  text('count', '4', 640);
  const total = text('total', '0', 700);
  total.acroField.dict.set(
    PDFName.of('AA'),
    doc.context.obj({ C: { S: 'JavaScript', JS: PDFString.of(CALCULATE) } }) as PDFDict,
  );
  form.acroForm.dict.set(PDFName.of('CO'), doc.context.obj([total.acroField.ref]));
  return doc.save();
}

/** The document as the workbench opens it. */
async function opened(): Promise<SessionState> {
  const pdf = await loadPdf(await calculatingDocument());
  return reducer(
    initialState,
    {
      type: 'doc/open',
      doc: makeDocState({
        pdf,
        pageCount: 1,
        formFields: readForm(pdf)!.fields,
        order: makeOrder(1),
        pageSizes: pdf.getPages().map((page) => page.getSize()),
      }),
    },
  );
}

/** The file an export writes: the value of every field, and the fields that still carry a script. */
async function written(state: SessionState): Promise<{ values: Record<string, string>; scripted: string[] }> {
  const doc = state.docs[state.activeDocId!]!;
  const { bytes } = await exportPages(doc, undefined, exportSettings(state));
  const form = (await PDFDocument.load(bytes)).getForm();
  const values: Record<string, string> = {};
  for (const field of form.getFields()) {
    if (field instanceof PDFTextField) values[field.getName()] = field.getText() ?? '';
  }
  return {
    values,
    scripted: form.getFields().filter((field) => field.acroField.dict.has(PDFName.of('AA'))).map((field) => field.getName()),
  };
}

const typed = (state: SessionState, name: string, value: string): SessionState =>
  reducer(state, { type: 'doc/form/set', name, value });

const active = (state: SessionState) => state.docs[state.activeDocId!]!;

describe('a calculated value and the export (AT-J07)', () => {
  it('AT-J07 writes the computed value in place of the value of the file, and no script', async () => {
    const state = await opened();
    // The resolved values are what was typed and what was computed from it; the file's own value of the total is gone.
    expect(resolveForm(active(state).formFields, active(state).formValues).values).toEqual({ total: '14' });
    expect(await written(state)).toEqual({
      values: { amount: '10', count: '4', total: '14' },
      scripted: [],
    });
  });

  it('AT-J07 follows a typed value on the page, in the panel and in the export, without an undo entry of its own', async () => {
    const state = await opened();
    const after = typed(typed(state, 'amount', '1'), 'amount', '100');
    const doc = active(after);
    // The page and the panel read the resolved values.
    expect(resolveForm(doc.formFields, doc.formValues).values).toMatchObject({ amount: '100', total: '104' });
    // Only what the user typed is stored; the computed value is derived from it.
    expect(doc.formValues).toEqual({ amount: '100' });
    // Two keystrokes into one field are one entry for the undo stack; the calculation adds none.
    expect(doc.past).toHaveLength(1);
    expect(exportSettings(after).formValues[doc.id]).toMatchObject({ total: '104' });
    expect((await written(after)).values.total).toBe('104');

    const back = active(reducer(after, { type: 'doc/undo' }));
    expect(back.past).toHaveLength(0);
    expect(back.formValues).toEqual({});
    expect(resolveForm(back.formFields, back.formValues).values.total).toBe('14');
  });
});
