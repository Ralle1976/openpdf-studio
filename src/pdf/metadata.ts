/**
 * The properties of a PDF file.
 *
 * The format itself belongs to pdf-lib; this module decides which properties
 * the workbench knows, how they are read and how they are written back.
 */
import { PDFDict, PDFName, PDFString } from '@cantoo/pdf-lib';
import type { PDFDocument } from '@cantoo/pdf-lib';

import { normalizeMetadata } from '../core/metadata';
import type { PdfMetadata } from '../core/metadata';

/** The keys of the info dictionary the workbench reads and writes. */
const INFO_KEYS = [
  { key: 'Title', field: 'title' },
  { key: 'Author', field: 'author' },
  { key: 'Subject', field: 'subject' },
  { key: 'Keywords', field: 'keywords' },
  { key: 'Creator', field: 'creator' },
  { key: 'Producer', field: 'producer' },
] as const;

/**
 * The properties a document carries.
 *
 * A property the file does not have is an empty string, never `undefined`.
 */
export function readMetadata(document: PDFDocument): PdfMetadata {
  return normalizeMetadata({
    title: document.getTitle(),
    author: document.getAuthor(),
    subject: document.getSubject(),
    keywords: document.getKeywords(),
    creator: document.getCreator(),
    producer: document.getProducer(),
  });
}

/**
 * Writes the properties into a document.
 *
 * A property without a value is removed, so the file does not carry an empty
 * entry where a reader would expect a title.
 */
export function writeMetadata(document: PDFDocument, metadata: PdfMetadata): void {
  const clean = normalizeMetadata(metadata);
  const info = infoDict(document);

  for (const { key, field } of INFO_KEYS) {
    const value = clean[field];
    if (value.length > 0) {
      info.set(PDFName.of(key), PDFString.of(value));
    } else {
      info.delete(PDFName.of(key));
    }
  }
}

/**
 * The info dictionary of a document, created when the file has none.
 */
function infoDict(document: PDFDocument): PDFDict {
  const existing = document.context.trailerInfo.Info;
  if (existing) {
    const found = document.context.lookupMaybe(existing, PDFDict);
    if (found) return found;
  }
  const info = document.context.obj({});
  document.context.trailerInfo.Info = document.context.register(info);
  return info;
}

/**
 * Removes every property from a document.
 *
 * The info dictionary is emptied and the XMP stream of the catalog is dropped:
 * the same properties are written in both places, and one of them left behind
 * would still name the author of the file.
 */
export function clearMetadata(document: PDFDocument): void {
  const infoRef = document.context.trailerInfo.Info;
  const info = infoRef ? document.context.lookupMaybe(infoRef, PDFDict) : undefined;
  if (info) {
    for (const { key } of INFO_KEYS) info.delete(PDFName.of(key));
  }
  document.catalog.delete(PDFName.of('Metadata'));
}
