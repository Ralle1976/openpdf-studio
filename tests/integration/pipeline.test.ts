/**
 * The whole pipeline, end to end.
 *
 * A PDF is opened, its text layer is read, a markup is placed on a line of
 * text, the document is exported and the export is opened again. The parts
 * between are the same ones the workbench uses.
 */
import { describe, expect, it } from 'vitest';

import { buildLineQuads, normalizeRect, rectToQuad, resolveMarkupKind } from '../../src/core/markup';
import { loadPdf } from '../../src/pdf/document';
import { exportPdf } from '../../src/pdf/export';
import { readTextSpans } from '../../src/pdf/render';
import { openDocument } from '../engine';
import { threePages, threeTextLines } from '../fixtures';

describe('the pipeline', () => {
  it('reads the text layer of a page and marks a line', async () => {
    const bytes = await threeTextLines();

    const viewer = await openDocument(bytes);
    const page = await viewer.getPage(1);
    const spans = await readTextSpans(page);

    expect(spans.length).toBe(3);

    // A rectangle over the first line only.
    const rect = normalizeRect({ x: 60, y: 755 }, { x: 300, y: 775 });
    const quads = buildLineQuads(spans, rect);

    expect(quads).toHaveLength(1);
    expect(quads[0]?.y1).toBeCloseTo(760, 5);

    const kind = resolveMarkupKind('underline', quads);
    expect(kind).toBe('underline');
  });

  it('exports a marked document and opens the export again', async () => {
    const source = await loadPdf(await threePages());
    const { bytes } = await exportPdf(
      [{ docId: 'a', document: source }],
      [
        {
          sourceDocId: 'a',
          sourceIndex: 0,
          rotation: 90,
          markups: [
            {
              id: 'mark-1',
              kind: 'highlight',
              rect: { x: 72, y: 700, width: 200, height: 24 },
              color: '#f2c14e',
              opacity: 1,
              text: '',
              author: 'Bench',
              quads: [{ x1: 72, y1: 700, x2: 272, y2: 724 }],
            },
          ],
          burns: [],
        },
      ],
    );

    const reloaded = await loadPdf(bytes);
    expect(reloaded.getPageCount()).toBe(1);
    expect(reloaded.getPages()[0]?.getRotation().angle).toBe(90);
  });

  it('falls back to a rectangle shaped quad without a text layer', async () => {
    const bytes = await threePages();

    const viewer = await openDocument(bytes);
    const page = await viewer.getPage(1);
    const spans = await readTextSpans(page);

    // A rectangle far below the single line of the page.
    const rect = normalizeRect({ x: 10, y: 100 }, { x: 200, y: 140 });
    const quads = buildLineQuads(spans, rect);

    expect(quads).toHaveLength(0);
    expect(resolveMarkupKind('underline', quads)).toBe('highlight');
    expect(rectToQuad(rect)).toEqual({ x1: 10, y1: 100, x2: 200, y2: 140 });
  });
});
