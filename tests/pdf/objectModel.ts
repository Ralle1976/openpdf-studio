/**
 * Looking into an exported PDF through the object model.
 *
 * A saved pdf-lib file keeps its objects in compressed streams, so a token
 * searched in the raw bytes proves nothing - not even that it is gone. These
 * helpers read the objects of a document instead.
 */
import { PDFArray, PDFDict, PDFName, PDFStream } from '@cantoo/pdf-lib';
import type { PDFDocument, PDFObject } from '@cantoo/pdf-lib';
import { inflateSync } from 'node:zlib';

/** Every dictionary of a document, the ones nested inside another included. */
export function dictionaries(doc: PDFDocument): PDFDict[] {
  const found: PDFDict[] = [];
  const seen = new Set<PDFObject>();
  for (const [, object] of doc.context.enumerateIndirectObjects()) {
    collect(object, seen, found);
  }
  return found;
}

function collect(object: PDFObject | undefined, seen: Set<PDFObject>, found: PDFDict[]): void {
  if (!object || seen.has(object)) return;
  seen.add(object);
  if (object instanceof PDFDict) {
    found.push(object);
    object.values().forEach((value) => collect(value, seen, found));
  } else if (object instanceof PDFArray) {
    for (let index = 0; index < object.size(); index += 1) collect(object.get(index), seen, found);
  } else if (object instanceof PDFStream) {
    collect(object.dict, seen, found);
  }
}

/**
 * The actions of a document that run a script or start a program, as text.
 * Empty once the last one is gone.
 */
export function scriptActions(doc: PDFDocument): string[] {
  return dictionaries(doc)
    .filter((dict) => dict.has(PDFName.of('JS')) || ['/JavaScript', '/Launch'].includes(nameOf(dict)))
    .map((dict) => String(dict));
}

function nameOf(dict: PDFDict): string {
  const value = dict.get(PDFName.of('S'));
  return value instanceof PDFName ? value.asString() : '';
}

/**
 * The whole content of a document on one string: every object with its
 * number. Two snapshots of one document are equal as long as nothing in it
 * was written.
 */
export function snapshot(doc: PDFDocument): string {
  return Array.from(doc.context.enumerateIndirectObjects())
    .map(([ref, object]) => `${String(ref)} ${String(object)}`)
    .join('\n');
}

/**
 * The bytes of a PDF with every stream inflated, as text.
 *
 * Stream data that is not deflated - an image, a font - is taken as it is.
 */
export function decodedFile(bytes: Uint8Array): string {
  const file = Buffer.from(bytes).toString('latin1');
  const parts: string[] = [];
  const begin = /stream\r?\n/g;
  let read = 0;
  for (let match = begin.exec(file); match !== null; match = begin.exec(file)) {
    const end = file.indexOf('endstream', begin.lastIndex);
    if (end < 0) break;
    parts.push(file.slice(read, match.index), inflated(file.slice(begin.lastIndex, end)));
    read = end + 'endstream'.length;
    begin.lastIndex = read;
  }
  parts.push(file.slice(read));
  return parts.join('');
}

function inflated(stream: string): string {
  // The line end in front of `endstream` belongs to the file, not to the data.
  const data = Buffer.from(stream.replace(/\r?\n$/, ''), 'latin1');
  try {
    return inflateSync(data).toString('latin1');
  } catch {
    return stream;
  }
}
