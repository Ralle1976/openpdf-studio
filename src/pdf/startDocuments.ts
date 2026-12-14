/**
 * The documents the studio builds for itself.
 *
 * A user who opens the workbench holds no file yet, so the studio offers to
 * make one: a sample with real text, a blank sheet and a PDF of the images.
 */
import { PDFDocument, StandardFonts, rgb } from '@cantoo/pdf-lib';
import type { PDFImage, PDFPage, PDFFont } from '@cantoo/pdf-lib';

/** An image the user picked, read into memory. */
export interface ImageFile {
  /** The name of the file the image came from. */
  name: string;
  /** The bytes of the image. */
  bytes: Uint8Array;
  /** How the image is encoded. */
  kind: 'png' | 'jpeg';
}

/** The size of an A4 sheet in points. */
const A4 = { width: 595.28, height: 841.89 };

/** The margin around the text of the sample and around an image on its sheet. */
const MARGIN = 24;

/** The margin the text of the sample keeps on the left and on the right. */
const TEXT_MARGIN = 56;

/** The width the text of the sample may take. */
const TEXT_WIDTH = A4.width - 2 * TEXT_MARGIN;

/** The ink of the sample. */
const INK = rgb(0.12, 0.13, 0.16);

/** The size of a picture in pixels. */
type Size = { width: number; height: number };

/** A rectangle on a page, in points. */
type Box = { x: number; y: number; width: number; height: number };

/**
 * The words of the sample, page by page.
 *
 * A hash at the beginning of a line makes a heading, a dash makes a line of a
 * list, and every other line is a paragraph. The words are real words: lorem
 * ipsum would leave the tools of the workbench nothing to find and to copy.
 */
const SAMPLE_PAGES: readonly (readonly string[])[] = [
  [
    '# OpenPDF Studio Sample Document',
    'Every word on this page can be selected, searched and copied.',
    'OpenPDF Studio is a local-first workbench for PDF files. Every page is read, edited and written inside the browser, so a document never leaves the machine it was opened on. Nothing is uploaded, and no account is needed to work with a file.',
    '## What this document is for',
    '- Select a sentence on the page and copy it into another program.',
    '- Search for a word and step through every hit the document holds.',
    '- Mark a page up with a note, a shape or a signature.',
    '- Export the pages of the page list as a new PDF file.',
  ],
  [
    '# Working with the pages',
    'The pages of a document keep the order they were opened in. A page can be turned onto its side, duplicated, marked up, flattened or taken away, and the export writes exactly what the page list shows at that moment.',
    '- Fill the fields of a form and flatten them into the page on export.',
    '- Stamp every page with a number that never collides with another.',
    '- Keep unsaved work in this browser until the document is exported.',
  ],
];

/**
 * Reads a picked file into the bytes and the kind of an image. Throws when
 * the file is not a PNG or a JPEG: no other picture fits a page.
 */
export async function readImageFile(file: File): Promise<ImageFile> {
  const kind = imageKind(file);
  if (!kind) {
    throw new Error(`"${file.name}" is not a PNG or a JPEG image.`);
  }
  return { name: file.name, bytes: new Uint8Array(await file.arrayBuffer()), kind };
}

/** A small document with real, selectable text — the studio's own sample. */
export async function samplePdf(): Promise<Uint8Array> {
  const document = await PDFDocument.create();
  const regular = await document.embedFont(StandardFonts.Helvetica);
  const bold = await document.embedFont(StandardFonts.HelveticaBold);

  document.setTitle('OpenPDF Studio Sample Document');
  document.setAuthor('OpenPDF Studio');
  document.setCreator('OpenPDF Studio');

  for (const lines of SAMPLE_PAGES) {
    const page = document.addPage([A4.width, A4.height]);
    let y = A4.height - 72;
    for (const line of lines) {
      y = drawLine(page, line, regular, bold, y);
    }
  }
  return document.save();
}

/** One empty A4 sheet. */
export async function blankPdf(): Promise<Uint8Array> {
  const document = await PDFDocument.create();
  document.addPage([A4.width, A4.height]);
  return document.save();
}

/**
 * One A4 page per image, the image fitted onto the sheet, in the order given.
 *
 * The image keeps its proportions: a squeezed picture lies about what it shows.
 * An image of unknown size is laid over the whole sheet instead of failing.
 */
export async function imagesToPdf(images: readonly ImageFile[]): Promise<Uint8Array> {
  const document = await PDFDocument.create();
  for (const image of images) {
    const page = document.addPage([A4.width, A4.height]);
    const embedded = await embedImage(document, image);
    const size = image.kind === 'png' ? pngSize(image.bytes) : jpegSize(image.bytes);
    page.drawImage(embedded, placeOf(size));
  }
  return document.save();
}

/**
 * Puts an image into the document.
 *
 * A file that calls itself an image but cannot be read is reported in the words
 * of the workbench: the engine names its own library.
 */
async function embedImage(document: PDFDocument, image: ImageFile): Promise<PDFImage> {
  try {
    return image.kind === 'png'
      ? await document.embedPng(image.bytes)
      : await document.embedJpg(image.bytes);
  } catch {
    throw new Error(`"${image.name}" could not be read as an image.`);
  }
}

/**
 * How an image lies on its sheet: fitted into the margins, centred. An image
 * of unknown size is stretched over the sheet: a wrong size beats no page.
 */
function placeOf(size: Size | null): Box {
  if (!size || size.width <= 0 || size.height <= 0) {
    return { x: 0, y: 0, width: A4.width, height: A4.height };
  }
  const room = { width: A4.width - 2 * MARGIN, height: A4.height - 2 * MARGIN };
  const scale = Math.min(room.width / size.width, room.height / size.height);
  const width = size.width * scale;
  const height = size.height * scale;
  return { x: (A4.width - width) / 2, y: (A4.height - height) / 2, width, height };
}

/**
 * Draws one line of the sample and hands back the baseline the next starts at.
 */
function drawLine(page: PDFPage, line: string, regular: PDFFont, bold: PDFFont, y: number): number {
  const size = 11;
  const lineHeight = 15;

  if (line.startsWith('#')) {
    const levels = line.match(/^#+/)?.[0].length ?? 1;
    const headingSize = levels === 1 ? 18 : 13;
    const heading = line.slice(levels).trim();
    page.drawText(heading, { x: TEXT_MARGIN, y, size: headingSize, font: bold, color: INK });
    return y - headingSize - 14;
  }

  if (line.startsWith('-')) {
    const lines = wrap(line.slice(1).trim(), regular, size, TEXT_WIDTH - 14);
    lines.forEach((text, index) => {
      const baseline = y - index * lineHeight;
      if (index === 0) page.drawText('-', { x: TEXT_MARGIN, y: baseline, size, font: regular, color: INK });
      page.drawText(text, { x: TEXT_MARGIN + 14, y: baseline, size, font: regular, color: INK });
    });
    return y - lines.length * lineHeight - 6;
  }

  const lines = wrap(line, regular, size, TEXT_WIDTH);
  lines.forEach((text, index) => {
    page.drawText(text, { x: TEXT_MARGIN, y: y - index * lineHeight, size, font: regular, color: INK });
  });
  return y - lines.length * lineHeight - 12;
}

/**
 * Breaks a text into lines that fit the width.
 *
 * A line is broken between two words: a word cut in half would look like a
 * mistake to everyone who selects the text of the sample.
 */
function wrap(text: string, font: PDFFont, size: number, width: number): string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(' ')) {
    const candidate = line.length === 0 ? word : `${line} ${word}`;
    if (font.widthOfTextAtSize(candidate, size) <= width) {
      line = candidate;
      continue;
    }
    if (line.length > 0) lines.push(line);
    line = word;
  }
  if (line.length > 0) lines.push(line);
  return lines;
}

/**
 * The kind of an image, by the type the browser reports or by the name of the
 * file: a browser that reports no type leaves only the name to go by.
 */
function imageKind(file: File): ImageFile['kind'] | null {
  const type = file.type.trim().toLowerCase();
  if (type === 'image/png') return 'png';
  if (type === 'image/jpeg' || type === 'image/jpg') return 'jpeg';
  if (type !== '' && type !== 'application/octet-stream') return null;

  const name = file.name.toLowerCase();
  if (name.endsWith('.png')) return 'png';
  if (name.endsWith('.jpg') || name.endsWith('.jpeg')) return 'jpeg';
  return null;
}

/** The eight bytes every PNG begins with. */
const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

/**
 * The pixel size of a PNG, read from its header: the width in the bytes 16 to
 * 19, the height in the bytes 20 to 23, both big-endian.
 */
function pngSize(bytes: Uint8Array): Size | null {
  if (!PNG_SIGNATURE.every((byte, index) => bytes[index] === byte)) return null;
  const width = bigEndian(bytes, 16, 4);
  const height = bigEndian(bytes, 20, 4);
  if (!width || !height) return null;
  return { width, height };
}

/**
 * The pixel size of a JPEG, read from the frame that holds it. A JPEG is a
 * chain of segments, each introduced by a marker; the frame (SOF) carries the
 * height in the bytes 5 and 6, the width in the bytes 7 and 8.
 */
function jpegSize(bytes: Uint8Array): Size | null {
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;

  let offset = 2;
  while (offset + 1 < bytes.length) {
    if (bytes[offset] !== 0xff) {
      offset += 1;
      continue;
    }
    const marker = bytes[offset + 1] ?? 0;
    // A marker may be padded with 0xFF bytes before it.
    if (marker === 0xff) {
      offset += 1;
      continue;
    }
    // The markers that stand alone carry no length and nothing to skip.
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd9)) {
      offset += 2;
      continue;
    }
    const length = bigEndian(bytes, offset + 2, 2);
    if (length === null) return null;
    if (isFrame(marker)) {
      const height = bigEndian(bytes, offset + 5, 2);
      const width = bigEndian(bytes, offset + 7, 2);
      if (!height || !width) return null;
      return { width, height };
    }
    // The segment is skipped as a whole: its length covers the length itself.
    offset += 2 + length;
  }
  return null;
}

/**
 * Whether a marker introduces a frame.
 *
 * The frames run from C0 to CF, except three: C4 holds a Huffman table, C8 is
 * reserved, CC holds the arithmetic coding conditions.
 */
function isFrame(marker: number): boolean {
  if (marker < 0xc0 || marker > 0xcf) return false;
  return marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;
}

/** Reads a big-endian number of 16 or 32 bits, or null when the bytes are not there. */
function bigEndian(bytes: Uint8Array, offset: number, size: 2 | 4): number | null {
  if (offset + size > bytes.length) return null;
  let value = 0;
  for (let index = 0; index < size; index += 1) {
    value = value * 256 + (bytes[offset + index] ?? 0);
  }
  return value;
}
