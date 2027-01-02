/**
 * The name of a field, as the file writes it.
 *
 * The name of a field is the names of its parents in front, joined by a dot
 * (§12.7.3.1 of PDF 32000-1). pdf-lib walks the chain of the parents without
 * an end - a file that names a field as its own ancestor ends the walk in a
 * stack overflow - and decodes every part with a spread that a long name
 * breaks. The walk here ends at a depth and at a length: a field whose name
 * does not read within them is not read.
 */
import { PDFDict, PDFHexString, PDFName, PDFRef, PDFString } from '@cantoo/pdf-lib';
import type { PDFAcroField } from '@cantoo/pdf-lib';

import { textWithin } from './stringText';

/** How many signs the name of a field holds at most to be read. */
export const MAX_FIELD_NAME_SIGNS = 4096;
/** How deep the chain of the parents of a field is walked. */
const MAX_PARENT_DEPTH = 32;
/** The bytes a name may take: UTF-16 with its mark, four bytes a sign at most. */
const MAX_FIELD_NAME_BYTES = MAX_FIELD_NAME_SIGNS * 4;

/** The name of the field; null where it does not read within the depth and the length. */
export function fieldNameOf(field: PDFAcroField): string | null {
  const parts: string[] = [];
  const walked = new Set<PDFDict>();
  let signs = 0;
  let at: PDFAcroField | undefined = field;
  for (let depth = 0; at; depth += 1) {
    if (depth >= MAX_PARENT_DEPTH || walked.has(at.dict)) return null;
    walked.add(at.dict);
    // The name is read from the dictionary, not through pdf-lib: its reader
    // throws over a name written in another shape and ends the read of the form.
    const entry = at.dict.get(PDFName.of('T'));
    const partial = entry instanceof PDFRef ? at.dict.context.lookup(entry) : entry;
    if (partial !== undefined && !(partial instanceof PDFString || partial instanceof PDFHexString)) return null;
    // A field without a name of its own is named by nothing, as pdf-lib names it.
    const text = partial === undefined ? '' : textWithin(partial, MAX_FIELD_NAME_BYTES);
    if (text === null) return null;
    // A dot stands between two parts.
    signs += text.length + (parts.length > 0 ? 1 : 0);
    if (signs > MAX_FIELD_NAME_SIGNS) return null;
    parts.unshift(text);
    at = at.getParent();
  }
  return parts.join('.');
}
