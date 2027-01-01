import { describe, expect, it } from 'vitest';

import type { PageBox } from '../../src/core/frame';
import {
  fromNormalizedRect,
  isInteractiveBurn,
  MIN_BURN_SIZE,
  nudgeBurnLayer,
  resizeBurnLayer,
  resizeDisplayedRect,
  scaleStrokesToRect,
  toNormalizedRect,
  translateBurnLayer,
} from '../../src/core/burnTransform';
import type { BurnLayer } from '../../src/core/types';

const A4: PageBox = { x: 0, y: 0, width: 595, height: 842 };

function sigLayer(overrides: Partial<BurnLayer> = {}): BurnLayer {
  return {
    id: 'sig-1',
    kind: 'signature',
    pageId: 'p0',
    rect: { x: 100, y: 200, width: 180, height: 60 },
    text: '',
    color: '#14171d',
    fontSize: 24,
    opacity: 1,
    angle: 0,
    strokes: [
      [
        { x: 100, y: 200 },
        { x: 280, y: 260 },
      ],
    ],
    author: 'Studio',
    aspectRatio: 3,
    ...overrides,
  };
}

describe('burnTransform', () => {
  it('identifies interactive vs non-interactive burn layers', () => {
    expect(isInteractiveBurn(sigLayer({ kind: 'signature' }))).toBe(true);
    expect(isInteractiveBurn(sigLayer({ kind: 'stamp' }))).toBe(true);
    expect(isInteractiveBurn(sigLayer({ kind: 'text' }))).toBe(true);
    expect(isInteractiveBurn(sigLayer({ kind: 'watermark' }))).toBe(false);
    expect(isInteractiveBurn(sigLayer({ kind: 'redaction' }))).toBe(false);
  });

  it('translates rect and strokes together and clamps to page box', () => {
    const moved = translateBurnLayer(sigLayer(), { x: 40, y: -50 }, A4);
    expect(moved.rect).toEqual({ x: 140, y: 150, width: 180, height: 60 });
    expect(moved.strokes).toEqual([
      [
        { x: 140, y: 150 },
        { x: 320, y: 210 },
      ],
    ]);

    const clamped = translateBurnLayer(sigLayer(), { x: -500, y: 2000 }, A4);
    expect(clamped.rect.x).toBe(0);
    expect(clamped.rect.y).toBe(842 - 60);
    expect(clamped.strokes[0]![0]!.x).toBe(0);
    expect(clamped.strokes[0]![0]!.y).toBe(842 - 60);
  });

  it('resizes displayed rect with minimum size and aspect-ratio preservation', () => {
    const shrunk = resizeDisplayedRect(
      { x: 100, y: 100, width: 180, height: 60 },
      'se',
      { x: -300, y: 200 },
      { minSize: MIN_BURN_SIZE },
    );
    expect(shrunk.width).toBeGreaterThanOrEqual(MIN_BURN_SIZE);
    expect(shrunk.height).toBeGreaterThanOrEqual(MIN_BURN_SIZE);
    expect(shrunk.x).toBe(100);
    expect(shrunk.y + shrunk.height).toBe(160);

    const locked = resizeDisplayedRect(
      { x: 100, y: 100, width: 180, height: 60 },
      'ne',
      { x: 60, y: 0 },
      { preserveAspect: true, aspectRatio: 3 },
    );
    expect(locked.x).toBe(100);
    expect(locked.y).toBe(100);
    expect(locked.width).toBeCloseTo(240, 4);
    expect(locked.height).toBeCloseTo(80, 4);
  });

  it('scales strokes and typed signature fontSize across rotations', () => {
    const typed = sigLayer({
      strokes: [],
      text: 'A. Signer',
      fontSize: 20,
      aspectRatio: 3,
      rect: { x: 100, y: 200, width: 180, height: 60 },
    });
    const grown = resizeBurnLayer(typed, 'ne', { x: 90, y: 0 }, A4, 0, true);
    expect(grown.rect.width).toBeCloseTo(270, 4);
    expect(grown.rect.height).toBeCloseTo(90, 4);
    expect(grown.fontSize).toBeCloseTo(30, 1);

    const drawn = sigLayer();
    const rotated = resizeBurnLayer(drawn, 'se', { x: 60, y: 0 }, A4, 90, true);
    expect(rotated.strokes[0]![0]).toBeDefined();
    expect(rotated.rect.width).toBeGreaterThan(0);
    expect(rotated.rect.height).toBeGreaterThan(0);
  });

  it('scales the font of a signature layer whose strokes are empty lines, as one without strokes (#154)', () => {
    const typed = sigLayer({
      strokes: [[]],
      text: 'A. Signer',
      fontSize: 20,
      aspectRatio: 3,
      rect: { x: 100, y: 200, width: 180, height: 60 },
    });

    const grown = resizeBurnLayer(typed, 'ne', { x: 90, y: 0 }, A4, 0, true);

    expect(grown.fontSize).toBeCloseTo(30, 1);
  });

  it('scales strokes cleanly even on degenerate zero-width source rects', () => {
    const scaled = scaleStrokesToRect(
      [[{ x: 10, y: 20 }]],
      { x: 10, y: 20, width: 0, height: 0 },
      { x: 50, y: 60, width: 100, height: 40 },
    );
    expect(scaled).toEqual([[{ x: 50, y: 60 }]]);
  });

  it('nudges in displayed space across rotated pages', () => {
    const base = sigLayer({ rect: { x: 100, y: 200, width: 120, height: 40 }, strokes: [] });
    const right0 = nudgeBurnLayer(base, 'right', 10, A4, 0);
    expect(right0.rect.x).toBe(110);
    expect(right0.rect.y).toBe(200);

    // On a 90° CW rotated page, displayed +X corresponds to user +Y.
    const right90 = nudgeBurnLayer(base, 'right', 10, A4, 90);
    expect(right90.rect.x).toBe(100);
    expect(right90.rect.y).toBe(210);
  });

  it('round-trips normalized [0..1] page coordinates across 0/90/180/270 rotations', () => {
    const sample = { x: 119, y: 168.4, width: 178.5, height: 84.2 };
    for (const rotation of [0, 90, 180, 270] as const) {
      const norm = toNormalizedRect(sample, A4, rotation);
      expect(norm.x).toBeGreaterThanOrEqual(0);
      expect(norm.y).toBeGreaterThanOrEqual(0);
      expect(norm.x + norm.width).toBeLessThanOrEqual(1.00001);
      expect(norm.y + norm.height).toBeLessThanOrEqual(1.00001);

      const restored = fromNormalizedRect(norm, A4, rotation);
      expect(restored.x).toBeCloseTo(sample.x, 4);
      expect(restored.y).toBeCloseTo(sample.y, 4);
      expect(restored.width).toBeCloseTo(sample.width, 4);
      expect(restored.height).toBeCloseTo(sample.height, 4);
    }
  });
});
