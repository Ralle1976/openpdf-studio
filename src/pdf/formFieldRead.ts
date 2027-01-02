/**
 * One field of a form, as the reader reads it.
 *
 * pdf-lib owns the format; this module turns one field of a document into the
 * plain model the workbench works with. The getters of pdf-lib throw where a
 * file carries another sort under a name than the one asked for, and they
 * name a rectangle that does not read as an error: a widget without a place
 * is left out here. What else does not read is left to the caller.
 */
import {
  PDFArray,
  PDFCheckBox,
  PDFDict,
  PDFDropdown,
  PDFName,
  PDFNumber,
  PDFOptionList,
  PDFRadioGroup,
  PDFRef,
  PDFSignature,
  PDFTextField,
} from '@cantoo/pdf-lib';
import type { PDFAcroForm, PDFDocument, PDFField, PDFPage, PDFWidgetAnnotation } from '@cantoo/pdf-lib';

import type { FormField, FormFieldKind, FormWidget } from '../core/acroform';
import { inkOfAppearance, inkOfComponents } from '../core/fieldInk';
import { scriptsOf } from './formScripts';
import { hideFlagsOf } from './widgetVisibility';

/** What the reader of a field needs of the document the field stands in. */
export interface FormWalk {
  doc: PDFDocument;
  pages: readonly PDFPage[];
  acroForm: PDFAcroForm;
  /** The calculation order of the form, by the object number of a field. */
  order: ReadonlyMap<number, number>;
}

/**
 * Reads one field, under the name the caller read for it. Throws where pdf-lib
 * cannot hand the field over.
 */
export function readOneField(field: PDFField, name: string, walk: FormWalk): FormField {
  const widgets: FormWidget[] = [];
  // A radio group asks its widgets which of them stands for which option:
  // the field lists the options, the widget names its own on state out of
  // its /AP (§4.13). The states are spoken in the words the field speaks its
  // options, so the model holds one value space from the field to the widget.
  const spoken = field instanceof PDFRadioGroup ? spokenOnValues(field) : undefined;
  for (const widget of field.acroField.getWidgets()) {
    const rect = placeOf(widget);
    if (!rect) continue;
    const pageIndex = pageIndexOfWidget(walk.pages, widget);
    const [annotIndex] = annotIndexesOf(walk, pageIndex, widget);
    const hideFlags = hideFlagsOf(widget);
    widgets.push({
      pageIndex,
      rect,
      annotIndex: annotIndex ?? -1,
      hidden: hideFlags !== 0,
      hideFlags: hideFlags === 0 ? undefined : hideFlags,
      tint: tintOf(widget, field.acroField.dict),
      onValue: spoken?.get(widget.getOnValue()?.decodeText() ?? ''),
    });
  }

  const kind = kindOf(field);
  return {
    name,
    kind,
    value: readValue(field, kind),
    options: readOptions(field, kind),
    readOnly: field.isReadOnly(),
    required: field.isRequired(),
    multiline: field instanceof PDFTextField ? field.isMultiline() : false,
    maxLength: field instanceof PDFTextField ? field.getMaxLength() ?? null : null,
    fontSize: readFontSize(field),
    font: readFace(field, walk.acroForm),
    textColor: inkOfAppearance(field.acroField.getDefaultAppearance()),
    signed: kind === 'signature' && field.acroField.dict.has(PDFName.of('V')),
    script: scriptsOf(field, walk.order),
    widgets,
  };
}

/**
 * The place of a widget on its page, turned the way pdf-lib turns it; undefined
 * where the file names no rectangle that reads. A field without kids is its
 * own widget, and one that carries no rectangle has no place on a page.
 */
function placeOf(widget: PDFWidgetAnnotation): FormWidget['rect'] | undefined {
  const named = widget.dict.get(PDFName.of('Rect'));
  const rect = named instanceof PDFRef ? widget.dict.context.lookup(named) : named;
  if (!(rect instanceof PDFArray) || rect.size() !== 4) return undefined;
  const corners = rect.asArray().map((corner) => (corner instanceof PDFNumber ? corner.asNumber() : Number.NaN));
  if (corners.some((corner) => !Number.isFinite(corner))) return undefined;
  const [left, bottom, right, top] = corners as [number, number, number, number];
  return {
    x: Math.min(left, right),
    y: Math.min(bottom, top),
    width: Math.abs(left - right),
    height: Math.abs(bottom - top),
  };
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

function kindOf(field: PDFField): FormFieldKind {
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
function annotIndexesOf(
  walk: FormWalk,
  pageIndex: number,
  widget: PDFWidgetAnnotation,
): number[] {
  const page = walk.pages[pageIndex];
  if (!page) return [];
  const annots = page.node.lookupMaybe(PDFName.of('Annots'), PDFArray);
  if (!annots) return [];

  const indexes: number[] = [];
  for (let index = 0; index < annots.size(); index += 1) {
    const entry = annots.get(index);
    const dict = entry instanceof PDFDict ? entry : (walk.doc.context.lookup(entry) as PDFDict | undefined);
    if (dict && dict === widget.dict) indexes.push(index);
  }
  return indexes;
}

function sameRef(a: PDFRef, b: PDFRef): boolean {
  return a.objectNumber === b.objectNumber && a.generationNumber === b.generationNumber;
}
