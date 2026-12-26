/**
 * The invisible text of a searchable file lands on the words it belongs to.
 *
 * The words are read from the page as a reader sees it and the file keeps them
 * in the frame of the page. A page that stands turned or cut carries its
 * words elsewhere: the text layer has to follow them there, or the file is
 * searchable in name alone.
 */
import { PDFDocument, degrees } from '@cantoo/pdf-lib';
import { describe, expect, it } from 'vitest';

import { displayedRectToUser } from '../../src/core/frame';
import type { PageBox } from '../../src/core/frame';
import { createSearchablePdfFromOcr } from '../../src/pdf/ocr/recognizePage';
import type { OcrPageResult } from '../../src/pdf/ocr/recognizePage';
import { openDocument } from '../engine';

const A4: PageBox = { x: 0, y: 0, width: 595, height: 842 };

/** A page of A4 that stands the way the test needs it. */
async function pageTurnedBy(rotation: number): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const page = doc.addPage([A4.width, A4.height]);
  page.setRotation(degrees(rotation));
  return doc.save();
}

/** The word on the page as a reader sees it: near its lower left corner. */
const SEEN = { x: 60, y: 100, width: 100, height: 20 };

/** The words of a page, read out of the file that carries them. */
async function writtenWords(
  bytes: Uint8Array,
): Promise<{ str: string; transform: [number, number, number, number, number, number] }[]> {
  const viewer = await openDocument(bytes);
  try {
    const page = await viewer.getPage(1);
    const content = await page.getTextContent();
    return content.items
      .filter((item): item is typeof item & { str: string; transform: number[] } => 'str' in item)
      .map((item) => {
        const [a = 0, b = 0, c = 0, d = 0, e = 0, f = 0] = item.transform;
        return { str: item.str, transform: [a, b, c, d, e, f] };
      });
  } finally {
    await (viewer as { destroy?: () => Promise<void> }).destroy?.();
  }
}

describe('the text layer of a searchable file', () => {
  it('puts the words of an upright page where they were read', async () => {
    const bytes = await pageTurnedBy(0);
    const user = displayedRectToUser(A4, 0, SEEN);
    const pages: OcrPageResult[] = [
      {
        pageIndex: 0,
        width: 595,
        height: 842,
        text: 'NORDWERK',
        averageConfidence: 98,
        words: [
          {
            text: 'NORDWERK',
            confidence: 98,
            left: user.x,
            top: user.y + user.height,
            width: user.width,
            height: user.height,
          },
        ],
      },
    ];

    const written = await writtenWords(await createSearchablePdfFromOcr(bytes, pages));

    expect(written).toHaveLength(1);
    expect(written[0]!.str).toBe('NORDWERK');
    // The line begins where the word was read and runs to the right.
    expect(written[0]!.transform[4]).toBeCloseTo(SEEN.x, 1);
    expect(written[0]!.transform[5]).toBeCloseTo(SEEN.y, 1);
    // The line stands upright: it runs to the right, with the height of its
    // letters across it.
    expect(written[0]!.transform[1]).toBeCloseTo(0, 1);
    expect(written[0]!.transform[0]).toBeGreaterThan(10);
  });

  it('follows the words of a page that stands turned', async () => {
    const bytes = await pageTurnedBy(90);
    // The word was read on the turned page; the file keeps it in the frame of
    // the page, where it stands upright along the right edge.
    const user = displayedRectToUser(A4, 90, SEEN);
    expect(user.width).toBeCloseTo(SEEN.height, 6);
    expect(user.height).toBeCloseTo(SEEN.width, 6);

    const pages: OcrPageResult[] = [
      {
        pageIndex: 0,
        width: 842,
        height: 595,
        text: 'NORDWERK',
        averageConfidence: 98,
        words: [
          {
            text: 'NORDWERK',
            confidence: 98,
            left: user.x,
            top: user.y + user.height,
            width: user.width,
            height: user.height,
          },
        ],
      },
    ];

    const written = await writtenWords(await createSearchablePdfFromOcr(bytes, pages));

    expect(written).toHaveLength(1);
    expect(written[0]!.str).toBe('NORDWERK');
    // The line stands where the word stands and runs upward with it.
    expect(written[0]!.transform[4]).toBeCloseTo(user.x + user.width, 1);
    expect(written[0]!.transform[5]).toBeCloseTo(user.y, 1);
    expect(written[0]!.transform[0]).toBeCloseTo(0, 1);
    expect(Math.abs(written[0]!.transform[1])).toBeGreaterThan(10);
  });

  it('follows the words of a page that is cut off from its sheet', async () => {
    const doc = await PDFDocument.create();
    const page = doc.addPage([A4.width, A4.height]);
    page.setCropBox(100, 50, 400, 650);
    const bytes = await doc.save();

    const cut: PageBox = { x: 100, y: 50, width: 400, height: 650 };
    const user = displayedRectToUser(cut, 0, SEEN);
    const pages: OcrPageResult[] = [
      {
        pageIndex: 0,
        width: cut.width,
        height: cut.height,
        text: 'NORDWERK',
        averageConfidence: 98,
        words: [
          {
            text: 'NORDWERK',
            confidence: 98,
            left: user.x,
            top: user.y + user.height,
            width: user.width,
            height: user.height,
          },
        ],
      },
    ];

    const written = await writtenWords(await createSearchablePdfFromOcr(bytes, pages));

    expect(written).toHaveLength(1);
    // The line begins at the cut of the page, not at the edge of the sheet.
    expect(written[0]!.transform[4]).toBeCloseTo(cut.x + SEEN.x, 1);
    expect(written[0]!.transform[5]).toBeCloseTo(cut.y + SEEN.y, 1);
  });
});
