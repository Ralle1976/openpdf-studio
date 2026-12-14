/**
 * The three flags that keep a widget off the screen.
 *
 * A file can mark a widget Invisible, Hidden or NoView. A reader shows
 * nothing for any of them, so the workbench treats them as one answer — the
 * widget is hidden — and keeps which flag the file wrote, so the export can
 * hand it back instead of turning a box the document hid into a visible one.
 */
import { AnnotationFlags, PDFDocument } from '@cantoo/pdf-lib';
import { describe, expect, it } from 'vitest';

import { typedValues } from '../../src/core/typedValue';
import { exportPdf } from '../../src/pdf/export';
import { readForm } from '../../src/pdf/formRead';
import { radioDocument } from '../fixtures';
import { annotationCount, exportPage, pageXObjects } from './support';

/** The four ways a file can mark a widget: shown, Invisible, Hidden, NoView. */
const WIDGET_FLAGS = [
  AnnotationFlags.Print,
  AnnotationFlags.Print | AnnotationFlags.Invisible,
  AnnotationFlags.Print | AnnotationFlags.Hidden,
  AnnotationFlags.Print | AnnotationFlags.NoView,
];

/**
 * A document with one text field and four widgets, one for each way the file
 * marks a widget: shown, Invisible, Hidden and NoView.
 */
async function flaggedDocument(): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const page = doc.addPage([595, 842]);
  const field = doc.getForm().createTextField('flag.body');
  field.setText('VALUE');
  for (let index = 0; index < WIDGET_FLAGS.length; index += 1) {
    field.addToPage(page, { x: 72, y: 720 - index * 40, width: 200, height: 20 });
  }
  const widgets = field.acroField.getWidgets();
  for (const [index, flags] of WIDGET_FLAGS.entries()) {
    widgets[index]!.setFlags(flags);
  }
  return doc.save();
}

describe('the flags that keep a widget off the screen', () => {
  it('AT-I30 reads the three flags that keep a widget off the screen', async () => {
    const form = readForm(await PDFDocument.load(await flaggedDocument()))!;
    const widgets = form.fields[0]!.widgets;

    // Invisible, Hidden and NoView are one answer to the workbench — the
    // reader shows nothing for any of them — and the model keeps which flag
    // the file wrote, so the export can hand it back.
    expect(widgets.map((widget) => widget.hidden)).toEqual([false, true, true, true]);
    expect(widgets.map((widget) => widget.hideFlags)).toEqual([
      undefined,
      AnnotationFlags.Invisible,
      AnnotationFlags.Hidden,
      AnnotationFlags.NoView,
    ]);
  });

  it('AT-X89 writes back the flag that hid a widget', async () => {
    const source = await PDFDocument.load(await flaggedDocument());
    const { bytes } = await exportPdf(
      [{ docId: 'doc', document: source }],
      [exportPage('doc', 0)],
      { formValues: { doc: {} } },
    );

    const written = await PDFDocument.load(bytes);
    const field = written.getForm().getTextField('flag.body');
    const widgets = field.acroField.getWidgets();
    const hiding = (widget: (typeof widgets)[number]): number =>
      widget.getFlags() &
      (AnnotationFlags.Invisible | AnnotationFlags.Hidden | AnnotationFlags.NoView);

    // The export writes every widget anew: the box kept off the screen stays
    // off it, the box kept on paper alone keeps its place on paper, and the
    // box the document showed stays shown. The Print flag the writer sets on
    // every widget stands beside the one the file wrote.
    expect(widgets.map(hiding)).toEqual([
      0,
      AnnotationFlags.Invisible,
      AnnotationFlags.Hidden,
      AnnotationFlags.NoView,
    ]);
    expect(widgets.every((widget) => widget.hasFlag(AnnotationFlags.Print))).toBe(true);
    expect(field.getText()).toBe('VALUE');
  });

  it('AT-X89 keeps the flag of a radio widget the document keeps off the screen', async () => {
    const source = await PDFDocument.load(await radioDocument());
    const widgets = source.getForm().getRadioGroup('invoice.plan').acroField.getWidgets();
    widgets[0]!.setFlags(AnnotationFlags.Print | AnnotationFlags.NoView);

    const { bytes } = await exportPdf(
      [{ docId: 'doc', document: source }],
      [exportPage('doc', 0)],
      { formValues: { doc: {} } },
    );

    const written = await PDFDocument.load(bytes);
    const group = written.getForm().getRadioGroup('invoice.plan');
    const hiding = group.acroField
      .getWidgets()
      .map((widget) => widget.getFlags() & (AnnotationFlags.Invisible | AnnotationFlags.Hidden | AnnotationFlags.NoView));
    // The writer of the group builds every widget anew — the flag of the
    // source travels with the widget all the same, and the choice stands.
    expect(hiding).toEqual([AnnotationFlags.NoView, 0]);
    expect(group.getSelected()).toBe('first');
  });

  it('AT-X90 leaves nothing on the page for a widget kept off the screen', async () => {
    const source = await PDFDocument.load(await flaggedDocument());
    const { bytes } = await exportPdf(
      [{ docId: 'doc', document: source }],
      [exportPage('doc', 0)],
      { formValues: { doc: {} }, flattenForms: true },
    );

    const written = await PDFDocument.load(bytes);
    // The form is gone, and the one widget the document showed is the one
    // look the page gained: the three boxes kept off the screen left neither
    // an annotation nor ink behind.
    expect(written.getForm().getFields()).toHaveLength(0);
    expect(annotationCount(written, 0)).toBe(0);
    const looks = pageXObjects(written, 0).filter((name) => name.startsWith('FlatWidget'));
    expect(looks).toHaveLength(1);
  });

  it('AT-X91 writes no typed value into a widget the document keeps off the screen', async () => {
    const form = readForm(await PDFDocument.load(await flaggedDocument()))!;
    const typed = typedValues(form.fields, { 'flag.body': 'TYPED' }, 0);

    // One page, four widgets, one typed value: only the box the document
    // shows carries it. A box kept off the screen would carry the value the
    // user typed where no reader shows it — and the page would show it.
    expect(typed).toHaveLength(1);
    expect(typed[0]!.widget.hideFlags).toBeUndefined();
    expect(typed[0]!.value).toBe('TYPED');
  });
});
