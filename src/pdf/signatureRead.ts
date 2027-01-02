/**
 * The signatures a PDF carries, as they stand in the file.
 *
 * A signature is a signature field whose value dictionary names a byte range
 * and carries the signature itself in `/Contents` (§12.8 of PDF 32000-1).
 * This reader only reads: it names the place of every signature and leaves
 * every check to the inspection.
 */
import {
  PDFArray,
  PDFDict,
  PDFHexString,
  PDFName,
  PDFNumber,
  PDFRawStream,
  PDFRef,
  PDFSignature,
  PDFString,
} from '@cantoo/pdf-lib';
import type { PDFDocument, PDFObject } from '@cantoo/pdf-lib';
import type { PDFWidgetAnnotation } from '@cantoo/pdf-lib';

import type { Span } from '../core/signature';
import { ContentStreamError, isWhitespace, readHexString, readLiteralString } from './contentSyntax';
import type { Token } from './contentSyntax';
import { fieldNameOf } from './formNames';

/** A signature as it stands in the file, before anything is checked. */
export interface SignatureSlot {
  readonly name: string;
  readonly subFilter: string | null;
  /** A document time stamp (PAdES), not a signature of a signer. */
  readonly timeStamp: boolean;
  /** The byte range as the file names it; a number that does not read stands as NaN. */
  readonly byteRange: number[];
  /** The signature itself. */
  readonly contents: Uint8Array | null;
  readonly signer: string | null;
  readonly reason: string | null;
  readonly location: string | null;
  /** The time the signer wrote into the signature. */
  readonly claimedTime: string | null;
  /** The signature names reference digests. */
  readonly references: boolean;
  readonly page: number | null;
}

function textOf(value: PDFObject | undefined): string | null {
  if (value instanceof PDFString) return value.asString();
  // A hex string names its bytes; the text of a signature is UTF-8.
  return value instanceof PDFHexString ? new TextDecoder().decode(value.asBytes()) : null;
}

function bytesOf(value: PDFObject | undefined): Uint8Array | null {
  if (value instanceof PDFHexString || value instanceof PDFString) return value.asBytes();
  return value instanceof PDFRawStream ? value.getContents() : null;
}

function byteRangeOf(value: PDFObject | undefined): number[] {
  if (!(value instanceof PDFArray)) return [];
  return value.asArray().map((part) => (part instanceof PDFNumber ? part.asNumber() : NaN));
}

/** The text of a name, without the slash it is written with. */
function nameOf(value: PDFObject | undefined): string | null {
  return value instanceof PDFName ? value.decodeText() : null;
}

const sameRef = (left: PDFRef | undefined, right: PDFRef | undefined): boolean =>
  left !== undefined && right !== undefined && left.tag === right.tag;

/** The place of the page a widget stands on, counted from zero. */
function pageOf(doc: PDFDocument, widgets: readonly PDFWidgetAnnotation[]): number | null {
  const pages = doc.getPages();
  for (const widget of widgets) {
    // A widget names its page in `/P`; where it does not, the page names the widget.
    const parent = pages.findIndex((page) => sameRef(page.ref, widget.P()));
    if (parent >= 0) return parent;
    const ref = doc.context.getObjectRef(widget.dict);
    const found = pages.findIndex((page) =>
      (page.node.Annots()?.asArray() ?? []).some((annot) => annot instanceof PDFRef && sameRef(annot, ref)),
    );
    if (found >= 0) return found;
  }
  return null;
}

/**
 * The signatures of a document, in the order of its form. Null where the form
 * of the document cannot be walked; an empty list where it carries none.
 */
export function signatureSlots(doc: PDFDocument): SignatureSlot[] | null {
  let fields;
  try {
    if (!doc.catalog.getAcroForm()) return [];
    fields = doc.getForm().getFields();
  } catch {
    return null;
  }
  const slots: SignatureSlot[] = [];
  for (const field of fields) {
    if (!(field instanceof PDFSignature)) continue;
    // An empty signature field carries no value: nothing was signed into it.
    const value = field.acroField.dict.get(PDFName.of('V'));
    if (!(value instanceof PDFDict)) continue;
    const subFilter = nameOf(value.get(PDFName.of('SubFilter')));
    slots.push({
      // A signature field under a name too long to read is still inspected; its name says nothing then.
      name: fieldNameOf(field.acroField) ?? '',
      subFilter,
      timeStamp: nameOf(value.get(PDFName.of('Type'))) === 'DocTimeStamp',
      byteRange: byteRangeOf(value.get(PDFName.of('ByteRange'))),
      contents: bytesOf(value.get(PDFName.of('Contents'))),
      signer: textOf(value.get(PDFName.of('Name'))),
      reason: textOf(value.get(PDFName.of('Reason'))),
      location: textOf(value.get(PDFName.of('Location'))),
      claimedTime: textOf(value.get(PDFName.of('M'))),
      references: value.has(PDFName.of('Reference')),
      page: pageOf(doc, field.acroField.getWidgets()),
    });
  }
  return slots;
}

const CONTENTS = new TextEncoder().encode('/Contents');
/** How far before the hole of a byte range the name of the entry may stand. */
const NAME_LOOKBACK = 64;

const sameBytes = (left: Uint8Array, right: Uint8Array): boolean =>
  left.length === right.length && left.every((byte, index) => byte === right[index]);

/** The string that stands at a bracket of the file, hex or literal; null where the bracket opens no string. */
function stringAt(bytes: Uint8Array, at: number): Token | null {
  try {
    const token = bytes[at] === 60 ? readHexString(bytes, at) : readLiteralString(bytes, at);
    return token;
  } catch (error) {
    if (error instanceof ContentStreamError) return null;
    throw error;
  }
}

/** Where the entry of the string begins: at its name where the name stands right before it. */
function entryStart(bytes: Uint8Array, at: number): number {
  let before = at;
  while (before > 0 && isWhitespace(bytes[before - 1]!)) before -= 1;
  const name = before - CONTENTS.length;
  return name >= 0 && CONTENTS.every((byte, index) => bytes[name + index] === byte) ? name : at;
}

/**
 * The place of the `/Contents` entry of a signature in the bytes of the file;
 * null where the hole of its byte range holds no string that decodes to the
 * signature.
 *
 * The slot is read from the objects of the document, and they carry no byte
 * offset. The file is searched where the entry can stand: in the hole the
 * byte range leaves, and a little before it, where a signer signed the name
 * of the entry and left out its string only. Only this place is the
 * signature's own; a hole wider than it leaves bytes outside.
 */
export function contentsPlace(bytes: Uint8Array, hole: Span, contents: Uint8Array): Span | null {
  const end = hole.start + hole.length;
  let at = Math.max(0, hole.start - NAME_LOOKBACK);
  while (at < end) {
    const byte = bytes[at]!;
    if (byte !== 60 && byte !== 40) {
      at += 1;
      continue;
    }
    const string = stringAt(bytes, at);
    if (string?.bytes && sameBytes(string.bytes, contents)) {
      return { start: entryStart(bytes, at), length: string.end - entryStart(bytes, at) };
    }
    at += 1;
  }
  return null;
}
