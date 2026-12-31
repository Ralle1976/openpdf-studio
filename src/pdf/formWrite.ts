/**
 * Writing the interactive form into an exported document.
 *
 * A copied page keeps the widget annotations of the source, so the export
 * drops them and puts the new widgets in their place — otherwise every field
 * would show up twice.
 */
import { PDFBool, PDFDict, PDFDocument, PDFName, PDFRef, rgb } from '@cantoo/pdf-lib';
import type { PDFAcroField, PDFFont, PDFPage } from '@cantoo/pdf-lib';

import { isChecked, selectedOptions } from '../core/acroform';
import type { FormField, FormValues, FormWidget } from '../core/acroform';
import { ownFormValue } from '../core/formValues';
import { BLACK_INK, inkNumbers, type FieldInk } from '../core/fieldInk';
import { faceForValue } from './faces';
import type { BurnFonts } from './faces';
import type { FormSource } from './formRead';
import { writeMultilineLook } from './fieldLook';
import { faceName, registerFaces, setAppearance } from './formAppearances';
import { writeRadioField } from './formRadioWrite';
import { setHideFlags, writtenWidget } from './widgetVisibility';

/** The result of writing the form into an exported document. */
export interface FormWriteResult {
  /** The names of the fields that were written. */
  written: string[];
  /** The names of the fields whose value could not be rendered. */
  failed: string[];
}

/**
 * Writes the fields of a source document into an exported one.
 *
 * `resolvePages` maps the index of a source page to the pages of the export
 * that came from it — a duplicated source page has more than one.
 */
export function writeFormFields(
  output: PDFDocument,
  source: FormSource,
  values: FormValues,
  resolvePages: (sourceIndex: number) => PDFPage[],
  fonts: BurnFonts,
  blackInkOnly = false,
  omitOptions?: ReadonlySet<string>,
): FormWriteResult {
  const written: string[] = [];
  const failed: string[] = [];
  const form = output.getForm();
  registerFaces(form, fonts);

  for (const field of source.fields) {
    if (field.kind === 'button' || field.kind === 'signature') {
      continue;
    }
    // A field whose pages are not part of the export has nothing to draw on.
    if (!field.widgets.some((widget) => resolvePages(widget.pageIndex).length > 0)) {
      continue;
    }
    const value = ownFormValue(values, field.name) ?? field.value;
    try {
      const model = blackInkOnly ? { ...field, textColor: BLACK_INK } : field;
      // A field whose widget lies under a box keeps neither its value nor
      // the list of values it offers: the list is text the file carries
      // (C6, AT-P2-B11).
      const drawn = writeField(
        form,
        model,
        value,
        resolvePages,
        fonts,
        omitOptions?.has(field.name) ?? false,
      );
      written.push(field.name);
      if (!drawn) failed.push(field.name);
    } catch {
      failed.push(field.name);
    }
  }

  if (failed.length > 0) {
    // The reader draws the fields itself when it cannot be done here.
    form.acroForm.dict.set(PDFName.of('NeedAppearances'), PDFBool.True);
  }

  return { written, failed };
}

/**
 * Writes one field into the form of the exported document.
 *
 * Returns whether the value could be drawn. A value with a character the
 * standard font does not carry keeps its place in the form and stands on the
 * page without a look; the reader draws it itself. A value whose letters join
 * is left to the reader the same way: the look of a widget is one run of
 * glyphs, and a shaped line is not one run.
 */
function writeField(
  form: ReturnType<PDFDocument['getForm']>,
  field: FormField,
  value: string,
  resolvePages: (sourceIndex: number) => PDFPage[],
  fonts: BurnFonts,
  omitOptions = false,
): boolean {
  if (field.kind === 'text') {
    const text = form.createTextField(field.name);
    if (field.multiline) text.enableMultiline();
    if (field.maxLength !== null) text.setMaxLength(field.maxLength);
    const font = faceForValue(value, fonts, field.font);
    setAppearance(text.acroField, field, faceName(font, fonts));
    text.setText(clip(value, field.maxLength));
    const drawn = placeWidgets(text, field, resolvePages, font);
    // The look the format drew names the size its own layout fitted into the
    // box. A field that names no size of its own keeps the auto of the file:
    // the reader (and the bake of a flattening) reads the zero as the ask
    // for the size that fits, the way the page sinks it.
    if (field.multiline && field.fontSize === null) {
      setAppearance(text.acroField, field, faceName(font, fonts));
    }
    // The look the library drew lays the value out with a rule of its own.
    // The page is the measure of the export: the lines the user read on the
    // page are the ones the reader of the kept form shows, so the look is
    // drawn with the rule of the page again (AT-X94).
    if (field.multiline && font) {
      writeMultilineLook(
        form.acroForm.dict.context,
        text.acroField,
        field.fontSize,
        font,
        faceName(font, fonts),
        field.textColor ?? BLACK_INK,
      );
    }
    return drawn;
  }

  if (field.kind === 'checkbox') {
    const box = form.createCheckBox(field.name);
    if (isChecked(value)) box.check();
    return placeWidgets(box, field, resolvePages, fonts.regular);
  }

  if (field.kind === 'radio') {
    return writeRadioField(form, field, value, resolvePages);
  }

  const choice =
    field.kind === 'optionlist'
      ? form.createOptionList(field.name)
      : form.createDropdown(field.name);
  if (field.options.length > 0 && !omitOptions) choice.setOptions(field.options);
  const font = faceForValue(value, fonts, field.font);
  setAppearance(choice.acroField, field, faceName(font, fonts));
  if (value.trim().length > 0) {
    if (field.kind === 'optionlist' && !field.options.includes(value)) {
      const items = selectedOptions(field, { [field.name]: value }).filter((option) =>
        field.options.includes(option),
      );
      if (items.length > 1) choice.enableMultiselect();
      if (items.length > 0) choice.select(items);
    } else {
      choice.select(value);
    }
  }
  return placeWidgets(choice, field, resolvePages, font);
}
/**
 * Puts the widgets of a field on the pages of the export.
 *
 * Returns whether every widget got a look of its own. A value the standard
 * font cannot draw leaves its widget on the page without one: the reader
 * draws the value itself, and the form says so.
 */
function placeWidgets(
  field: {
    addToPage(page: PDFPage, options?: Record<string, unknown>): void;
    acroField: PDFAcroField;
  },
  model: FormField,
  resolvePages: (sourceIndex: number) => PDFPage[],
  font: PDFFont | undefined,
): boolean {
  let drawn = true;

  for (const widget of model.widgets) {
    for (const page of resolvePages(widget.pageIndex)) {
      if (!placeWidget(field, page, widget, model.textColor ?? BLACK_INK, font)) drawn = false;
    }
  }

  return drawn;
}

/**
 * Puts one widget on a page, and says whether it got a look of its own.
 */
function placeWidget(
  field: {
    addToPage(page: PDFPage, options?: Record<string, unknown>): void;
    acroField: PDFAcroField;
  },
  page: PDFPage,
  model: FormWidget,
  ink: FieldInk,
  font: PDFFont | undefined,
): boolean {
  const { rect } = model;
  const kids = field.acroField.Kids();
  const before = kids?.size() ?? 0;

  try {
    field.addToPage(page, {
      x: rect.x,
      y: rect.y,
      width: rect.width,
      height: rect.height,
      // A widget the document kept off the screen stays hidden: the reader
      // shows nothing for it.
      hidden: model.hidden,
      font,
      // The ink the field names travels with the widget: the library speaks
      // a black of its own when the colour is not handed over (AT-X98).
      textColor: rgb(...inkNumbers(ink)),
      backgroundColor: undefined,
      borderColor: undefined,
      borderWidth: 0,
    });
    const ref = kidAt(field.acroField, before);
    // The flag that hid the widget travels with it: a box the document kept
    // off the screen alone keeps its place on paper.
    if (model.hideFlags !== undefined) {
      const placed = writtenWidget(field.acroField.dict.context, ref);
      if (placed) setHideFlags(placed, model.hideFlags);
    }
    if (!font) {
      // The format drew a look with the placeholder of the encoding where the
      // sign of the value stands. The look is taken off the widget again: the
      // reader draws the value the user typed, not a placeholder (AT-I21).
      if (ref) stripLook(field.acroField, ref);
      return false;
    }
    return true;
  } catch {
    // The value could not be drawn. The widget was made before the look was
    // drawn, so it stands on the page without one.
    const ref = kidAt(field.acroField, before);
    if (ref) page.node.addAnnot(ref);
    return false;
  }
}

/** The reference of the widget a field gained at a place of its kids. */
function kidAt(field: PDFAcroField, index: number): PDFRef | undefined {
  const kids = field.Kids();
  const ref = kids && kids.size() > index ? kids.get(index) : undefined;
  return ref instanceof PDFRef ? ref : undefined;
}

function clip(value: string, maxLength: number | null): string {
  if (maxLength === null || value.length <= maxLength) return value;
  return value.slice(0, maxLength);
}

/**
 * Takes the look of a widget off its dict.
 *
 * The format wrote a look it cannot speak for itself — a value the face
 * cannot encode, a line whose letters join. The reader draws the value from
 * the form alone, so the placeholder the format wrote in place of the value
 * must not stand in the file.
 */
function stripLook(field: PDFAcroField, ref: PDFRef): void {
  const widget = field.dict.context.lookup(ref);
  if (widget instanceof PDFDict) widget.delete(PDFName.of('AP'));
}
