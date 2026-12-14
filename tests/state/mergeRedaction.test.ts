/**
 * A redaction on the way to a file.
 *
 * A merge and a split write the pages of a document like an export writes
 * them: the words under a redaction leave the file. The page keeps the rest
 * of its words — it is not flattened into a picture any more.
 */
import { PDFDocument } from '@cantoo/pdf-lib';
import { describe, expect, it } from 'vitest';

import { mergePages } from '../../src/state/delivery';
import { extractRange, splitIntoParts, splitIntoRanges } from '../../src/state/parts';
import { threePages } from '../fixtures';
import { fileText, makeBurn } from '../pdf/support';
import { makeDocState, makeOrder } from './fixture';

/**
 * The box that stands over the line of the second page.
 *
 * The line stands at x 72, y 760, in a size of 24; the box is drawn wider and
 * taller than the line, the way a hand covers a line of text with a marker.
 */
const BOX = { x: 60, y: 745, width: 260, height: 36 };

/** A three-page document whose second page carries a redaction. */
async function documentWithRedaction() {
  const order = makeOrder(3);
  order[1] = {
    ...order[1]!,
    burns: [makeBurn({ id: 'burn-red', kind: 'redaction', pageId: 'page-1', rect: BOX })],
  };
  return makeDocState({ pdf: await PDFDocument.load(await threePages()), order });
}

describe('a page that carries a redaction', () => {
  it('AT-X18 loses the words under the box in a merge, the way an export loses them', async () => {
    const { bytes, losses } = await mergePages([await documentWithRedaction()], {});

    const text = fileText(bytes);
    expect(text).toContain('PAGE ONE');
    expect(text).not.toContain('PAGE TWO');
    expect(text).toContain('PAGE THREE');
    expect(losses).toEqual([]);
  });

  it('AT-X18 loses the words under the box in an export of a range and in a split', async () => {
    const doc = await documentWithRedaction();

    const extracted = await extractRange(doc, '2');
    const [part, ...rest] = await splitIntoRanges(doc, '1-2');
    // The separator names the first page of the second part.
    const [first, second, ...tail] = await splitIntoParts(doc, '3');

    expect(fileText(extracted!.bytes)).not.toContain('PAGE TWO');
    expect(fileText(part!.bytes)).not.toContain('PAGE TWO');
    expect(rest).toHaveLength(0);
    expect(fileText(first!.bytes)).toContain('PAGE ONE');
    expect(fileText(first!.bytes)).not.toContain('PAGE TWO');
    expect(fileText(second!.bytes)).not.toContain('PAGE TWO');
    expect(fileText(second!.bytes)).toContain('PAGE THREE');
    expect(tail).toHaveLength(0);
  });
});
