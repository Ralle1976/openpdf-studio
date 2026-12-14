/**
 * Shared helpers for the PDF tests.
 *
 * Reading a page's text back means decoding the content stream by hand —
 * pdf-lib has no text extraction, so the test reads what the export wrote.
 */
import {
  PDFArray,
  PDFDict,
  PDFDocument,
  PDFHexString,
  PDFName,
  PDFNumber,
  PDFRawStream,
  PDFStream,
  PDFString,
  decodePDFRawStream,
} from '@cantoo/pdf-lib';
import { deflateSync } from 'node:zlib';

import type { BurnLayer, ExportPage, Markup } from '../../src/core/types';
import type { PictureRequest } from '../../src/pdf/export';
import { decodedFile } from './objectModel';

export function exportPage(
  sourceDocId: string,
  sourceIndex: number,
  rotation = 0,
  markups: Markup[] = [],
  burns: BurnLayer[] = [],
): ExportPage {
  return { sourceDocId, sourceIndex, rotation, markups, burns };
}

export function makeMarkup(overrides: Partial<Markup> = {}): Markup {
  return {
    id: 'markup-1',
    kind: 'highlight',
    rect: { x: 72, y: 700, width: 200, height: 20 },
    color: '#f2c14e',
    opacity: 1,
    text: '',
    author: 'Bench',
    quads: [],
    ...overrides,
  };
}

export function makeBurn(overrides: Partial<BurnLayer> = {}): BurnLayer {
  return {
    id: 'burn-1',
    kind: 'text',
    pageId: 'page-0',
    rect: { x: 72, y: 700, width: 200, height: 40 },
    text: 'Approved',
    color: '#1b1f27',
    fontSize: 12,
    opacity: 1,
    angle: 0,
    strokes: [],
    author: 'Bench',
    ...overrides,
  };
}

export async function loadDocument(bytes: Uint8Array): Promise<PDFDocument> {
  return PDFDocument.load(bytes);
}

/** Decoded content stream of a page, used to read the page text back. */
export function pageText(doc: PDFDocument, pageIndex: number): string {
  return extractText(pageContent(doc, pageIndex));
}

/** The raw content stream of a page. */
export function pageContent(doc: PDFDocument, pageIndex: number): string {
  const page = doc.getPages()[pageIndex];
  if (!page) {
    return '';
  }
  // pdf-lib's typings only allow one expected type per lookup, while the
  // format allows an array of streams as well as a single stream.
  const contents = page.node.lookupMaybe(
    PDFName.of('Contents'),
    PDFArray as unknown as typeof PDFDict,
  ) as PDFArray | PDFStream | undefined;
  if (!contents) {
    return '';
  }
  if (contents instanceof PDFArray) {
    let content = '';
    for (let index = 0; index < contents.size(); index += 1) {
      const stream = contents.lookupMaybe(index, PDFStream);
      if (stream) {
        content += streamContent(stream);
      }
    }
    return content;
  }
  return streamContent(contents);
}

/**
 * A small PNG, built in code.
 *
 * The repository carries no binary fixture, so the image a redaction needs is
 * written here instead.
 */
export function makePng(width: number, height: number): Uint8Array {
  const rows: number[] = [];
  for (let y = 0; y < height; y += 1) {
    rows.push(0);
    for (let x = 0; x < width; x += 1) {
      rows.push(255, 255, 255);
    }
  }

  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8; // bit depth
  header[9] = 2; // colour type: truecolour

  const chunks = [
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(Buffer.from(rows))),
    chunk('IEND', Buffer.alloc(0)),
  ];

  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), ...chunks]);
}

/**
 * A PNG of the pixels a canvas holds.
 *
 * The canvas of the tests is a double with a buffer of its own, and the
 * export reads the picture of a page out of that canvas through a PNG — so
 * the double writes the real format: three colours per pixel, no filter on a
 * row, the same shape `makePng` writes.
 */
export function pngFromPixels(width: number, height: number, rgb: Uint8Array): Uint8Array {
  const rows = Buffer.alloc(height * (1 + width * 3));
  let write = 0;
  for (let y = 0; y < height; y += 1) {
    rows[write] = 0; // no filter on the row
    write += 1;
    const row = rgb.subarray(y * width * 3, (y + 1) * width * 3);
    rows.set(row, write);
    write += row.length;
  }

  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8; // bit depth
  header[9] = 2; // colour type: truecolour

  const chunks = [
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(rows)),
    chunk('IEND', Buffer.alloc(0)),
  ];

  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), ...chunks]);
}

function chunk(type: string, data: Buffer): Buffer {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body), 0);
  return Buffer.concat([length, body, crc]);
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let index = 0; index < 256; index += 1) {
    let value = index;
    for (let bit = 0; bit < 8; bit += 1) {
      value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
    }
    table[index] = value >>> 0;
  }
  return table;
})();

function crc32(data: Buffer): number {
  let crc = 0xffffffff;
  for (const byte of data) {
    crc = CRC_TABLE[(crc ^ byte) & 0xff]! ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

export function streamContent(stream: PDFStream): string {
  if (stream instanceof PDFRawStream) {
    return new TextDecoder('latin1').decode(decodePDFRawStream(stream).decode());
  }
  return stream.getContentsString();
}

/**
 * Every text the file draws, on a page of the page tree or anywhere else.
 *
 * A saved file keeps its objects in deflated streams and its text as hex
 * strings, so the raw bytes prove nothing - not even that a text is gone.
 */
export function fileText(bytes: Uint8Array): string {
  return extractText(decodedFile(bytes));
}

/**
 * Collects the text of a content stream. pdf-lib writes the glyphs either as
 * literal or as hex string, depending on the embedded font.
 */
export function extractText(content: string): string {
  let text = '';
  const pattern = /\((?:\\.|[^\\()])*\)|<[0-9A-Fa-f\s]+>/g;
  let match = pattern.exec(content);
  while (match !== null) {
    const token = match[0];
    text += token.startsWith('(') ? decodeLiteralString(token) : decodeHexString(token);
    match = pattern.exec(content);
  }
  return text;
}

function decodeLiteralString(token: string): string {
  const inner = token.slice(1, -1);
  const escapes: Record<string, string> = {
    n: '\n',
    r: '\r',
    t: '\t',
    b: '\b',
    f: '\f',
    '(': '(',
    ')': ')',
    '\\': '\\',
  };
  let text = '';
  for (let index = 0; index < inner.length; index += 1) {
    const char = inner[index]!;
    if (char !== '\\') {
      text += char;
      continue;
    }
    index += 1;
    const escaped = inner[index] ?? '';
    text += escapes[escaped] ?? escaped;
  }
  return text;
}

function decodeHexString(token: string): string {
  const clean = token.slice(1, -1).replace(/\s+/g, '');
  const bytes = new Uint8Array(Math.floor(clean.length / 2));
  for (let index = 0; index < bytes.length; index += 1) {
    bytes[index] = Number.parseInt(clean.slice(index * 2, index * 2 + 2), 16);
  }
  return new TextDecoder('latin1').decode(bytes);
}

export function annotations(doc: PDFDocument, pageIndex: number): PDFDict[] {
  const page = doc.getPages()[pageIndex];
  if (!page) {
    return [];
  }
  const array = page.node.lookupMaybe(PDFName.of('Annots'), PDFArray);
  if (!array) {
    return [];
  }
  const found: PDFDict[] = [];
  for (let index = 0; index < array.size(); index += 1) {
    const dict = array.lookupMaybe(index, PDFDict);
    if (dict) {
      found.push(dict);
    }
  }
  return found;
}

export function annotationSubtype(annotation: PDFDict): string {
  return annotation.lookup(PDFName.of('Subtype'), PDFName).asString().replace(/^\//, '');
}

export function annotationNumbers(annotation: PDFDict, key: string): number[] {
  const array = annotation.lookup(PDFName.of(key), PDFArray);
  const values: number[] = [];
  for (let index = 0; index < array.size(); index += 1) {
    values.push(array.lookup(index, PDFNumber).asNumber());
  }
  return values;
}

export function annotationNumber(annotation: PDFDict, key: string): number {
  return annotation.lookup(PDFName.of(key), PDFNumber).asNumber();
}

export function annotationText(annotation: PDFDict, key: string): string {
  const value = annotation.lookupMaybe(PDFName.of(key), PDFString, PDFHexString);
  return value ? value.decodeText() : '';
}

/**
 * The number of annotations of a page.
 */
export function annotationCount(doc: PDFDocument, pageIndex: number): number {
  const page = doc.getPages()[pageIndex];
  if (!page) return 0;
  const annots = page.node.lookupMaybe(PDFName.of('Annots'), PDFArray);
  return annots ? annots.size() : 0;
}

/**
 * The names of the XObjects of a page.
 *
 * A flattened form field shows up as an XObject the export drew onto the page.
 */
export function pageXObjects(doc: PDFDocument, pageIndex: number): string[] {
  const page = doc.getPages()[pageIndex];
  if (!page) return [];
  const resources = page.node.Resources();
  const xobjects = resources?.lookup(PDFName.of('XObject'), PDFDict);
  if (!xobjects) return [];
  return xobjects.keys().map((key) => key.asString().replace(/^\//, ''));
}

/**
 * The content of an XObject of a page.
 */
export function xObjectContent(doc: PDFDocument, pageIndex: number, name: string): string {
  const page = doc.getPages()[pageIndex];
  if (!page) return '';
  const resources = page.node.Resources();
  const xobjects = resources?.lookup(PDFName.of('XObject'), PDFDict);
  const stream = xobjects?.lookup(PDFName.of(name), PDFStream);
  return stream ? streamContent(stream) : '';
}

/**
 * The fill opacities of the graphics states of a page.
 *
 * A text that is drawn with an opacity carries it in an extended graphics
 * state, which is the only place a PDF keeps the alpha of a fill.
 */
export function pageOpacities(doc: PDFDocument, pageIndex: number): number[] {
  const page = doc.getPages()[pageIndex];
  if (!page) return [];
  const resources = page.node.Resources();
  const states = resources?.lookupMaybe(PDFName.of('ExtGState'), PDFDict);
  if (!states) return [];

  const opacities: number[] = [];
  for (const key of states.keys()) {
    const state = states.lookupMaybe(key, PDFDict);
    const alpha = state?.lookupMaybe(PDFName.of('ca'), PDFNumber);
    if (alpha) opacities.push(alpha.asNumber());
  }
  return opacities;
}

/**
 * The picture the export asks for when it cannot cut a page.
 *
 * A sheet of A4, with the boxes the cut refused painted into it — the same
 * boxes the request names, so the proof reads the boxes the page carries.
 */
export async function pictureOfPage(request: PictureRequest) {
  return {
    bytes: makePng(8, 8),
    format: 'png' as const,
    width: 595,
    height: 842,
    pixelWidth: 595,
    pixelHeight: 842,
    scale: 1,
    painted: [...request.redactions],
  };
}

