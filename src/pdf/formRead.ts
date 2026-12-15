/**
 * Reading the interactive form of a document.
 *
 * pdf-lib owns the format; this module turns the fields of a document into the
 * plain model the workbench works with. A document without an AcroForm has no
 * form, and `readForm` says so instead of inventing an empty one.
 */
import {
  PDFArray,
  PDFCheckBox,
  PDFDict,
  PDFDocument,
  PDFDropdown,
  PDFName,
  PDFNumber,
  PDFOptionList,
  PDFRadioGroup,
  PDFSignature,
  PDFTextField,
} from '@cantoo/pdf-lib';
import type { PDFAcroForm, PDFField, PDFPage, PDFRef, PDFWidgetAnnotation } from '@cantoo/pdf-lib';

import { inkOfAppearance, inkOfComponents } from '../core/fieldInk';
import type { ExportPage } from '../core/types';
import type { FormField, FormFieldKind, FormWidget } from '../core/acroform';
import { calculationOrderOf, scriptsOf } from './formScripts';
import { redactionRects, rectsIntersect } from './redactBoxes';
import { hideFlagsOf } from './widgetVisibility';

/** What the workbench knows about the form of a document. */
export interface FormSource {
  /** The fields of the document. */
  fields: FormField[];
}

/**
 * Reads the form of a document.
 *
 * Returns null when the document has no interactive form, so a file without
 * fields never grows an empty one.
 */
export function readForm(doc: PDFDocument): FormSource | null {
  const acroForm = doc.catalog.getAcroForm();
  if (!acroForm) return null;

  const form = doc.getForm();
  const pages = doc.getPages();
  const order = calculationOrderOf(acroForm);
  const fields: FormField[] = [];

  for (const field of form.getFields()) {
    const kind = kindOf(field);
    if (!kind) continue;

    const widgets: FormWidget[] = [];
    // A radio group asks its widgets which of them stands for which option:
    // the field lists the options, the widget names its own on state out of
    // its /AP (§4.13). The states are spoken in the words the field speaks its
    // options, so the model holds one value space from the field to the widget.
    const spoken =
      field instanceof PDFRadioGroup ? spokenOnValues(field) : undefined;
    for (const widget of field.acroField.getWidgets()) {
      const pageIndex = pageIndexOfWidget(pages, widget);
      const rect = widget.getRectangle();
      const [annotIndex] = widgetAnnotIndexes(doc, pages, pageIndex, widget);
      const hideFlags = hideFlagsOf(widget);
      widgets.push({
        pageIndex,
        rect: { x: rect.x, y: rect.y, width: rect.width, height: rect.height },
        annotIndex: annotIndex ?? -1,
        hidden: hideFlags !== 0,
        hideFlags: hideFlags === 0 ? undefined : hideFlags,
        tint: tintOf(widget, field.acroField.dict),
        onValue: spoken?.get(widget.getOnValue()?.decodeText() ?? ''),
      });
    }

    fields.push({
      name: field.getName(),
      kind,
      value: readValue(field, kind),
      options: readOptions(field, kind),
      readOnly: field.isReadOnly(),
      required: field.isRequired(),
      multiline: field instanceof PDFTextField ? field.isMultiline() : false,
      maxLength: field instanceof PDFTextField ? field.getMaxLength() ?? null : null,
      fontSize: readFontSize(field),
      font: readFace(field, acroForm),
      textColor: inkOfAppearance(field.acroField.getDefaultAppearance()),
      signed: kind === 'signature' && field.acroField.dict.has(PDFName.of('V')),
      script: scriptsOf(field, order),
      widgets,
    });
  }

  return { fields };
}

/**
 * Drops the given annotations from a copied page.
 *
 * The export calls this for the widgets of the source, so the new widgets do
 * not lie on top of the old ones.
 */
export function stripAnnots(page: PDFPage, indexes: readonly number[]): void {
  if (indexes.length === 0) return;
  const annots = page.node.lookupMaybe(PDFName.of('Annots'), PDFArray);
  if (!annots) return;
  for (const index of [...indexes].sort((a, b) => b - a)) {
    if (index < 0 || index >= annots.size()) continue;
    annots.remove(index);
  }
}

/**
 * The background a widget's mark names.
 *
 * A widget can name a colour of its own behind its value (/MK /BG): the paper
 * a reader paints the value on. The mark stands on the widget, or — where the
 * field and its one widget share a dictionary — on the field beside it; the
 * widget is asked first. A grey speaks one number, a colour three, a printing
 * colour four, and the printing colour is turned the way ink turns into light.
 * A mark that names none of these, or a number that is not a number, names
 * nothing.
 */
function tintOf(widget: PDFWidgetAnnotation, fieldDict: PDFDict): FormWidget['tint'] {
  const mark =
    widget.dict.lookupMaybe(PDFName.of('MK'), PDFDict) ??
    fieldDict.lookupMaybe(PDFName.of('MK'), PDFDict);
  if (!mark) return undefined;
  const bg = mark.lookupMaybe(PDFName.of('BG'), PDFArray);
  if (!bg) return undefined;

  const numbers: number[] = [];
  for (let index = 0; index < bg.size(); index += 1) {
    const component = bg.get(index);
    numbers.push(component instanceof PDFNumber ? component.asNumber() : Number.NaN);
  }
  // The colour the components name is the one the ink of the field names:
  // a grey, a colour, a printing colour turned — one turn for the whole
  // workbench (§4.13).
  return inkOfComponents(numbers);
}

function kindOf(field: PDFField): FormFieldKind | null {
  if (field instanceof PDFTextField) return 'text';
  if (field instanceof PDFCheckBox) return 'checkbox';
  if (field instanceof PDFDropdown) return 'dropdown';
  if (field instanceof PDFOptionList) return 'optionlist';
  if (field instanceof PDFRadioGroup) return 'radio';
  if (field instanceof PDFSignature) return 'signature';
  return 'button';
}

function readValue(field: PDFField, kind: FormFieldKind): string {
  switch (kind) {
    case 'text':
      return field instanceof PDFTextField ? (field.getText() ?? '') : '';
    case 'checkbox':
      return field instanceof PDFCheckBox ? (field.isChecked() ? 'Yes' : 'Off') : '';
    case 'dropdown':
    case 'optionlist':
      return field instanceof PDFDropdown || field instanceof PDFOptionList
        ? field.getSelected().join(', ')
        : '';
    case 'radio':
      return field instanceof PDFRadioGroup ? (field.getSelected() ?? '') : '';
    default:
      return '';
  }
}

function readOptions(field: PDFField, kind: FormFieldKind): string[] {
  if (kind === 'dropdown' && field instanceof PDFDropdown) return field.getOptions();
  if (kind === 'optionlist' && field instanceof PDFOptionList) return field.getOptions();
  if (kind === 'radio' && field instanceof PDFRadioGroup) return field.getOptions();
  return [];
}

/**
 * The states the widgets of a radio group stand for, in the words the field
 * speaks its options.
 *
 * A file without export values says the on value of the `/AP` itself; a file
 * that carries export values (`/Opt`) names the state of a widget by the
 * export value its on value maps to — the same word the value of the field
 * carries, so a choice and its widget find each other.
 */
function spokenOnValues(field: PDFRadioGroup): Map<string, string> {
  const spoken = new Map<string, string>();
  const onValues = field.acroField.getOnValues();
  const exportValues = field.acroField.getExportValues();
  for (let index = 0; index < onValues.length; index += 1) {
    const on = onValues[index]?.decodeText();
    if (on === undefined) continue;
    const exportValue = exportValues?.[index]?.decodeText();
    spoken.set(on, exportValue ?? on);
  }
  return spoken;
}

/**
 * The font size of the default appearance of a field.
 */
function readFontSize(field: PDFField): number | null {
  const appearance = field.acroField.getDefaultAppearance();
  if (!appearance) return null;
  const match = /([\d.]+)\s+Tf/.exec(appearance);
  if (!match) return null;
  const size = Number.parseFloat(match[1] ?? '');
  return Number.isFinite(size) && size > 0 ? size : null;
}

/** The faces whose word itself names a face of the alphabet, when no resource answers. */
const KNOWN_FACES = new Set([
  'Helvetica',
  'Helvetica-Bold',
  'Helvetica-Oblique',
  'Helvetica-BoldOblique',
  'Arial',
  'Times',
  'Times-Roman',
  'Times-Bold',
  'Times-Italic',
  'Times-BoldItalic',
  'Courier',
  'Courier-Bold',
  'Courier-Oblique',
  'Courier-BoldOblique',
  'CourierNew',
  'Symbol',
  'ZapfDingbats',
]);

/**
 * The face the default appearance of a field names.
 *
 * The appearance speaks its face by the name of a resource of the form
 * (`/TiRo 12 Tf`), and the resource answers with the face itself — the
 * BaseFont its dictionary carries (`Times-Roman`). A file of a careless
 * writer names the face and carries no resource; where the word itself is
 * the name of a face of the alphabet, the word is taken. A word no resource
 * answers and no face carries names nothing.
 */
function readFace(field: PDFField, acroForm: PDFAcroForm): string | null {
  const appearance = field.acroField.getDefaultAppearance();
  if (!appearance) return null;
  const match = /\/([^\s/]+)\s+(?:[\d.]+\s+)?Tf/.exec(appearance);
  if (!match) return null;
  const name = match[1]!;
  const base = acroForm.dict
    .lookupMaybe(PDFName.of('DR'), PDFDict)
    ?.lookupMaybe(PDFName.of('Font'), PDFDict)
    ?.lookupMaybe(PDFName.of(name), PDFDict)
    ?.lookupMaybe(PDFName.of('BaseFont'), PDFName);
  if (base) {
    const face = base.asString();
    // BaseFont as PDFName includes leading slash; strip it for the model
    return face.startsWith('/') ? face.slice(1) : face;
  }
  return KNOWN_FACES.has(name) ? name : null;
}

/**
 * The index of the page a widget belongs to.
 */
function pageIndexOfWidget(pages: readonly PDFPage[], widget: PDFWidgetAnnotation): number {
  const pageRef = widget.P();
  if (!pageRef) return -1;
  return pages.findIndex((page) => sameRef(page.ref, pageRef));
}

/**
 * The indexes of the annotations of a page that are the given widget.
 */
function widgetAnnotIndexes(
  doc: PDFDocument,
  pages: readonly PDFPage[],
  pageIndex: number,
  widget: PDFWidgetAnnotation,
): number[] {
  const page = pages[pageIndex];
  if (!page) return [];
  const annots = page.node.lookupMaybe(PDFName.of('Annots'), PDFArray);
  if (!annots) return [];

  const indexes: number[] = [];
  for (let index = 0; index < annots.size(); index += 1) {
    const entry = annots.get(index);
    const dict = entry instanceof PDFDict ? entry : (doc.context.lookup(entry) as PDFDict | undefined);
    if (dict && dict === widget.dict) indexes.push(index);
  }
  return indexes;
}

function sameRef(a: PDFRef, b: PDFRef): boolean {
  return a.objectNumber === b.objectNumber && a.generationNumber === b.generationNumber;
}

/**
 * The fields whose widgets lie under a box, by the document they belong to.
 *
 * The value of such a field is not written into the file: what the box hides
 * cannot be read from the file, and the value of a field is written into it
 * twice - in the form and in the look of the widget.
 */
export function hiddenFieldNames(
  forms: ReadonlyMap<string, FormSource>,
  pages: readonly ExportPage[],
): Map<string, Set<string>> {
  const hidden = new Map<string, Set<string>>();
  for (const page of pages) {
    const boxes = redactionRects(page);
    if (boxes.length === 0) continue;
    const form = forms.get(page.sourceDocId);
    if (!form) continue;
    for (const field of form.fields) {
      const under = field.widgets.some(
        (widget) =>
          widget.pageIndex === page.sourceIndex &&
          boxes.some((box) => rectsIntersect(box, widget.rect)),
      );
      if (!under) continue;
      const names = hidden.get(page.sourceDocId) ?? new Set<string>();
      names.add(field.name);
      hidden.set(page.sourceDocId, names);
    }
  }
  return hidden;
}

/**
 * The annotations of a source page that belong to a field the export writes
 * again.
 */
export function widgetAnnotsOf(form: FormSource, sourceIndex: number): number[] {
  const indexes: number[] = [];
  for (const field of form.fields) {
    // A button and a signature field are not written again, so their widgets
    // of the source stay on the copied page; every written kind loses them.
    if (field.kind === 'button' || field.kind === 'signature') continue;
    for (const widget of field.widgets) {
      if (widget.pageIndex === sourceIndex && widget.annotIndex >= 0) indexes.push(widget.annotIndex);
    }
  }
  return indexes;
}
