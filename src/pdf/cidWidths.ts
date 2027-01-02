/**
 * The widths of the CIDs of a descendant font, read out of its /W array.
 *
 * A Type 0 font draws its words with CIDs; the width of every CID stands in
 * the /W array of the descendant font the font names. A width the array does
 * not name is a width the /DW of the font takes.
 */
import { PDFArray, PDFNumber } from '@cantoo/pdf-lib';
import type { PDFContext } from '@cantoo/pdf-lib';

import { resolveOf } from './cmapParse';
import { ContentStreamError } from './contentSyntax';

/** The highest CID the format names. */
const MAX_CID = 0xffff;

/**
 * The widths of the CIDs of a descendant font, read out of its /W array.
 *
 * The array carries its widths in two forms: a code and an array of widths
 * for the codes from there on, and two codes with one width for the codes
 * between them. A width the array does not name is a width the /DW of the
 * font takes; that default is the promise of the file, not a guess.
 *
 * Throws a ContentStreamError for a /W the walker cannot read.
 */
export function readWidths(context: PDFContext, array: PDFArray): Map<number, number> {
  const widths = new Map<number, number>();
  let at = 0;
  while (at < array.size()) {
    const first = resolveOf(context, array.get(at));
    if (!(first instanceof PDFNumber)) {
      throw new ContentStreamError('the /W array of a font starts with no code');
    }
    const code = first.asNumber();
    if (!Number.isInteger(code) || code < 0 || code > MAX_CID) {
      throw new ContentStreamError(`the /W array names the code ${code} no font has`);
    }
    const next = resolveOf(context, array.get(at + 1));
    if (next instanceof PDFArray) {
      for (let index = 0; index < next.size(); index += 1) {
        const width = next.lookupMaybe(index, PDFNumber)?.asNumber();
        if (width === undefined || !Number.isFinite(width)) {
          throw new ContentStreamError('the /W array carries a width that is no number');
        }
        widths.set(code + index, width);
      }
      at += 2;
      continue;
    }
    // The other form is two codes with one width for the codes between them:
    // the second code stands where the array would carry the widths of a run.
    const last = next;
    const width = resolveOf(context, array.get(at + 2));
    if (!(last instanceof PDFNumber) || !(width instanceof PDFNumber)) {
      throw new ContentStreamError('the /W array carries a range that is not two codes and a width');
    }
    const end = last.asNumber();
    if (!Number.isInteger(end) || end < code || end > MAX_CID) {
      throw new ContentStreamError(`the /W array carries a range that ends before it begins`);
    }
    for (let run = code; run <= end; run += 1) widths.set(run, width.asNumber());
    at += 3;
  }
  return widths;
}
