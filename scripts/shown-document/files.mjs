/**
 * scripts/shown-document/files.mjs — the documents of the walk, and what is
 * read back from the files it writes.
 *
 * Every page of the walk names itself in one word, set large enough for the
 * engine of the OCR to read it without a doubt. Every file is read with the
 * engines a buyer would use: pdf.js for the words, the library of the
 * workbench for the outline.
 */
import { PDFArray, PDFDict, PDFDocument, PDFHexString, PDFName, PDFRef, StandardFonts } from 'pdf-lib';

import { demand } from './view.mjs';

/** A4, in points. */
export const SHEET = { width: 595, height: 842 };

/** What names the pages of the first document; the third is deleted on the way. */
export const FIRST = ['SHOWNONE', 'SHOWNTWO', 'DELETEDTHREE'];

/** The word of the second page that a box covers on the canvas. */
export const COVERED = 'COVEREDWORD';

/** What names the pages of the second document. */
export const SECOND = ['SECONDONE', 'SECONDTWO'];

/** What the header says on every exported page. */
export const HEADER = 'HEADERSENTINEL';

/** How the bookmark of the first page is named. */
export const BOOKMARK = 'FIRSTMARK';

/** Where the words stand on their page, in points. */
const WORD = { x: 64, y: 400, size: 30 };
const NAME = { x: 64, y: 740, size: 30 };

/** How far the box that covers a word reaches over it on every side, in points. */
const PAD = 10;

/**
 * A document whose pages each name themselves in one word, with a word more
 * on every page that `extra` names as `[page, word]`.
 */
export async function namedDocument(names, extra = []) {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.HelveticaBold);
  for (const name of names) {
    doc.addPage([SHEET.width, SHEET.height]).drawText(name, { ...NAME, font });
  }
  for (const [at, word] of extra) {
    doc.getPage(at).drawText(word, { ...WORD, font });
  }
  return {
    bytes: Buffer.from(await doc.save()),
    /** The rectangle of the sheet, in points, that covers a word the document put in the middle of a page. */
    boxOf: (word) => ({
      x: WORD.x - PAD,
      y: WORD.y - PAD,
      width: font.widthOfTextAtSize(word, WORD.size) + 2 * PAD,
      height: WORD.size + 2 * PAD,
    }),
  };
}

/** The letters and digits of every page as one word: an engine splits lines wherever it likes. */
const lettersOf = (texts) => texts.join('').replace(/[^a-z0-9]/gi, '').toUpperCase();

/**
 * Throws when a file does not carry the words the sheet shows, or carries one
 * the sheet does not. The rail is not the sheet: its thumbnail paints the page
 * of the source, and says by a badge what was done to it.
 */
export function demandShown(texts, names) {
  const letters = lettersOf(texts);
  for (const name of names) demand(letters.includes(name), `"${name}" is not in the file.`);
  for (const gone of [COVERED, FIRST[2]]) {
    demand(!letters.includes(gone), `"${gone}" is in the file, and the sheet does not show it.`);
  }
}

/** The outline of a file: the title of every item of it, and the page each one opens. */
export async function outlineOf(bytes) {
  const doc = await PDFDocument.load(bytes, { updateMetadata: false });
  const pages = doc.getPages().map((page) => page.ref.objectNumber);
  const items = [];
  let ref = doc.catalog.lookupMaybe(PDFName.of('Outlines'), PDFDict)?.get(PDFName.of('First'));
  while (ref instanceof PDFRef) {
    const item = doc.context.lookup(ref);
    if (!(item instanceof PDFDict)) break;
    const title = item.lookupMaybe(PDFName.of('Title'), PDFHexString)?.decodeText() ?? '';
    const page = item.lookupMaybe(PDFName.of('Dest'), PDFArray)?.get(0);
    items.push({ title, page: page instanceof PDFRef ? pages.indexOf(page.objectNumber) : -1 });
    ref = item.get(PDFName.of('Next'));
  }
  return items;
}
