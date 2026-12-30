/**
 * The burned ink, written into a file.
 *
 * The test reads the content stream of the exported page, because that is
 * where the ink ends up: a text as a glyph run, a box as a filled path.
 */
import { describe, expect, it } from 'vitest';

import { loadPdf } from '../../src/pdf/document';
import { exportPdf } from '../../src/pdf/export';
import { threePages } from '../fixtures';
import { exportPage, makeBurn, makePng, pageContent, pageOpacities, pageText, pageXObjects } from './support';

/**
 * The text matrices of a page, in the order they were written.
 */
function textMatrices(content: string): number[][] {
  const pattern = /([-\d.]+) ([-\d.]+) ([-\d.]+) ([-\d.]+) ([-\d.]+) ([-\d.]+) Tm/g;
  const matrices: number[][] = [];
  let match = pattern.exec(content);
  while (match !== null) {
    matrices.push(match.slice(1).map((value) => Number.parseFloat(value)));
    match = pattern.exec(content);
  }
  return matrices;
}

describe('the burned ink', () => {
  it('AT-B01 writes a text into the page at the place it was drawn', async () => {
    const source = await loadPdf(await threePages());
    const { bytes } = await exportPdf(
      [{ docId: 'a', document: source }],
      [
        exportPage('a', 0, 0, [], [
          makeBurn({
            kind: 'text',
            text: 'Approved',
            rect: { x: 72, y: 700, width: 200, height: 40 },
            fontSize: 12,
          }),
        ]),
      ],
    );

    const reloaded = await loadPdf(bytes);
    expect(pageText(reloaded, 0)).toContain('Approved');

    const matrix = textMatrices(pageContent(reloaded, 0)).at(-1)!;
    // The baseline starts at the left edge of the box, one cap height below
    // its top.
    expect(matrix[4]).toBeCloseTo(72, 3);
    expect(matrix[5]).toBeCloseTo(700 + 40 - 12 * 0.75, 3);
  });

  it('AT-B02 turns the text with the page it was drawn on', async () => {
    const source = await loadPdf(await threePages());
    const { bytes } = await exportPdf(
      [{ docId: 'a', document: source }],
      [
        exportPage('a', 0, 90, [], [
          makeBurn({
            kind: 'text',
            text: 'Approved',
            rect: { x: 72, y: 700, width: 200, height: 40 },
            fontSize: 12,
            angle: 90,
          }),
        ]),
      ],
    );

    const reloaded = await loadPdf(bytes);
    const matrix = textMatrices(pageContent(reloaded, 0)).at(-1)!;
    // A page that is turned by 90° needs a text that is turned with it, or it
    // would lie on its side in the file.
    expect(matrix[0]).toBeCloseTo(0, 3);
    expect(matrix[1]).toBeCloseTo(1, 3);
  });

  it('AT-B03 fills a redaction box with black', async () => {
    const source = await loadPdf(await threePages());
    const { bytes } = await exportPdf(
      [{ docId: 'a', document: source }],
      [
        exportPage('a', 0, 0, [], [
          makeBurn({
            kind: 'redaction',
            text: '',
            rect: { x: 72, y: 600, width: 200, height: 40 },
          }),
        ]),
      ],
    );

    const reloaded = await loadPdf(bytes);
    const content = pageContent(reloaded, 0);
    expect(content).toMatch(/72 -600 m/);
    expect(content).toMatch(/272 -640 l/);
    expect(content).toMatch(/\nf\n/);
    // The fill is black and it is opaque: nothing may come through it.
    expect(content).toMatch(/0 0 0 rg/);
    expect(pageOpacities(reloaded, 0)).toEqual([]);
  });

  it('AT-B04 draws the strokes of a handwritten signature as a path', async () => {
    const source = await loadPdf(await threePages());
    const { bytes } = await exportPdf(
      [{ docId: 'a', document: source }],
      [
        exportPage('a', 0, 0, [], [
          makeBurn({
            kind: 'signature',
            text: '',
            strokes: [
              [
                { x: 100, y: 700 },
                { x: 140, y: 720 },
              ],
            ],
          }),
        ]),
      ],
    );

    const reloaded = await loadPdf(bytes);
    const content = pageContent(reloaded, 0);
    expect(content).toMatch(/100 -700 m/);
    expect(content).toMatch(/140 -720 l/);
    expect(content).toMatch(/\nS\n/);
  });

  it('AT-B05 replaces a flattened page with its image', async () => {
    const source = await loadPdf(await threePages());
    const { bytes } = await exportPdf(
      [{ docId: 'a', document: source }],
      [
        {
          ...exportPage('a', 0, 0, [], []),
          raster: { bytes: makePng(8, 8), format: 'png', width: 595, height: 842 },
        },
      ],
    );

    const reloaded = await loadPdf(bytes);
    const page = reloaded.getPages()[0]!;
    expect(page.getRotation().angle).toBe(0);
    expect(page.getWidth()).toBeCloseTo(595, 3);
    expect(page.getHeight()).toBeCloseTo(842, 3);
    // The page carries the image of the sheet, not the ink of the source.
    expect(pageXObjects(reloaded, 0)).toHaveLength(1);
  });

  it('Issue #86: writes an ink layer whose opacity lies outside 0 … 1 with the nearest one', async () => {
    const source = await loadPdf(await threePages());
    const { bytes } = await exportPdf(
      [{ docId: 'a', document: source }],
      [
        exportPage('a', 0, 0, [], [
          makeBurn({ kind: 'text', opacity: 5 }),
          makeBurn({
            id: 'burn-2',
            kind: 'signature',
            opacity: -1,
            strokeWidth: 2.2,
            strokes: [[{ x: 10, y: 10 }, { x: 40, y: 50 }]],
          }),
        ]),
      ],
    );

    const reloaded = await loadPdf(bytes);
    expect(pageText(reloaded, 0)).toContain('Approved');
    // The layer is drawn with the opacity the format takes, and the ink of a
    // signature stays a signature.
    expect(pageOpacities(reloaded, 0)).toEqual([1]);
    expect(pageContent(reloaded, 0)).toMatch(/10 -10 m/);
  });

  it('Issue #88: exports burned layers and text edits whose angle sits near Number.MAX_VALUE without NaN', async () => {
    const source = await loadPdf(await threePages());
    const { bytes } = await exportPdf(
      [{ docId: 'a', document: source }],
      [
        {
          ...exportPage('a', 0, 0, [], [
            makeBurn({ id: 'b-text', kind: 'text', text: 'ExtremeText', angle: 1e308 }),
            makeBurn({ id: 'b-stamp', kind: 'stamp', text: 'STAMPED', angle: -1e308 }),
            makeBurn({ id: 'b-wm', kind: 'watermark', text: 'DRAFT', angle: 6e307 }),
            makeBurn({ id: 'b-sig', kind: 'signature', text: 'Signer', angle: 1e308, strokes: [] }),
          ]),
          textEdits: [
            {
              id: 'te-1',
              pageId: 'p0',
              rect: { x: 40, y: 500, width: 120, height: 18 },
              sourceRect: { x: 40, y: 500, width: 120, height: 18 },
              anchor: { x: 40, y: 504 },
              text: 'EditedLine',
              originalText: 'Old',
              fontSize: 12,
              color: '#1b1f27',
              bgColor: '#ffffff',
              fontFamily: 'sans',
              bold: false,
              italic: false,
              angle: 1e308,
            },
          ],
        },
        {
          ...exportPage('a', 1, 90, [], []),
          textEdits: [
            {
              id: 'te-2',
              pageId: 'p1',
              rect: { x: 40, y: 500, width: 120, height: 18 },
              sourceRect: { x: 40, y: 500, width: 120, height: 18 },
              anchor: { x: 40, y: 504 },
              text: 'TurnedEdit',
              originalText: 'Old',
              fontSize: 12,
              color: '#1b1f27',
              bgColor: '#ffffff',
              fontFamily: 'sans',
              bold: false,
              italic: false,
              angle: -1e308,
            },
          ],
        },
      ],
    );

    const reloaded = await loadPdf(bytes);
    expect(reloaded.getPageCount()).toBe(2);
    const p0Text = pageText(reloaded, 0);
    expect(p0Text).toContain('ExtremeText');
    expect(p0Text).toContain('STAMPED');
    expect(p0Text).toContain('DRAFT');
    expect(p0Text).toContain('EditedLine');
    expect(pageText(reloaded, 1)).toContain('TurnedEdit');
    expect(pageContent(reloaded, 0)).not.toMatch(/\bNaN\b|-?Infinity\b/);
    expect(pageContent(reloaded, 1)).not.toMatch(/\bNaN\b|-?Infinity\b/);
  });

  it('Issue #90: skips burned layers whose rect, strokes or fontSize overflow instead of stopping the export', async () => {
    const source = await loadPdf(await threePages());
    const { bytes } = await exportPdf(
      [{ docId: 'a', document: source }],
      [
        exportPage('a', 0, 0, [], [
          makeBurn({
            id: 'overflow-redact',
            kind: 'redaction',
            text: '',
            rect: { x: 1e308, y: 10, width: 1e308, height: 20 },
          }),
          makeBurn({
            id: 'overflow-dot',
            kind: 'signature',
            text: '',
            quickMark: 'dot',
            rect: { x: 1e308, y: 10, width: 1e308, height: 20 },
          }),
          makeBurn({
            id: 'overflow-circle',
            kind: 'signature',
            text: '',
            quickMark: 'circle',
            rect: { x: 1e308, y: 10, width: 1e308, height: 20 },
          }),
          makeBurn({
            id: 'overflow-wm',
            kind: 'watermark',
            text: 'HUGE',
            fontSize: 1e308,
          }),
          makeBurn({
            id: 'overflow-strokes',
            kind: 'signature',
            text: '',
            strokes: [[{ x: 1e308, y: 10 }, { x: 1e308, y: 50 }]],
          }),
          makeBurn({
            id: 'healthy',
            kind: 'text',
            text: 'StillExported',
            rect: { x: 72, y: 700, width: 200, height: 40 },
            fontSize: 12,
          }),
        ]),
      ],
    );

    const reloaded = await loadPdf(bytes);
    expect(pageText(reloaded, 0)).toContain('StillExported');
    expect(pageContent(reloaded, 0)).not.toMatch(/\bNaN\b|-?Infinity\b/);
  });
});
