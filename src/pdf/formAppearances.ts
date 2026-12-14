/**
 * The words the default appearances of the written fields speak (§4.13).
 *
 * A reader that draws a field itself reads the default appearance of the
 * field: the word it speaks for the face, the size the field asks for, and
 * the colour. The words the appearances speak for their faces are the ones
 * the `/DR` of the form carries the faces under, so a reader that draws a
 * field itself finds the face the word names.
 *
 * A field of one line without a size of its own keeps a readable one; a field
 * of more lines than one names the auto of the format — the zero — so the
 * file asks for the size the box needs, the way the page sinks an unasked
 * value to fit (AT-X76), and the bake of a flattening reads the same zero as
 * the ask for its own sinking.
 */
import { PDFDict, PDFName } from '@cantoo/pdf-lib';
import type { PDFDocument, PDFFont } from '@cantoo/pdf-lib';

import type { FormField } from '../core/acroform';
import { BLACK_INK, inkNumbers } from '../core/fieldInk';
import type { BurnFonts } from './faces';

/** The size a field of one line asks for when it names none of its own. */
const DEFAULT_FIELD_SIZE = 12;

/** The size of the format that says: the size that fits the box. */
const AUTO_SIZE = 0;

/**
 * The word the default appearance speaks for the face the value was drawn
 * with — the same word the resources of the form carry it under, so a reader
 * that draws the field itself finds the face the word names.
 */
export function faceName(font: PDFFont | undefined, fonts: BurnFonts): string {
  if (font && font === fonts.times) return 'Times-Roman';
  if (font && font === fonts.courier) return 'Courier';
  return 'Helv';
}

/**
 * Writes the default appearance of a field: the face the value is drawn
 * with, at the size the field asks for, in the colour the field names —
 * black where the file names none (§4.13).
 */
export function setAppearance(
  field: { setDefaultAppearance(appearance: string): void },
  model: FormField,
  name: string,
): void {
  const auto = model.multiline ? AUTO_SIZE : DEFAULT_FIELD_SIZE;
  const [red, green, blue] = inkNumbers(model.textColor ?? BLACK_INK);
  field.setDefaultAppearance(`/${name} ${model.fontSize ?? auto} Tf ${red} ${green} ${blue} rg`);
}

/**
 * Names the faces the export draws fields with in the resources of the form.
 *
 * The words the default appearances speak for their faces are the ones the
 * `/DR` of the form carries: a reader that draws a field itself looks the
 * word of its appearance up there, so the export writes every face it draws
 * with under the word its appearances speak — and a face the form does not
 * name is a face no reader finds.
 */
export function registerFaces(
  form: ReturnType<PDFDocument['getForm']>,
  fonts: BurnFonts,
): void {
  const dict = form.acroForm.dict;
  const context = dict.context;
  let dr = dict.lookupMaybe(PDFName.of('DR'), PDFDict);
  if (!dr) {
    dr = context.obj({}) as PDFDict;
    dict.set(PDFName.of('DR'), dr);
  }
  let fontMap = dr.lookupMaybe(PDFName.of('Font'), PDFDict);
  if (!fontMap) {
    fontMap = context.obj({}) as PDFDict;
    dr.set(PDFName.of('Font'), fontMap);
  }
  fontMap.set(PDFName.of('Helv'), fonts.regular.ref);
  if (fonts.times) fontMap.set(PDFName.of('Times-Roman'), fonts.times.ref);
  if (fonts.courier) fontMap.set(PDFName.of('Courier'), fonts.courier.ref);
}
