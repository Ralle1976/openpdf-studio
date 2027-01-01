/**
 * The entries of a dictionary, read the way a file may write them.
 *
 * The `lookupMaybe` of pdf-lib throws where the entry is of another type than
 * the one asked for: a file that writes `/F` as a name would end the export
 * with an error of the library instead of a refusal by name. A file may carry
 * anything under a key — an entry of the wrong sort names nothing here, and
 * never keeps the document from opening.
 */
import { PDFArray, PDFDict, PDFName, PDFNumber, PDFRef } from '@cantoo/pdf-lib';
import type { PDFObject } from '@cantoo/pdf-lib';

/** What a dictionary carries under a name, with a reference followed. */
export function entryOf(dict: PDFDict, name: string | PDFName): PDFObject | undefined {
  const key = typeof name === 'string' ? PDFName.of(name) : name;
  const entry = dict.get(key);
  return entry instanceof PDFRef ? dict.context.lookup(entry) : entry;
}

/** The entry of a dictionary as a number; undefined where it carries none, or something else. */
export function numberOf(dict: PDFDict, name: string | PDFName): PDFNumber | undefined {
  const entry = entryOf(dict, name);
  return entry instanceof PDFNumber ? entry : undefined;
}

/** The entry of a dictionary as a name; undefined where it carries none, or something else. */
export function nameOf(dict: PDFDict, name: string | PDFName): PDFName | undefined {
  const entry = entryOf(dict, name);
  return entry instanceof PDFName ? entry : undefined;
}

/** The entry of a dictionary as a dictionary; undefined where it carries none, or something else. */
export function dictOf(dict: PDFDict, name: string | PDFName): PDFDict | undefined {
  const entry = entryOf(dict, name);
  return entry instanceof PDFDict ? entry : undefined;
}

/** The entry of a dictionary as an array; undefined where it carries none, or something else. */
export function arrayOf(dict: PDFDict, name: string | PDFName): PDFArray | undefined {
  const entry = entryOf(dict, name);
  return entry instanceof PDFArray ? entry : undefined;
}
