import { describe, expect, it } from 'vitest';

import {
  ascent,
  burnLines,
  centredBaseline,
  createBurnLayer,
  lineHeight,
  strokeBounds,
  textAnchor,
  textDirection,
  textUp,
} from '../../src/core/burn';
import type { PageBox } from '../../src/core/frame';

const A4: PageBox = { x: 0, y: 0, width: 595, height: 842 };

describe('burned ink', () => {
  it('AT-B01 splits a text into its lines', () => {
    expect(burnLines('one\ntwo')).toEqual(['one', 'two']);
  });

  it('measures the height of a line and the cap height', () => {
    expect(lineHeight(12)).toBeCloseTo(14.4, 6);
    expect(ascent(12)).toBeCloseTo(9, 6);
  });

  it('AT-B01 places the first line of a text at the top-left of its box', () => {
    const rect = { x: 72, y: 700, width: 200, height: 40 };
    const anchor = textAnchor(rect, 0, 12);
    expect(anchor.x).toBeCloseTo(72, 6);
    expect(anchor.y).toBeCloseTo(700 + 40 - ascent(12), 6);
  });

  it('AT-B02 turns the text with the page it was placed on', () => {
    const rect = { x: 72, y: 700, width: 200, height: 40 };
    const anchor = textAnchor(rect, 90, 12);
    // On a page that is turned, the text runs upwards in user space and starts
    // at the corner the reader sees in the top-left.
    expect(anchor.x).toBeCloseTo(72 + ascent(12), 6);
    expect(anchor.y).toBeCloseTo(700, 6);
  });

  it('centres a text in a rectangle', () => {
    const rect = { x: 0, y: 0, width: 200, height: 100 };
    const anchor = centredBaseline(rect, 0, 60, 12);
    expect(anchor.x).toBeCloseTo(70, 6);
    expect(anchor.y).toBeCloseTo(50 - (ascent(12) - 0.25 * 12) / 2, 6);
  });

  it('knows the direction of a text', () => {
    expect(textDirection(0)).toEqual({ x: 1, y: 0 });
    expect(textUp(0)).toEqual({ x: 0, y: 1 });
  });

  it('measures the box of a drawn signature', () => {
    const bounds = strokeBounds([
      [
        { x: 10, y: 20 },
        { x: 40, y: 50 },
      ],
    ]);
    expect(bounds).toEqual({ x: 10, y: 20, width: 30, height: 30 });
  });

  it('builds a text layer with the direction of the page', () => {
    const layer = createBurnLayer('burn-1', {
      kind: 'text',
      box: A4,
      rotation: 90,
      rect: { x: 72, y: 700, width: 200, height: 40 },
      text: 'Approved',
      color: '#1b1f27',
      fontSize: 12,
      opacity: 1,
    });

    expect(layer.kind).toBe('text');
    expect(layer.angle).toBe(90);
    expect(layer.text).toBe('Approved');
  });

  it('AT-B08 lets a watermark cover the whole sheet', () => {
    const layer = createBurnLayer('burn-2', {
      kind: 'watermark',
      box: A4,
      rotation: 0,
      rect: { x: 0, y: 0, width: 10, height: 10 },
      text: 'CONFIDENTIAL',
      color: '#1b1f27',
      fontSize: 36,
      opacity: 0.35,
    });

    expect(layer.rect).toEqual({ x: 0, y: 0, width: 595, height: 842 });
    expect(layer.angle).toBe(45);
  });
});
