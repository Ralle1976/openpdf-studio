import { AnnotationFlags, PDFDocument } from '@cantoo/pdf-lib';
import { describe, expect, it } from 'vitest';

import { exportPdf } from '../../src/pdf/export';
import { readForm } from '../../src/pdf/formRead';
import { radioDocument, unnamedStateDocument } from '../fixtures';
import { exportPage } from './support';

describe('the radio of the source, written into the export', () => {
  it('AT-I25 invents a word no widget holds when a look names no state', async () => {
    // The source carries `Option 1` as a state of its own beside a widget
    // whose look a foreign writer left out: the word the writer invents for
    // that widget must not be the one the first widget truly holds, or one
    // word would switch two widgets.
    const source = await PDFDocument.load(await unnamedStateDocument());
    const { bytes } = await exportPdf([{ docId: 'doc', document: source }], [
      exportPage('doc', 0),
    ]);

    const written = await PDFDocument.load(bytes);
    expect(written.getForm().getRadioGroup('invoice.plan').getOptions()).toEqual([
      'Option 1',
      'Option 2',
    ]);
  });

  it('AT-I25 a widget the document hid stays hidden in the written group', async () => {
    const doc = await PDFDocument.load(await radioDocument());
    const widgets = doc.getForm().getRadioGroup('invoice.plan').acroField.getWidgets();
    widgets[1]!.setFlag(AnnotationFlags.Hidden);
    const source = await doc.save();

    const { bytes } = await exportPdf(
      [{ docId: 'doc', document: await PDFDocument.load(source) }],
      [exportPage('doc', 0)],
    );

    // The hidden flag travels onto the widget of the written file, and the
    // reader of the workbench reads the group the way the panel will show it.
    const form = readForm(await PDFDocument.load(bytes));
    const field = form!.fields.find((field) => field.name === 'invoice.plan')!;
    expect(field.widgets.map((widget) => widget.hidden)).toEqual([false, true]);
  });
});
