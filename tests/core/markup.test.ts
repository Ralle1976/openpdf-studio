import { describe, expect, it } from 'vitest';
import type { Rect, TextSpan } from '../../src/core/types';
import {
  buildLineQuads,
  isTrivialRect,
  normalizeRect,
  quadsToRect,
  rectToQuad,
  resolveMarkupKind,
} from '../../src/core/markup';

function span(x: number, y: number, width = 120, height = 12): TextSpan {
  return { str: 'text', x, y, width, height };
}

/** Three text lines at the baselines 760, 740 and 720. */
const THREE_LINES: TextSpan[] = [span(72, 760), span(72, 740), span(72, 720)];

describe('markup geometry', () => {
  it('AT-M01 discards a drag that is empty in both axes', () => {
    const rect = normalizeRect({ x: 120, y: 400 }, { x: 120, y: 400 });
    expect(isTrivialRect(rect)).toBe(true);
  });

  it('AT-M02 keeps a drag that is large enough', () => {
    const rect = normalizeRect({ x: 120, y: 400 }, { x: 130, y: 410 });
    expect(isTrivialRect(rect)).toBe(false);
  });

  it('AT-M03 creates one quad per intersected text line', () => {
    const rect: Rect = { x: 72, y: 710, width: 120, height: 70 };
    const quads = buildLineQuads(THREE_LINES, rect);
    expect(quads).toHaveLength(3);
    expect(quads.map((quad) => quad.y1)).toEqual([760, 740, 720]);
  });

  it('AT-M04 creates a single quad over a single text line', () => {
    const rect: Rect = { x: 72, y: 755, width: 60, height: 10 };
    const quads = buildLineQuads(THREE_LINES, rect);
    expect(quads).toHaveLength(1);
    expect(quads[0]).toEqual({ x1: 72, y1: 760, x2: 132, y2: 772 });
  });

  it('AT-M05 falls back to one rectangle shaped quad without a text layer', () => {
    const rect: Rect = { x: 72, y: 735, width: 60, height: 30 };
    const quads = buildLineQuads([], rect);
    expect(quads).toEqual([]);
    expect(rectToQuad(rect)).toEqual({ x1: 72, y1: 735, x2: 132, y2: 765 });
    expect(resolveMarkupKind('underline', quads)).toBe('highlight');
    expect(resolveMarkupKind('strikeout', quads)).toBe('highlight');
  });

  it('AT-M06 keeps the rectangle in PDF user space', () => {
    const rect = normalizeRect({ x: 100, y: 200 }, { x: 300, y: 260 });
    expect(rect).toEqual({ x: 100, y: 200, width: 200, height: 60 });
    expect(quadsToRect([rectToQuad(rect)])).toEqual(rect);
  });

  it('AT-M07 orders the quads top to bottom and left to right', () => {
    const rect: Rect = { x: 72, y: 700, width: 400, height: 100 };
    const shuffled = [span(72, 720), span(72, 760), span(72, 740)];
    const quads = buildLineQuads(shuffled, rect);
    expect(quads.map((quad) => quad.y1)).toEqual([760, 740, 720]);
  });

  it('spans the rectangle with the corners of the drag', () => {
    expect(normalizeRect({ x: 300, y: 260 }, { x: 100, y: 200 })).toEqual({
      x: 100,
      y: 200,
      width: 200,
      height: 60,
    });
  });

  it('treats a drag below the threshold in both axes as trivial', () => {
    expect(isTrivialRect({ x: 0, y: 0, width: 3, height: 3 })).toBe(true);
    expect(isTrivialRect({ x: 0, y: 0, width: 3, height: 9 })).toBe(false);
    expect(isTrivialRect({ x: 0, y: 0, width: 4, height: 0 })).toBe(false);
    expect(isTrivialRect({ x: 0, y: 0, width: 3, height: 3 }, 2)).toBe(false);
  });

  it('bounds a set of quads by their common rectangle', () => {
    const quads = buildLineQuads(THREE_LINES, { x: 72, y: 710, width: 120, height: 70 });
    expect(quadsToRect(quads)).toEqual({ x: 72, y: 720, width: 120, height: 52 });
    expect(quadsToRect([])).toBeNull();
  });

  it('clips a line quad to the horizontal part of the rectangle', () => {
    const quads = buildLineQuads(THREE_LINES, { x: 72, y: 735, width: 60, height: 30 });
    expect(quads).toEqual([
      { x1: 72, y1: 760, x2: 132, y2: 772 },
      { x1: 72, y1: 740, x2: 132, y2: 752 },
    ]);
  });

  it('skips lines that lie outside the rectangle', () => {
    expect(buildLineQuads([span(72, 760)], { x: 72, y: 100, width: 120, height: 40 })).toEqual([]);
    expect(buildLineQuads([span(72, 760)], { x: 500, y: 700, width: 60, height: 100 })).toEqual([]);
  });

  it('groups spans of one line into a single quad', () => {
    const spans = [span(72, 760, 50), span(130, 760, 40)];
    const quads = buildLineQuads(spans, { x: 60, y: 700, width: 200, height: 100 });
    expect(quads).toEqual([{ x1: 72, y1: 760, x2: 170, y2: 772 }]);
  });

  it('keeps a markup kind that does not need line geometry', () => {
    expect(resolveMarkupKind('highlight', [])).toBe('highlight');
    expect(resolveMarkupKind('box', [])).toBe('box');
    expect(resolveMarkupKind('note', [])).toBe('note');
    expect(resolveMarkupKind('underline', buildLineQuads(THREE_LINES, { x: 72, y: 710, width: 120, height: 70 }))).toBe(
      'underline',
    );
  });
});
