/**
 * The words under a redaction leave the file on every path that writes one.
 *
 * A redaction that only paints a box over the text is a hiding place: the words
 * stay in the file and every engine reads them back. The workbench cuts the
 * words out of the page instead. This walks the paths that write a file - the
 * export of the document, of a selection and of a range, the extract, the
 * split, the merge - and asks the engine of pdf.js what is left under the box.
 *
 * The walk measures where the words stand, not which words they are: an item
 * of the text layer lies under the box or it does not. The control at the top
 * proves the measure works - the same document without a box has words under
 * it, so a walk that finds none is a walk that found a hole.
 *
 * A page is not only the words under the box. The line beside the box has to
 * stay a line, or the cut would be a page-wide wipe dressed as a redaction.
 */
import { PDFDocument, StandardFonts, rgb } from '@cantoo/pdf-lib';
import { describe, expect, it } from 'vitest';

import { exportPages, mergePages } from '../../src/state/delivery';
import { extractRange, splitIntoParts, splitIntoRanges } from '../../src/state/parts';
import type { DocumentState, ExportSettings } from '../../src/state/types';
import { openDocument } from '../engine';
import { makeDocState, makeOrder } from '../state/fixture';
import { makeBurn } from './support';

/**
 * The box that stands over the line of the second page.
 *
 * The line stands at x 72, y 760, in a size of 24; the box is drawn wider and
 * taller than the line, the way a hand covers a line of text with a marker.
 */
const BOX = { x: 60, y: 745, width: 260, height: 36 };

/** The words the box stands over. */
const COVERED = 'PAGE TWO';

/** The words that stand beside the box of the same page and have to stay. */
const BESIDE = 'KEEP THIS LINE';

/** A place in the page, in the space of the reader. */
interface Place {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** One item of the text layer, as the engine hands it over. */
interface Item {
  str: string;
  transform: number[];
  width: number;
  height: number;
}

/** Whether two places share ground. */
function overlaps(one: Place, other: Place): boolean {
  return (
    one.x < other.x + other.width &&
    other.x < one.x + one.width &&
    one.y < other.y + other.height &&
    other.y < one.y + one.height
  );
}

/**
 * The place a word stands in, in the space of the page.
 *
 * The engine hands the text of a page over with the matrix that put it there:
 * the place of the line on the page, and the way it runs. The four corners of
 * the word follow from it. A matrix shorter than six numbers cannot place a
 * word; its word falls back to the origin rather than to nothing.
 */
function placeOf(item: Item): Place {
  const [a = 0, b = 0, c = 0, d = 0, e = 0, f = 0] = item.transform;
  const width = item.width;
  const height = item.height;
  const corners = [
    { x: e, y: f },
    { x: a * width + e, y: b * width + f },
    { x: a * width + c * height + e, y: b * width + d * height + f },
    { x: c * height + e, y: d * height + f },
  ];
  const xs = corners.map((corner) => corner.x);
  const ys = corners.map((corner) => corner.y);
  const left = Math.min(...xs);
  const top = Math.min(...ys);
  return { x: left, y: top, width: Math.max(...xs) - left, height: Math.max(...ys) - top };
}

/**
 * The words that stand under the box on a page of a written file.
 *
 * The engine of pdf.js hands the text of a page over with the place each word
 * stands in. A word lies under the box when its place and the place of the box
 * share ground.
 */
async function wordsUnder(bytes: Uint8Array, pageNumber: number): Promise<string[]> {
  const viewer = await openDocument(bytes);
  const page = await viewer.getPage(pageNumber);
  const content = await page.getTextContent();

  const words: string[] = [];
  for (const raw of content.items as Item[]) {
    if (!raw.str || !raw.str.trim()) continue;
    if (overlaps(placeOf(raw), BOX)) words.push(raw.str);
  }
  return words;
}

/** The words of a page of a written file, read by the engine. */
async function wordsOn(bytes: Uint8Array, pageNumber: number): Promise<string> {
  const viewer = await openDocument(bytes);
  const page = await viewer.getPage(pageNumber);
  const content = await page.getTextContent();
  return (content.items as Item[]).map((item) => item.str).join(' ');
}

/**
 * Three pages whose second one carries the line under the box and the line
 * beside it.
 *
 * The pages are the pages of the fixture `threePages`, with one more line on
 * the second page: the words beside the box are as much part of the proof as
 * the words under it.
 */
async function redactablePages(): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (const label of ['PAGE ONE', COVERED, 'PAGE THREE']) {
    const page = doc.addPage([595, 842]);
    page.drawText(label, { x: 72, y: 760, size: 24, font, color: rgb(0.1, 0.1, 0.1) });
    if (label === COVERED) {
      page.drawText(BESIDE, { x: 360, y: 760, size: 12, font, color: rgb(0.1, 0.1, 0.1) });
    }
  }
  return doc.save();
}

/** A three-page document whose second page carries a redaction. */
async function documentWithRedaction(): Promise<DocumentState> {
  const order = makeOrder(3);
  order[1] = {
    ...order[1]!,
    burns: [makeBurn({ id: 'burn-red', kind: 'redaction', pageId: 'page-1', rect: BOX })],
  };
  return makeDocState({ pdf: await PDFDocument.load(await redactablePages()), order });
}

/** The same document, without a redaction. */
async function documentWithoutRedaction(): Promise<DocumentState> {
  const order = makeOrder(3);
  return makeDocState({ pdf: await PDFDocument.load(await redactablePages()), order });
}

/** The settings of an export that changes nothing but what it names. */
function settingsOf(): ExportSettings {
  return {
    bates: null,
    batesScope: 'all',
    flattenForms: false,
    formValues: {},
    watermark: null,
    metadata: null,
    stripMetadata: false,
    compression: null,
    password: null,
  };
}

describe('the words under a box', () => {
  it('AT-X70 measures the words that stand under the box', async () => {
    // The control: without a box the words stand under it, so a walk that
    // finds none has found a hole and not a page without words. The line
    // beside the box stands there too, so the walk has both to tell apart.
    const plain = await exportPages(await documentWithoutRedaction());
    expect(await wordsUnder(plain.bytes, 2)).toContain(COVERED);
    expect(await wordsOn(plain.bytes, 2)).toContain(COVERED);
    expect(await wordsOn(plain.bytes, 2)).toContain(BESIDE);
  });

  it('AT-X70 walks every path that writes a file', async () => {
    const leaks: string[] = [];
    const wipes: string[] = [];

    // The page that carries the redaction is the second page of the source, so
    // it is the second page of a file that holds the whole document and the
    // first page of a file that holds only that page.
    const walk = async (
      name: string,
      pageNumber: number,
      run: () => Promise<Uint8Array | null>,
    ) => {
      const bytes = await run();
      if (!bytes) {
        leaks.push(`${name}: no file was written`);
        return;
      }
      const under = await wordsUnder(bytes, pageNumber);
      if (under.length > 0) leaks.push(`${name}: ${under.join(' ')}`);

      // The cut takes the words under the box and nothing else: a page that
      // lost the line beside the box was wiped, not redacted.
      const beside = await wordsOn(bytes, pageNumber);
      if (!beside.includes(BESIDE)) wipes.push(name);
    };

    await walk('the export of the document', 2, async () => {
      const written = await exportPages(await documentWithRedaction());
      return written.bytes;
    });

    await walk('the export of a selection', 1, async () => {
      const written = await exportPages(await documentWithRedaction(), [1]);
      return written.bytes;
    });

    await walk('the extract of a page', 1, async () => {
      const file = await extractRange(await documentWithRedaction(), '2');
      return file?.bytes ?? null;
    });

    await walk('the split into parts', 2, async () => {
      const parts = await splitIntoParts(await documentWithRedaction(), '3');
      return parts[0]?.bytes ?? null;
    });

    await walk('the split into ranges', 2, async () => {
      const files = await splitIntoRanges(await documentWithRedaction(), '1-2');
      return files[0]?.bytes ?? null;
    });

    await walk('the merge of a document', 2, async () => {
      const written = await mergePages([await documentWithRedaction()], {});
      return written.bytes;
    });

    await walk('the export with the form flattened', 2, async () => {
      const written = await exportPages(await documentWithRedaction(), undefined, {
        ...settingsOf(),
        flattenForms: true,
      });
      return written.bytes;
    });

    expect(leaks).toEqual([]);
    expect(wipes).toEqual([]);
  });
});
