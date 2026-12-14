/**
 * Numbers that are not numbers.
 *
 * A broken state can hand the export a markup or a burn layer at `NaN`, or a
 * text run of infinite width. pdf-lib would write such a number as the word
 * `NaN` or `Infinity` into the file, and a reader drops the object it sits
 * in. None of that reaches the file: a markup without a place gets no
 * annotation, a quad without numbers is left out, a burn layer without a
 * place is not burned, a text run without a place is no hit.
 */
import { describe, expect, it } from 'vitest';
import type { PDFPageProxy } from 'pdfjs-dist';

import type { Markup } from '../../src/core/types';
import { loadPdf } from '../../src/pdf/document';
import { exportPdf } from '../../src/pdf/export';
import { readTextSpans } from '../../src/pdf/render';
import { openDocument } from '../engine';
import { blankOnePage } from '../fixtures';
import { decodedFile } from './objectModel';
import {
  annotationNumbers,
  annotationSubtype,
  annotationText,
  annotations,
  exportPage,
  loadDocument,
  makeBurn,
  makeMarkup,
  makePng,
  pageContent,
  pageText,
} from './support';

const NOT_A_NUMBER = /\bNaN\b|-?Infinity\b/;

async function exportWith(...markups: Markup[]): Promise<Uint8Array> {
  const source = await loadPdf(await blankOnePage());
  const { bytes } = await exportPdf([{ docId: 'a', document: source }], [
    exportPage('a', 0, 0, markups),
  ]);
  return bytes;
}

describe('numbers that are not numbers', () => {
  it('AT-X16 writes no annotation over a markup whose rectangle is not a number', async () => {
    const bytes = await exportWith(
      makeMarkup({ id: 'at-no-place', rect: { x: Number.NaN, y: 100, width: 200, height: 20 } }),
      makeMarkup({ id: 'endless', rect: { x: 72, y: 100, width: Number.POSITIVE_INFINITY, height: 20 } }),
      makeMarkup({ id: 'lost-frame', kind: 'box', rect: { x: 72, y: Number.NaN, width: 100, height: 20 } }),
      makeMarkup({
        id: 'lost-note',
        kind: 'note',
        rect: { x: 72, y: 100, width: 100, height: Number.NEGATIVE_INFINITY },
      }),
      makeMarkup({ id: 'sound', rect: { x: 72, y: 100, width: 100, height: 20 } }),
    );

    expect(decodedFile(bytes)).not.toMatch(NOT_A_NUMBER);

    // The sound markup on the same page is still there.
    const exported = await loadDocument(bytes);
    const [annotation] = annotations(exported, 0);
    expect(annotations(exported, 0)).toHaveLength(1);
    expect(annotationText(annotation!, 'NM')).toBe('sound');
    expect(annotationNumbers(annotation!, 'Rect')).toEqual([72, 100, 172, 120]);
  });

  it('AT-X16 leaves out the quads that are not a number and keeps the others', async () => {
    const bytes = await exportWith(
      makeMarkup({
        quads: [
          { x1: 72, y1: 100, x2: 172, y2: 112 },
          { x1: Number.NEGATIVE_INFINITY, y1: 112, x2: 172, y2: Number.NaN },
        ],
      }),
    );

    expect(decodedFile(bytes)).not.toMatch(NOT_A_NUMBER);

    const [annotation] = annotations(await loadDocument(bytes), 0);
    expect(annotationSubtype(annotation!)).toBe('Highlight');
    expect(annotationNumbers(annotation!, 'QuadPoints')).toEqual([72, 100, 172, 100, 72, 112, 172, 112]);
    expect(annotationNumbers(annotation!, 'Rect')).toEqual([72, 100, 172, 112]);
  });

  it('AT-X16 draws an underline that has no finite quad as a highlight over its rectangle', async () => {
    const bytes = await exportWith(
      makeMarkup({
        kind: 'underline',
        rect: { x: 72, y: 100, width: 200, height: 20 },
        quads: [{ x1: 72, y1: 100, x2: Number.POSITIVE_INFINITY, y2: 120 }],
      }),
    );

    expect(decodedFile(bytes)).not.toMatch(NOT_A_NUMBER);

    const [annotation] = annotations(await loadDocument(bytes), 0);
    expect(annotationSubtype(annotation!)).toBe('Highlight');
    expect(annotationNumbers(annotation!, 'QuadPoints')).toEqual([72, 100, 272, 100, 72, 120, 272, 120]);
  });

  it('AT-X16 places an annotation by its quads when only its rectangle is not a number', async () => {
    const bytes = await exportWith(
      makeMarkup({
        rect: { x: Number.NaN, y: 100, width: 200, height: 20 },
        quads: [{ x1: 72, y1: 100, x2: 172, y2: 112 }],
      }),
    );

    expect(decodedFile(bytes)).not.toMatch(NOT_A_NUMBER);

    // The rectangle of the annotation is the one around the quads.
    const [annotation] = annotations(await loadDocument(bytes), 0);
    expect(annotationNumbers(annotation!, 'Rect')).toEqual([72, 100, 172, 112]);
    expect(annotationNumbers(annotation!, 'QuadPoints')).toEqual([72, 100, 172, 100, 72, 112, 172, 112]);
  });

  it('AT-X16 writes no annotation over a markup without a place on a rendered page', async () => {
    const source = await loadPdf(await blankOnePage());
    const { bytes } = await exportPdf(
      [{ docId: 'a', document: source }],
      [
        {
          ...exportPage('a', 0, 90, [
            makeMarkup({ id: 'at-no-place', rect: { x: Number.NaN, y: 100, width: 50, height: 20 } }),
            makeMarkup({
              rect: { x: 20, y: 20, width: 50, height: 20 },
              quads: [{ x1: 20, y1: 20, x2: 70, y2: 40 }],
            }),
          ]),
          raster: { bytes: makePng(8, 8), format: 'png', width: 200, height: 200 },
        },
      ],
    );

    expect(decodedFile(bytes)).not.toMatch(NOT_A_NUMBER);

    // The page is turned by 90 degrees, so the markup lies along the left edge.
    const written = annotations(await loadDocument(bytes), 0);
    expect(written).toHaveLength(1);
    expect(annotationNumbers(written[0]!, 'Rect')).toEqual([20, 130, 40, 180]);
  });

  it('AT-X16 leaves out a burn whose numbers are not all numbers and burns the others', async () => {
    const source = await loadPdf(await blankOnePage());
    const place = { x: 20, y: 100, width: 120, height: 40 };
    const { bytes } = await exportPdf(
      [{ docId: 'a', document: source }],
      [
        exportPage('a', 0, 0, [], [
          makeBurn({ id: 'endless', rect: { ...place, y: Number.POSITIVE_INFINITY } }),
          makeBurn({ id: 'at-no-place', rect: { ...place, x: Number.NaN } }),
          makeBurn({ id: 'lost-size', rect: place, fontSize: Number.NaN }),
          makeBurn({ id: 'sound', rect: place }),
        ]),
      ],
    );

    expect(decodedFile(bytes)).not.toMatch(NOT_A_NUMBER);

    // The burn with its numbers on the same page is the only ink.
    expect(pageText(await loadDocument(bytes), 0)).toBe('Approved');
    const viewer = await openDocument(bytes);
    const content = await (await viewer.getPage(1)).getTextContent();
    expect(content.items.map((item) => ('str' in item ? item.str : '')).join('')).toBe('Approved');
  });

  it('AT-X16 burns the redaction and the signature that have their numbers when others have not', async () => {
    const source = await loadPdf(await blankOnePage());
    const place = { x: 20, y: 100, width: 120, height: 40 };
    const { bytes } = await exportPdf(
      [{ docId: 'a', document: source }],
      [
        exportPage('a', 0, 0, [], [
          makeBurn({ id: 'lost-box', kind: 'redaction', rect: { ...place, x: Number.NaN } }),
          makeBurn({ id: 'box', kind: 'redaction', rect: place }),
          makeBurn({
            id: 'lost-strokes',
            kind: 'signature',
            strokes: [[{ x: Number.NaN, y: 60 }, { x: 150, y: 90 }]],
          }),
          makeBurn({ id: 'strokes', kind: 'signature', strokes: [[{ x: 20, y: 60 }, { x: 150, y: 90 }]] }),
        ]),
      ],
    );

    expect(decodedFile(bytes)).not.toMatch(NOT_A_NUMBER);

    // One black box and one line: those that have their numbers. The path
    // operators carry the y axis downwards, as the SVG path does.
    const content = pageContent(await loadDocument(bytes), 0);
    expect(content.match(/0 0 0 rg/g)).toHaveLength(1);
    expect(content).toContain('20 -60 m');
    expect(content).toContain('150 -90 l');
  });

  it('AT-X16 leaves out the runs of the text layer whose place is not a number', async () => {
    const page = {
      getTextContent: async () => ({
        items: [
          { str: 'Sound', transform: [1, 0, 0, 1, 72, 700], width: 40, height: 10 },
          { str: 'Nowhere', transform: [Number.NaN, 0, 0, 1, Number.NaN, 700], width: 50, height: 10 },
          { str: 'Endless', transform: [1, 0, 0, 1, 72, 680], width: Number.POSITIVE_INFINITY, height: 10 },
        ],
      }),
    } as unknown as PDFPageProxy;

    expect(await readTextSpans(page)).toEqual([{ str: 'Sound', x: 72, y: 700, width: 40, height: 10 }]);
  });
});
