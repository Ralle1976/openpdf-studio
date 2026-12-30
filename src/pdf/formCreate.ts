/**
 * Writing the fields the workbench authored on a page into the exported file.
 *
 * A field is not ink: it stays interactive in the file, so the kinds the
 * workbench authors are written as real fields of the form, the way Acrobat
 * places them. A radio group lays its options into the rectangle from the top
 * down; a signature field is the rectangle itself, with a look of its own so
 * a reader shows where the signature goes.
 *
 * The rectangle of a field is stored in the user space of its page. A page
 * that was flattened into a picture is made anew, and its user space is the
 * displayed space of the page it was made of — so a field is placed through
 * the displayed mapping there, like the ink is.
 */
import { PDFArray, PDFDict, PDFHexString, PDFName, PDFNumber, PDFRawStream } from '@cantoo/pdf-lib';
import type { PDFContext, PDFDocument, PDFPage } from '@cantoo/pdf-lib';

import { radioBoxes, RADIO_DEFAULT_OPTIONS } from '../core/acroform';
import type { FormValues } from '../core/acroform';
import { ownFormValue } from '../core/formValues';
import { displayedRect } from '../core/frame';
import type { PageBox } from '../core/frame';
import type { PlacedField, Rect } from '../core/types';
import { uniqueName } from './annotation';

/**
 * Writes the fields of one page into the form of the output.
 *
 * `space` says how the rectangle of a field is read: a copied page keeps the
 * user space it was stored in, a page made anew reads the displayed mapping.
 * A name that another field of the output carries already turns into one the
 * form does not carry yet, so a duplicated page or a merge cannot make two
 * fields stand under one name.
 */
export function writePlacedFields(
  output: PDFDocument,
  fields: readonly PlacedField[],
  page: PDFPage,
  box: PageBox,
  rotation: number,
  values: FormValues,
  usedNames: Set<string>,
  space: 'user' | 'displayed',
): void {
  const form = output.getForm();
  for (const field of fields) {
    if (!isFiniteRect(field.rect)) continue;
    const place = space === 'displayed' ? displayedRect(box, rotation, field.rect) : field.rect;
    if (!isFiniteRect(place)) continue;
    const name = uniqueName(usedNames, field.name);
    const initial = ownFormValue(values, field.name) ?? field.defaultValue ?? '';
    switch (field.kind) {
      case 'text':
        writeTextField(form, field, name, place, page, initial);
        break;
      case 'checkbox':
        writeCheckBox(form, field, name, place, page, initial);
        break;
      case 'dropdown':
        writeDropdown(form, field, name, place, page, initial);
        break;
      case 'radio':
        writeRadio(form, field, name, place, page, initial);
        break;
      case 'signature':
        writeSignature(output, name, place, page);
        break;
    }
  }
}

function writeTextField(
  form: ReturnType<PDFDocument['getForm']>,
  field: PlacedField,
  name: string,
  place: Rect,
  page: PDFPage,
  initial: string,
): void {
  const box = form.createTextField(name);
  if (place.height > 28) box.enableMultiline();
  if (field.required) box.enableRequired();
  if (initial.length > 0) box.setText(initial);
  box.addToPage(page, {
    x: place.x,
    y: place.y,
    width: place.width,
    height: place.height,
  });
}

function writeCheckBox(
  form: ReturnType<PDFDocument['getForm']>,
  field: PlacedField,
  name: string,
  place: Rect,
  page: PDFPage,
  initial: string,
): void {
  const box = form.createCheckBox(name);
  if (field.required) box.enableRequired();
  const checked = ['Yes', 'true', '1', 'On', 'checked'].includes(initial);
  if (checked) box.check();
  else box.uncheck();
  box.addToPage(page, {
    x: place.x,
    y: place.y,
    width: place.width,
    height: place.height,
  });
}

function writeDropdown(
  form: ReturnType<PDFDocument['getForm']>,
  field: PlacedField,
  name: string,
  place: Rect,
  page: PDFPage,
  initial: string,
): void {
  const options = field.options.length > 0 ? field.options : ['Option A', 'Option B', 'Option C'];
  const dropdown = form.createDropdown(name);
  dropdown.addOptions(options);
  if (field.required) dropdown.enableRequired();
  const trimmed = initial.trim();
  if (trimmed && options.includes(trimmed)) dropdown.select(trimmed);
  dropdown.addToPage(page, {
    x: place.x,
    y: place.y,
    width: place.width,
    height: place.height,
  });
}

/**
 * The radio group of a placed field: its options become the widgets of the
 * group, laid out from the top down, and the value the workbench carries for
 * it is the option the group holds in the file.
 */
function writeRadio(
  form: ReturnType<PDFDocument['getForm']>,
  field: PlacedField,
  name: string,
  place: Rect,
  page: PDFPage,
  initial: string,
): void {
  const options = field.options.length > 0 ? field.options : [...RADIO_GROUP_DEFAULTS];
  const group = form.createRadioGroup(name);
  if (field.required) group.enableRequired();
  const boxes = radioBoxes(place, options.length);
  options.forEach((option, index) => {
    const box = boxes[index]!;
    group.addOptionToPage(option, page, {
      x: box.x,
      y: box.y,
      width: box.width,
      height: box.height,
    });
  });
  const value = initial.trim();
  if (value && options.includes(value)) group.select(value);
}

/**
 * The signature field of a placed field.
 *
 * pdf-lib carries no signature field of its own, so the widget is built by
 * hand: a field of the kind `Sig` with a look that draws the border, dashed
 * like the line a signature waits on. It joins the fields of the form and the
 * annotations of its page, the way a field of the source would.
 */
function writeSignature(output: PDFDocument, name: string, place: Rect, page: PDFPage): void {
  const context = output.context;
  const look = context.register(lookOf(context, place));
  const appearance = PDFDict.withContext(context);
  appearance.set(PDFName.of('N'), look);

  const widget = PDFDict.withContext(context);
  widget.set(PDFName.of('Type'), PDFName.of('Annot'));
  widget.set(PDFName.of('Subtype'), PDFName.of('Widget'));
  widget.set(
    PDFName.of('Rect'),
    rectArray(context, [place.x, place.y, place.x + place.width, place.y + place.height]),
  );
  widget.set(PDFName.of('F'), PDFNumber.of(4));
  widget.set(PDFName.of('T'), PDFHexString.fromText(name));
  widget.set(PDFName.of('FT'), PDFName.of('Sig'));
  widget.set(PDFName.of('P'), page.ref);
  widget.set(PDFName.of('AP'), appearance);

  const ref = context.register(widget);
  fieldsOf(output).push(ref);
  page.node.addAnnot(ref);
}

/**
 * The look of a signature field: the border of the box, dashed, over the
 * whole of the widget. A reader draws it until a signature fills the field.
 */
function lookOf(context: PDFContext, place: Rect): PDFRawStream {
  const dict = PDFDict.withContext(context);
  dict.set(PDFName.of('Type'), PDFName.of('XObject'));
  dict.set(PDFName.of('Subtype'), PDFName.of('Form'));
  dict.set(PDFName.of('BBox'), rectArray(context, [0, 0, place.width, place.height]));
  dict.set(PDFName.of('Resources'), PDFDict.withContext(context));
  const w = rounded(place.width);
  const h = rounded(place.height);
  const drawing = `1.2 w 6 3 d 0 0 ${w} ${h} re S`;
  return PDFRawStream.of(dict, new TextEncoder().encode(drawing));
}

/**
 * The list the fields of the output stand in, made when the file has none.
 */
function fieldsOf(output: PDFDocument): PDFArray {
  const acroForm = output.getForm().acroForm;
  const fields = acroForm.dict.lookupMaybe(PDFName.of('Fields'), PDFArray);
  if (fields) return fields;
  const fresh = PDFArray.withContext(output.context);
  acroForm.dict.set(PDFName.of('Fields'), fresh);
  return fresh;
}

/** A rectangle whose every number and corner sum is one a reader can be given. */
function isFiniteRect(rect: Rect): boolean {
  return (
    [rect.x, rect.y, rect.width, rect.height].every(Number.isFinite) &&
    Number.isFinite(rect.x + rect.width) &&
    Number.isFinite(rect.y + rect.height)
  );
}

function rectArray(context: PDFContext, values: readonly number[]): PDFArray {
  const array = PDFArray.withContext(context);
  for (const value of values) array.push(PDFNumber.of(rounded(value)));
  return array;
}

function rounded(value: number): number {
  return Math.round(value * 100) / 100;
}

/** The option names a radio group carries before the workbench names any. */
const RADIO_GROUP_DEFAULTS: readonly string[] = [...RADIO_DEFAULT_OPTIONS];
