/**
 * The lines of a value a flattening draws with the page's own rule.
 *
 * The page lays a value of more lines than one into the box of its widget
 * with the rule of [`fieldLines`](../core/fieldLines.ts): it wraps at the
 * width of the box and sinks a value that names no size of its own until the
 * block fits. The bake asks that same rule for its lines, so the file shows
 * the lines the user read on the page and not the ones a library of its own
 * would have made of them. A value whose letters join is no part of this: a
 * shaped line stays with the reader, the way it always did (AT-X64).
 */
import {
  PDFAcroText,
  PDFName,
  PDFNumber,
  clip,
  endPath,
  popGraphicsState,
  pushGraphicsState,
  rectangle,
  rgb,
} from '@cantoo/pdf-lib';
import type {
  PDFAcroField,
  PDFFont,
  PDFPage,
  PDFWidgetAnnotation,
} from '@cantoo/pdf-lib';

import { fieldTextLayout } from '../core/fieldLines';
import { BLACK_INK, inkNumbers, inkOfAppearance } from '../core/fieldInk';
import { carriedFor } from './faces';
import type { BurnFonts } from './faces';
import { needsUnicodeFont } from './unicodeFont';

/** A box of a widget, in the points of its page. */
type Box = ReturnType<PDFWidgetAnnotation['getRectangle']>;

/** The bit of the field flags that says the field takes more lines than one. */
const MULTILINE = 1 << 12;

/** The size a field asks for, inside its default appearance. */
const SIZE = /(\d+(?:\.\d+)?)\s+Tf/;

/** The face a default appearance draws with, under the word it is carried by. */
const FACE = /\/([A-Za-z-]+)/;

/**
 * The ink of a value of more lines than one, laid out the way the page laid
 * it out — or null when the bake has no lines of its own to make: a field
 * that takes no more lines than one, a value that is empty, a value whose
 * letters join, and a value no face of the export draws.
 */
export function multilineInk(
  field: PDFAcroField,
  rect: Box,
  fonts: BurnFonts,
): ((page: PDFPage) => void) | null {
  if (!(field instanceof PDFAcroText) || !multilineOf(field)) return null;
  const text = field.getValue()?.decodeText() ?? '';
  if (text.trim().length === 0 || rect.width <= 0 || rect.height <= 0) return null;
  const font = fontOf(field, text, fonts);
  if (!font) return null;
  // The colour the appearance names for its value: the bake keeps the
  // colour the reader showed (§4.13).
  const ink = inkOfAppearance(field.getDefaultAppearance()) ?? BLACK_INK;

  const layout = fieldTextLayout(
    text,
    { multiline: true, fontSize: sizeOf(field) ?? null },
    rect,
    (line, size) => font.widthOfTextAtSize(line, size),
  );

  return (page) => {
    // A field that names a size of its own keeps it, and the box cuts what
    // still runs past it — the way the box of the page cuts it.
    page.pushOperators(
      pushGraphicsState(),
      rectangle(rect.x, rect.y, rect.width, rect.height),
      clip(),
      endPath(),
    );
    layout.lines.forEach((line, index) => {
      // A line whose baseline runs past the bottom of the box is no line the
      // box holds: the page cuts it there, and the file keeps the same lines.
      const baseline = rect.y + layout.first - index * layout.lineHeight;
      if (line.length === 0 || baseline < rect.y) return;
      page.drawText(line, {
        x: rect.x + layout.inset,
        y: baseline,
        size: layout.size,
        font,
        color: rgb(...inkNumbers(ink)),
      });
    });
    page.pushOperators(popGraphicsState());
  };
}

/** Whether the field takes a value of more lines than one. */
function multilineOf(field: PDFAcroField): boolean {
  const flags = field.dict.lookupMaybe(PDFName.of('Ff'), PDFNumber)?.asNumber() ?? 0;
  return (flags & MULTILINE) !== 0;
}

/**
 * The face the value of a field is baked with.
 *
 * The face the field names is honoured where the alphabet of the value fits
 * it, the way the writer honoured it when it wrote the field: a field of the
 * times face keeps the times, a field of the courier face keeps its own, and
 * a value that reaches past the encoding of the standard fonts asks for the
 * face of its alphabet. A face whose letters join is no answer here: a shaped
 * line stays with the reader.
 */
function fontOf(field: PDFAcroField, text: string, fonts: BurnFonts): PDFFont | undefined {
  if (needsUnicodeFont(text)) {
    const carried = carriedFor(text, fonts, 'regular');
    return carried && !carried.shaper ? carried.font : undefined;
  }
  const face = FACE.exec(field.getDefaultAppearance() ?? '')?.[1] ?? '';
  if (/^Times/i.test(face)) return fonts.times ?? fonts.regular;
  if (/^Courier/i.test(face)) return fonts.courier ?? fonts.regular;
  return fonts.regular;
}

/** The size a field asks for in its default appearance, when it names one. */
export function sizeOf(field: PDFAcroField): number | undefined {
  const asked = Number(field.getDefaultAppearance()?.match(SIZE)?.[1]);
  return asked > 0 ? asked : undefined;
}
