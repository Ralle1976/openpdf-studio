/**
 * The faces the ink is drawn with.
 *
 * The standard fonts of the format encode their text in WinAnsi — the Latin
 * alphabet and a handful of its marks. Ink that reaches past that wall is
 * drawn with a face of its own: the face of the alphabet the sign belongs to.
 * A line is drawn with **one** face — the face that carries every sign of the
 * line — so a line of two alphabets keeps one typeface and stays one text in
 * the file. The gate refuses a line no face carries, so the question of which
 * face draws a line always has an answer.
 *
 * The question is asked of the face itself — the bytes of a face say which
 * signs it carries — so the gate and the drawing cannot disagree about what a
 * face can do.
 */
import type { PDFFont } from '@cantoo/pdf-lib';

import { familyOf, steersInk, weightFor } from '../core/faces';
import type { FaceFamily, FaceWeight } from '../core/faces';
import { encodable } from './winAnsi';
import type { CarriedFace, UnicodeFont } from './unicodeFont';
import { shapedWidth } from './shapedInk';

export interface BurnFonts {
  regular: PDFFont;
  bold: PDFFont;
  oblique: PDFFont;
  /**
   * The faces of the alphabet the fields of a source name: a field whose look
   * names a face of its own keeps it in the export, so what a reader sees of
   * a field is the face the file asked for, not the one the writer chose.
   */
  times?: PDFFont;
  courier?: PDFFont;
  /**
   * The faces the export embedded, when the ink needed one. A line that
   * reaches past the encoding of the standard fonts is drawn with the face of
   * its alphabet, and a line that measures itself is measured by the very
   * face it will draw with — so the place a centred layer takes is the place
   * its face says.
   */
  unicode?: UnicodeFont;
}

/**
 * The signs of a text the standard fonts cannot encode.
 *
 * The question is asked of the table of WinAnsi (`src/pdf/winAnsi.ts`), not of
 * the engine: the engine of the tree used to throw for a sign outside the
 * encoding and now keeps the line and writes the placeholder instead, so the
 * gate asked of the engine would stop refusing. The table is generated from
 * the encoding the standard fonts speak and travels with the tree, the way the
 * faces do. It is asked before any face is loaded: whether a text needs a
 * face at all is known without the bytes of one.
 */
export function unencodable(text: string): string[] {
  const signs = new Set<string>();
  for (const sign of new Set(text)) {
    if (sign === '\n' || sign === '\r') continue;
    if (!encodable(sign.codePointAt(0)!)) signs.add(sign);
  }
  return [...signs];
}

/** Whether a text reaches past the encoding of a standard font. */
export function needsUnicodeFont(text: string): boolean {
  return unencodable(text).length > 0;
}

/**
 * The families the signs of a line reach past the standard font for, in the
 * order the signs stand.
 *
 * A line of two alphabets asks for two families: the face that draws it is
 * the one that carries both, and it is not always the family of the first
 * sign.
 */
export function familiesOfText(text: string): FaceFamily[] {
  const families: FaceFamily[] = [];
  for (const sign of unencodable(text)) {
    const codePoint = sign.codePointAt(0)!;
    if (steersInk(codePoint)) continue;
    const family = familyOf(codePoint);
    if (!families.includes(family)) families.push(family);
  }
  return families;
}

/**
 * The carried face that draws a line, or null when the standard font draws it
 * or no carried face carries every sign.
 *
 * The families are tried in the order the signs stand, and the first face that
 * carries the whole line is taken — so the gate that embeds the face and the
 * drawing that uses it make the same choice.
 */
export function carriedFor(text: string, fonts: BurnFonts, weight: FaceWeight): CarriedFace | null {
  if (!needsUnicodeFont(text)) return null;
  for (const family of familiesOfText(text)) {
    const carried = fonts.unicode?.face(family, weightFor(family, weight));
    if (carried && fonts.unicode!.carries(carried, text)) return carried;
  }
  return null;
}

/**
 * The width of a line, measured with the face it is drawn with.
 *
 * A line whose letters join is measured by its shaper: the glyphs the shaping
 * makes are the ones the line advances by.
 */
export function widthOfText(
  text: string,
  fonts: BurnFonts,
  weight: FaceWeight,
  size: number,
): number {
  const carried = carriedFor(text, fonts, weight);
  if (carried?.shaper) return shapedWidth(carried.shaper, text, size);
  return (carried?.font ?? fonts[weight]).widthOfTextAtSize(text, size);
}

/**
 * The face a value of the form is drawn with, or undefined when the look is
 * left to the reader.
 *
 * The look of a field is written by the format with one face, so a value
 * needs a face that carries every sign of it. The face the field names is
 * honoured where the alphabet of the value fits it: a field of the times face
 * keeps its face, a field of the courier face keeps its own, and a field
 * whose face is one the writer does not carry is drawn with the face of the
 * writer. A value no carried face covers and the standard font cannot encode
 * is left out of a look entirely: the format would write the placeholder of
 * the encoding in place of the sign, so the value keeps its place and the
 * form asks the reader to draw it (AT-I21). A value whose face shapes its
 * line is left to the reader as well: the look of a widget is one run of
 * glyphs, and a shaped line cannot be written into it.
 */
export function faceForValue(value: string, fonts: BurnFonts, face?: string | null): PDFFont | undefined {
  if (!needsUnicodeFont(value)) {
    if (face && /^Times/i.test(face)) return fonts.times ?? fonts.regular;
    if (face && /^Courier/i.test(face)) return fonts.courier ?? fonts.regular;
    return fonts.regular;
  }
  const carried = carriedFor(value, fonts, 'regular');
  if (!carried) return undefined;
  return carried.shaper ? undefined : carried.font;
}
