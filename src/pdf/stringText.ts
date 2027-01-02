/**
 * The text of a string of a PDF, read in pieces and read once.
 *
 * pdf-lib decodes a string by handing its bytes to `fromCodePoint` as
 * arguments, one per sign. A hundred and twenty-five thousand signs end that
 * call - and with it the read of the form - in a stack overflow. The bytes
 * are decoded here in pieces through the decoder of pdf-lib, and the text is
 * remembered per object: a script that two hundred fields share is decoded
 * once, not two hundred times.
 */
import { PDFHexString, PDFString } from '@cantoo/pdf-lib';

/** How many bytes one piece holds: far under the arguments one call takes. */
const PIECE = 8192;

interface Read {
  readonly bytes: Uint8Array;
  /** The text, once it was asked for within its bound. */
  text?: string;
}

const reads = new WeakMap<PDFString | PDFHexString, Read>();

function readOf(value: PDFString | PDFHexString): Read {
  let read = reads.get(value);
  if (!read) {
    read = { bytes: value.asBytes() };
    reads.set(value, read);
  }
  return read;
}

const hexOf = (bytes: Uint8Array): string => {
  let hex = '';
  for (const byte of bytes) hex += byte.toString(16).padStart(2, '0');
  return hex;
};

function decode(bytes: Uint8Array): string {
  // The mark at the start names UTF-16 and says which end the signs start at.
  if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
    return new TextDecoder('utf-16be').decode(bytes.subarray(2));
  }
  if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) {
    return new TextDecoder('utf-16le').decode(bytes.subarray(2));
  }
  // Every other string speaks PDFDocEncoding, a sign per byte: a piece ends where it may.
  let text = '';
  for (let at = 0; at < bytes.length; at += PIECE) {
    text += PDFHexString.of(hexOf(bytes.subarray(at, Math.min(at + PIECE, bytes.length)))).decodeText();
  }
  return text;
}

/**
 * The text of a string of at most `maxBytes`; null where it is longer, so
 * that it is not read at all.
 */
export function textWithin(value: PDFString | PDFHexString, maxBytes: number): string | null {
  const read = readOf(value);
  if (read.bytes.length > maxBytes) return null;
  if (read.text === undefined) read.text = decode(read.bytes);
  return read.text;
}
