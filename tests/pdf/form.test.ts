import { AnnotationFlags, PDFBool, PDFDict, PDFDocument, PDFName, StandardFonts } from '@cantoo/pdf-lib';
import { describe, expect, it } from 'vitest';

import { exportPdf } from '../../src/pdf/export';
import { flattenForm } from '../../src/pdf/formFlatten';
import { readForm } from '../../src/pdf/formRead';
import { facedDocument, formDocument, radioDocument, twoBlankPages } from '../fixtures';
import {
  annotationCount,
  annotations,
  exportPage,
  extractText,
  pageContent,
  pageXObjects,
  xObjectContent,
} from './support';

/** A document with one text field of more lines than one. */
async function multilineDocument(): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const page = doc.addPage([595, 842]);
  const note = doc.getForm().createTextField('note.body');
  note.enableMultiline();
  note.addToPage(page, { x: 72, y: 600, width: 200, height: 60 });
  return doc.save();
}

/** The document of the fixture, with its text field and its dropdown hidden. */
async function hiddenDocument(): Promise<Uint8Array> {
  const doc = await PDFDocument.load(await formDocument());
  for (const name of ['invoice.recipient', 'invoice.country']) {
    for (const widget of doc.getForm().getField(name)!.acroField.getWidgets()) {
      widget.setFlag(AnnotationFlags.Hidden);
    }
  }
  return doc.save();
}

describe('the interactive form', () => {
  it('AT-I10 reads the fields of a document', async () => {
    const doc = await PDFDocument.load(await formDocument());
    const form = readForm(doc);

    expect(form).not.toBeNull();
    expect(form!.fields.map((field) => field.name)).toEqual([
      'invoice.recipient',
      'invoice.paid',
      'invoice.country',
    ]);
    expect(form!.fields.map((field) => field.kind)).toEqual(['text', 'checkbox', 'dropdown']);
  });

  it('AT-I11 reads the values the document carries', async () => {
    const doc = await PDFDocument.load(await formDocument());
    const form = readForm(doc)!;

    expect(form.fields[0]?.value).toBe('ACME');
    expect(form.fields[1]?.value).toBe('Yes');
    expect(form.fields[2]?.value).toBe('Germany');
  });

  it('AT-I12 reads the options of a dropdown', async () => {
    const doc = await PDFDocument.load(await formDocument());
    const form = readForm(doc)!;

    expect(form.fields[2]?.options).toEqual(['Germany', 'France']);
  });

  it('AT-I13 knows the page and the place of a widget', async () => {
    const doc = await PDFDocument.load(await formDocument());
    const form = readForm(doc)!;

    expect(form.fields[0]?.widgets[0]?.pageIndex).toBe(0);
    expect(form.fields[0]?.widgets[0]?.rect.x).toBeGreaterThan(70);
    expect(form.fields[0]?.widgets[0]?.rect.x).toBeLessThan(73);
    expect(form.fields[0]?.widgets[0]?.rect.y).toBeGreaterThan(698);
    expect(form.fields[0]?.widgets[0]?.rect.y).toBeLessThan(701);
  });

  it('AT-I14 finds no form in a document without one', async () => {
    const doc = await PDFDocument.load(await twoBlankPages());
    expect(readForm(doc)).toBeNull();
  });

  it('AT-I29 reads the background a mark names', async () => {
    const doc = await PDFDocument.load(await formDocument());
    const widget = doc.getForm().getField('invoice.recipient')!.acroField.getWidgets()[0]!;
    widget.dict.set(PDFName.of('MK'), doc.context.obj({ BG: [1, 0, 0] }));
    const form = readForm(doc)!;

    expect(form.fields.find((entry) => entry.name === 'invoice.recipient')!.widgets[0]!.tint)
      .toEqual({ r: 1, g: 0, b: 0 });
  });

  it('AT-I29 turns a grey and a printing colour the way ink turns into light', async () => {
    const greyDoc = await PDFDocument.load(await formDocument());
    greyDoc.getForm().getField('invoice.recipient')!.acroField.getWidgets()[0]!
      .dict.set(PDFName.of('MK'), greyDoc.context.obj({ BG: [0.5] }));
    const grey = readForm(greyDoc)!.fields.find((entry) => entry.name === 'invoice.recipient')!
      .widgets[0]!.tint;
    expect(grey).toEqual({ r: 0.5, g: 0.5, b: 0.5 });

    const printDoc = await PDFDocument.load(await formDocument());
    printDoc.getForm().getField('invoice.recipient')!.acroField.getWidgets()[0]!
      .dict.set(PDFName.of('MK'), printDoc.context.obj({ BG: [0, 1, 1, 0.25] }));
    const print = readForm(printDoc)!.fields.find((entry) => entry.name === 'invoice.recipient')!
      .widgets[0]!.tint;
    expect(print).toEqual({ r: 0.75, g: 0, b: 0 });
  });

  it('AT-I29 asks the field when the widget names no mark of its own', async () => {
    const doc = await PDFDocument.load(await formDocument());
    const field = doc.getForm().getField('invoice.recipient')!;
    // The writer drew the white of the default look on the widget; the field
    // speaks for itself once the widget names no mark.
    field.acroField.getWidgets()[0]!.dict.delete(PDFName.of('MK'));
    field.acroField.dict.set(PDFName.of('MK'), doc.context.obj({ BG: [0, 0, 1] }));
    const tint = readForm(doc)!.fields.find((entry) => entry.name === 'invoice.recipient')!
      .widgets[0]!.tint;
    expect(tint).toEqual({ r: 0, g: 0, b: 1 });
  });

  it('AT-I29 names no colour where the file names none', async () => {
    const doc = await PDFDocument.load(await formDocument());
    doc.getForm().getField('invoice.recipient')!.acroField.getWidgets()[0]!
      .dict.delete(PDFName.of('MK'));
    const tint = readForm(doc)!.fields.find((entry) => entry.name === 'invoice.recipient')!
      .widgets[0]!.tint;
    expect(tint).toBeUndefined();
  });

  it('AT-I31 reads the colour the appearance of a field draws its value with', async () => {
    const doc = await PDFDocument.load(await formDocument());
    const field = doc.getForm().getTextField('invoice.recipient').acroField;
    field.setDefaultAppearance('/Helv 12 Tf 1 0 0 rg');
    expect(readForm(doc)!.fields[0]!.textColor).toEqual({ r: 1, g: 0, b: 0 });

    // A field that names no colour of its own is drawn in black, with none.
    field.setDefaultAppearance('/Helv 12 Tf');
    expect(readForm(doc)!.fields[0]!.textColor).toBeUndefined();
  });

  it('AT-I23 reads the option a radio widget stands for out of its /AP', async () => {
    const doc = await PDFDocument.load(await radioDocument());
    const form = readForm(doc)!;
    const radio = form.fields.find((field) => field.kind === 'radio')!;

    expect(radio.name).toBe('invoice.plan');
    expect(radio.value).toBe('first');
    // The widgets name the options they stand for, spoken in the words of the
    // field: the file carries export values, and the on state of a widget is
    // spoken by the export value it maps to.
    expect(radio.widgets.map((widget) => widget.onValue)).toEqual(['first', 'second']);
  });

  it('AT-I24 reads a radio group whose options only its /AP names', async () => {
    // A file of a foreign writer often leaves the export values out: the
    // options and the value of the field are the on values of the /AP then,
    // and the widgets speak the same words as the value of the field.
    const doc = await PDFDocument.load(await radioDocument());
    const radio = doc.getForm().getRadioGroup('invoice.plan');
    radio.acroField.dict.delete(PDFName.of('Opt'));
    const form = readForm(await PDFDocument.load(await doc.save()))!;
    const field = form.fields.find((field) => field.kind === 'radio')!;

    expect(field.options).toEqual(['0', '1']);
    expect(field.value).toBe('0');
    expect(field.widgets.map((widget) => widget.onValue)).toEqual(['0', '1']);
  });

  it('AT-I25 writes the group of a radio into the export with the choice of the user', async () => {
    const source = await PDFDocument.load(await radioDocument());
    const { bytes } = await exportPdf(
      [{ docId: 'doc', document: source }],
      [exportPage('doc', 0)],
      { formValues: { doc: { 'invoice.plan': 'second' } } },
    );

    const written = await PDFDocument.load(bytes);
    // The widgets stand again at the place of their source, under the words
    // its looks spoke, and the choice of the user is the value of the field:
    // a reader reads the choice the panel holds out of the file again.
    expect(annotationCount(written, 0)).toBe(2);
    const group = written.getForm().getRadioGroup('invoice.plan');
    expect(group.getOptions()).toEqual(['first', 'second']);
    expect(group.getSelected()).toBe('second');
  });

  it('AT-I25 bakes the choice of a radio into its page when the form is flattened', async () => {
    const source = await PDFDocument.load(await radioDocument());
    const { bytes, losses } = await exportPdf(
      [{ docId: 'doc', document: source }],
      [exportPage('doc', 0)],
      { formValues: { doc: { 'invoice.plan': 'second' } }, flattenForms: true },
    );

    const written = await PDFDocument.load(bytes);
    // The group is dropped whole: every widget had a look of its own, the
    // looks are baked with the dot of the chosen option, and the form is gone.
    expect(written.getForm().getFields()).toHaveLength(0);
    expect(losses).toEqual([]);
    const looks = pageXObjects(written, 0).filter((name) => name.startsWith('FlatWidget'));
    expect(looks).toHaveLength(2);
    // Exactly one of the two looks draws the dot of the chosen option: its
    // ink fills the circle black, the empty state of the other option does not.
    const filled = looks.filter((name) => xObjectContent(written, 0, name).includes('0 0 0 rg'));
    expect(filled).toHaveLength(1);
  });

  it('AT-I15 writes the values of the user into the export', async () => {
    const source = await PDFDocument.load(await formDocument());
    const { bytes } = await exportPdf(
      [{ docId: 'doc', document: source }],
      [exportPage('doc', 0)],
      { formValues: { doc: { 'invoice.recipient': 'Globex', 'invoice.paid': 'Off' } } },
    );

    const written = await PDFDocument.load(bytes);
    expect(written.getForm().getFields()).toHaveLength(3);
    expect(written.getForm().getTextField('invoice.recipient').getText()).toBe('Globex');
    expect(written.getForm().getCheckBox('invoice.paid').isChecked()).toBe(false);
  });

  it('AT-I16 keeps the fields fillable when they are not flattened', async () => {
    const source = await PDFDocument.load(await formDocument());
    const { bytes } = await exportPdf(
      [{ docId: 'doc', document: source }],
      [exportPage('doc', 0)],
      { formValues: { doc: { 'invoice.country': 'France' } } },
    );

    const written = await PDFDocument.load(bytes);
    const dropdown = written.getForm().getDropdown('invoice.country');
    expect(dropdown.getSelected()).toEqual(['France']);
  });

  it('AT-I17 bakes the fields into the pages when they are flattened', async () => {
    const source = await PDFDocument.load(await formDocument());
    const { bytes } = await exportPdf(
      [{ docId: 'doc', document: source }],
      [exportPage('doc', 0)],
      { formValues: { doc: { 'invoice.recipient': 'Globex' } }, flattenForms: true },
    );

    const written = await PDFDocument.load(bytes);
    expect(written.getForm().getFields()).toHaveLength(0);
    const flat = pageXObjects(written, 0).find((name) => name.startsWith('FlatWidget'));
    expect(flat).toBeDefined();
    expect(extractText(xObjectContent(written, 0, flat!))).toContain('Globex');
  });

  it('AT-X98 bakes the value in the colour the field names', async () => {
    const doc = await PDFDocument.create();
    const page = doc.addPage([200, 200]);
    const note = doc.getForm().createTextField('note.body');
    note.enableMultiline();
    note.addToPage(page, { x: 20, y: 100, width: 160, height: 60 });
    note.setText('one two three');
    note.acroField.setDefaultAppearance('/Helv 14 Tf 0 0.5 1 rg');
    const source = await PDFDocument.load(await doc.save());

    const { bytes } = await exportPdf(
      [{ docId: 'doc', document: source }],
      [exportPage('doc', 0)],
      { formValues: { doc: {} }, flattenForms: true },
    );

    // The bake of the flattening draws the lines into its page, and the ink
    // the lines are drawn with is the one the appearance named.
    const written = await PDFDocument.load(bytes);
    expect(written.getForm().getFields()).toHaveLength(0);
    expect(pageContent(written, 0)).toContain('0 0.5 1 rg');
  });

  it('AT-I18 puts the widget of a field back on its page', async () => {
    const source = await PDFDocument.load(await formDocument());
    const { bytes } = await exportPdf(
      [{ docId: 'doc', document: source }],
      [exportPage('doc', 0)],
      { formValues: { doc: {} } },
    );

    const written = await PDFDocument.load(bytes);
    expect(annotationCount(written, 0)).toBe(3);
  });

  it('AT-X63 a flattened page names no widget it gave up', async () => {
    const source = await PDFDocument.load(await formDocument());
    const { bytes } = await exportPdf(
      [{ docId: 'doc', document: source }],
      [exportPage('doc', 0)],
      { formValues: { doc: { 'invoice.recipient': 'Globex' } }, flattenForms: true },
    );

    const written = await PDFDocument.load(bytes);
    // A page lists only the annotations it still has: the widgets the form
    // gave up are out of its list, not only out of the form.
    expect(annotationCount(written, 0)).toBe(0);
    expect(annotations(written, 0)).toHaveLength(0);
    expect(written.getForm().getFields()).toHaveLength(0);
  });

  it('AT-X64 a value the export cannot bake stays fillable and is named', async () => {
    const source = await PDFDocument.load(await multilineDocument());
    const value = 'سطر أول\nسطر ثانٍ';
    const { bytes, losses } = await exportPdf(
      [{ docId: 'doc', document: source }],
      [exportPage('doc', 0)],
      { formValues: { doc: { 'note.body': value } }, flattenForms: true },
    );

    const written = await PDFDocument.load(bytes);
    // A line of more lines than one is not drawn here: the field stays, the
    // reader draws it, and the report says that the form is not all ink.
    expect(written.getForm().getTextField('note.body').getText()).toBe(value);
    expect(
      written.getForm().acroForm.dict.lookupMaybe(PDFName.of('NeedAppearances'), PDFBool),
    ).toBe(PDFBool.True);
    expect(losses).toEqual(['fields-not-flattened']);
  });

  it('AT-X86 a box the file ticked, whose on look the file forgot, is not drawn with the ink of the Off state', async () => {
    const doc = await PDFDocument.load(await formDocument());
    // The look of the on state is gone from the file: the look of the box
    // names the Off state alone.
    const box = doc.getForm().getCheckBox('invoice.paid');
    const looks = box.acroField
      .getWidgets()[0]!
      .dict.lookupMaybe(PDFName.of('AP'), PDFDict)!
      .lookupMaybe(PDFName.of('N'), PDFDict)!;
    looks.delete(PDFName.of('Yes'));

    const fonts = {
      regular: await doc.embedFont(StandardFonts.Helvetica),
      bold: await doc.embedFont(StandardFonts.HelveticaBold),
      oblique: await doc.embedFont(StandardFonts.HelveticaOblique),
    };
    const kept = flattenForm(doc, fonts);

    // The bake refuses the field instead of drawing the look of the Off
    // state over a box the file ticked: the field stays, the reader draws
    // it, and the report says that the form is not all ink.
    expect(kept).toEqual(['invoice.paid']);
    expect(doc.getForm().acroForm.dict.lookupMaybe(PDFName.of('NeedAppearances'), PDFBool)).toBe(
      PDFBool.True,
    );
    // The widget of the box stays on its page: the bake took nothing from it.
    expect(annotationCount(doc, 0)).toBe(1);
  });

  it('AT-X66 a hidden field stays hidden in the export', async () => {
    const source = await PDFDocument.load(await hiddenDocument());
    const { bytes } = await exportPdf(
      [{ docId: 'doc', document: source }],
      [exportPage('doc', 0)],
      { formValues: { doc: {} } },
    );

    const form = readForm(await PDFDocument.load(bytes))!;
    // The export writes every field anew, and the flag travels with the widget:
    // the file does not show what the document hid.
    expect(form.fields.map((field) => field.widgets[0]?.hidden)).toEqual([true, false, true]);
    expect(form.fields[0]?.value).toBe('ACME');
  });

  it('AT-X67 a hidden widget leaves nothing on its page when the form is flattened', async () => {
    const source = await PDFDocument.load(await hiddenDocument());
    const { bytes, losses } = await exportPdf(
      [{ docId: 'doc', document: source }],
      [exportPage('doc', 0)],
      { formValues: { doc: { 'invoice.recipient': 'أحمد' } }, flattenForms: true },
    );

    const written = await PDFDocument.load(bytes);
    // The form is gone, the way it is after any flattening. What the document
    // hid stays hidden: the page got neither the shaped value nor the look.
    expect(written.getForm().getFields()).toHaveLength(0);
    expect(losses).toEqual([]);
    expect(annotationCount(written, 0)).toBe(0);
    const looks = pageXObjects(written, 0).filter((name) => name.startsWith('FlatWidget'));
    expect(looks).toHaveLength(1);
    expect(xObjectContent(written, 0, looks[0]!)).not.toContain('Germany');
    expect(pageContent(written, 0)).not.toMatch(/OpenPDFArabic/);
  });

  it('AT-I28 reads the face a field names and carries it into the export', async () => {
    const source = await PDFDocument.load(await facedDocument());
    const form = readForm(source)!;
    const field = form.fields[0]!;

    // The look speaks `/TiRo` and the resources answer with the face itself:
    // the model holds the face the file asked for, not the word of the look.
    expect(field.font).toBe('Times-Roman');

    const { bytes } = await exportPdf(
      [{ docId: 'doc', document: source }],
      [exportPage('doc', 0)],
      { formValues: { doc: { 'letter.body': 'Dear reader' } } },
    );

    const written = await PDFDocument.load(bytes);
    const field2 = written.getForm().getTextField('letter.body');
    // The appearance of the written field speaks the face the value was
    // drawn with, and the resources of the form carry it: a reader that
    // draws the field itself finds the face the word names.
    expect(field2.acroField.getDefaultAppearance()).toContain('Times-Roman');
    expect(
      written
        .getForm()
        .acroForm.dict
        .lookupMaybe(PDFName.of('DR'), PDFDict)
        ?.lookupMaybe(PDFName.of('Font'), PDFDict)
        ?.lookupMaybe(PDFName.of('Times-Roman'), PDFDict),
    ).toBeDefined();
  });

  it('AT-I28 a face no resource answers keeps the face of the writer', async () => {
    const doc = await PDFDocument.load(await facedDocument());
    const field = doc.getForm().getTextField('letter.body');
    field.acroField.setDefaultAppearance('/Fx1 12 Tf 0 g');
    // The file names no face a reader could find: the word names nothing.
    const form = readForm(await PDFDocument.load(await doc.save()))!;
    expect(form.fields[0]?.font).toBeNull();

    const { bytes } = await exportPdf(
      [{ docId: 'doc', document: await PDFDocument.load(await doc.save()) }],
      [exportPage('doc', 0)],
      { formValues: { doc: {} } },
    );

    const written = await PDFDocument.load(bytes);
    // The appearance speaks the face of the writer, the way it did before a
    // file that names no face of its own.
    expect(written.getForm().getTextField('letter.body').acroField.getDefaultAppearance()).toContain('/Helv');
  });

  it('AT-I37 preserves a multi-select optionlist across export', async () => {
    const doc = await PDFDocument.create();
    const page = doc.addPage([595, 842]);
    const list = doc.getForm().createOptionList('tags');
    list.setOptions(['Alpha', 'Beta', 'Gamma']);
    list.enableMultiselect();
    list.select(['Alpha', 'Gamma']);
    list.addToPage(page, { x: 72, y: 600, width: 160, height: 80 });
    const source = await PDFDocument.load(await doc.save());

    const { bytes } = await exportPdf(
      [{ docId: 'doc', document: source }],
      [exportPage('doc', 0)],
      { formValues: { doc: {} } },
    );

    const written = await PDFDocument.load(bytes);
    expect(written.getForm().getOptionList('tags').getSelected()).toEqual(['Alpha', 'Gamma']);
  });
});
