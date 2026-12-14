/**
 * The pdf.js engine in a test.
 *
 * pdf.js reads the metrics of the 14 standard fonts from a directory: in the
 * browser from the one next to the application, in Node from the file system.
 */
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import type { PDFDocumentProxy } from 'pdfjs-dist';

const ROOT = fileURLToPath(new URL('../', import.meta.url));

const STANDARD_FONT_DATA_URL = `${join(ROOT, 'node_modules', 'pdfjs-dist', 'standard_fonts')}/`;

/** Opens a document with the engine of pdf.js. */
export async function openDocument(bytes: Uint8Array, password?: string): Promise<PDFDocumentProxy> {
  const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs');
  return getDocument({
    data: bytes.slice(),
    password,
    standardFontDataUrl: STANDARD_FONT_DATA_URL,
  }).promise;
}
