/**
 * The words of a text string of a PDF.
 *
 * A text string is read in PDFDocEncoding, or in UTF-16BE where it says so
 * with a byte order mark. A name is a sequence of bytes and reads as Latin-1;
 * the two are told apart by the kind of the value, never by the bytes alone.
 */
import { pdfDocEncodingDecode } from '@cantoo/pdf-lib';

export function pdfTextOf(bytes: Uint8Array): string {
  if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
    let out = '';
    for (let at = 2; at + 1 < bytes.length; at += 2) {
      out += String.fromCharCode((bytes[at]! << 8) | bytes[at + 1]!);
    }
    return out;
  }
  return pdfDocEncodingDecode(bytes);
}
