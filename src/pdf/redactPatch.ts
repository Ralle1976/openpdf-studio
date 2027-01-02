/**
 * The stream a cut rewrote, put back where the old one stood.
 *
 * The cut reads a page's content stream, marks the strings under the boxes,
 * and writes the stream back with those strings blanked. This module carries
 * the mechanical part: the new bytes, the new dict of the stream - minus the
 * entries that only a filtered stream can carry - and the stream back into
 * the file, under the reference it stood at.
 */
import {
  PDFArray,
  PDFContentStream,
  PDFDict,
  PDFName,
  PDFNumber,
  PDFRawStream,
  PDFStream,
  decodePDFRawStream,
} from '@cantoo/pdf-lib';
import type { PDFContext } from '@cantoo/pdf-lib';

/** A span of the stream to replace: one string under a box, and what takes its place. */
export interface BlankSpan {
  start: number;
  end: number;
  /** The text the span is replaced by; an empty string when nothing is given. */
  put?: string;
}

/**
 * The bytes of a stream of the page, decoded - or null when the cut cannot
 * read them: a stream that lives in a file of its own is not in the page,
 * and a stream that does not decode is one the cut cannot follow.
 *
 * A stream the workbench drew itself holds operators, not bytes: what it
 * hands out as its contents is the encoded form, so its operators are read.
 */
export function streamBytes(stream: PDFStream): Uint8Array | null {
  if (stream.dict.has(PDFName.of('F'))) return null;
  if (stream instanceof PDFRawStream) {
    try {
      return decodePDFRawStream(stream).decode();
    } catch {
      return null;
    }
  }
  if (stream instanceof PDFContentStream) return stream.getUnencodedContents();
  return stream.getContents();
}

/**
 * The stream of a page or a form, put back where it stood.
 *
 * A stream that is its own object in the file is replaced under the same
 * reference. One that stands in an array or a dict directly - a file that
 * keeps to the format has none, but a reader may meet one - is replaced by a
 * stream that is registered first: a stream is an indirect object, and one
 * written into the page itself is read by pdf.js once and never again. The
 * old stream loses its reader either way.
 */
export function installStream(
  context: PDFContext,
  holder: PDFDict,
  key: PDFName,
  old: PDFStream,
  fresh: PDFStream,
  index = -1,
): void {
  const ref = context.getObjectRef(old);
  if (ref) {
    context.assign(ref, fresh);
    return;
  }
  const freshRef = context.register(fresh);
  if (index >= 0) {
    const array = holder.lookupMaybe(key, PDFArray);
    if (array) {
      array.set(index, freshRef);
      return;
    }
  }
  holder.set(key, freshRef);
}

/**
 * The dict of the rewritten stream: the entries the old dict carried, minus
 * the ones that only a filtered stream can carry.
 *
 * The bytes of the new stream are the decoded text of the page, so they are
 * written without a filter, and the length is the length of the new bytes.
 */
export function rebuiltDict(old: PDFStream, context: PDFContext, length: number): PDFDict {
  const dropped = new Set(['Filter', 'DecodeParms', 'DL', 'F', 'FF']);
  const dict = context.obj({});
  for (const key of old.dict.keys()) {
    const name = key.asString().replace(/^\//, '');
    if (!dropped.has(name)) dict.set(key, old.dict.get(key)!);
  }
  dict.set(PDFName.of('Length'), PDFNumber.of(length));
  return dict;
}

/**
 * The bytes of a stream with its spans replaced: everything between the spans
 * is kept as it was, and every span is replaced by the text it names - an
 * empty literal string when it names none, which draws nothing in any reader.
 */
export function rebuilt(old: Uint8Array, spans: readonly BlankSpan[]): Uint8Array {
  const encoder = new TextEncoder();
  const sorted = [...spans]
    .sort((a, b) => a.start - b.start)
    .map((span) => ({ ...span, put: encoder.encode(span.put ?? '()') }));
  let length = old.length;
  for (const span of sorted) length += span.put.length - (span.end - span.start);
  const out = new Uint8Array(length);
  let read = 0;
  let write = 0;
  for (const span of sorted) {
    out.set(old.subarray(read, span.start), write);
    write += span.start - read;
    out.set(span.put, write);
    write += span.put.length;
    read = span.end;
  }
  out.set(old.subarray(read), write);
  return out;
}
