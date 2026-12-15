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
      name: field.getName(),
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
