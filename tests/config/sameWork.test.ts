import { describe, expect, it } from 'vitest';

import type { Picture } from './picture';
import { sameWork } from './sameWork';
import { BACKGROUND, PANEL, TEXT, patch, sheet, withStrokes } from './synthetic';
import type { Rgb } from './synthetic';

/**
 * The background with a surface of the given size in its middle. The sheet
 * has the proportions of a picture of the proof, so that a surface counts
 * against the rule of the surfaces and not against the budget.
 */
function withSurface(width: number, height: number, colour: Rgb = PANEL): Picture {
  const picture = sheet(320, 200);
  patch(picture, (320 - width) / 2, (200 - height) / 2, width, height, colour);
  return picture;
}

describe('the same work, drawn by another machine', () => {
  it('AT-H08 calls a picture of another size another work', () => {
    const verdict = sameWork(sheet(1440, 900), sheet(1439, 900));
    expect(verdict).toEqual({ same: false, reason: 'another size', measured: '1439 × 900', allowed: '1440 × 900' });
  });

  it('AT-H08 calls a surface that shows another colour another work', () => {
    const one = withSurface(40, 16);
    const two = withSurface(40, 16, [47, 52, 63]);
    expect(sameWork(one, two)).toEqual({
      same: false,
      reason: 'a surface shows another colour',
      measured: '532 pixels',
      allowed: '64 pixels',
      at: { x: 141, y: 93 },
    });
  });

  it('AT-H08 lets a surface of sixty-four pixels show another colour, and no more', () => {
    // The page heading of the committed pictures comes out in another
    // typeface on the second machine the gate was calibrated on: the counter
    // of its first letter lies a few pixels further, 22 pixels of surface.
    expect(sameWork(withSurface(10, 10), withSurface(10, 10, [47, 52, 63]))).toEqual({ same: true });
    expect(sameWork(withSurface(11, 11), withSurface(11, 11, [47, 52, 63])).same).toBe(false);
  });

  it('AT-H08 calls a panel that moved four pixels another work', () => {
    const one = sheet(64, 48);
    const two = sheet(64, 48);
    patch(one, 10, 10, 20, 30, PANEL);
    patch(two, 14, 10, 20, 30, PANEL);
    expect(sameWork(one, two)).toEqual({
      same: false,
      reason: 'a surface shows another colour',
      measured: '112 pixels',
      allowed: '64 pixels',
      at: { x: 11, y: 11 },
    });
  });

  it('AT-H08 takes the noise of a rasteriser for the same work', () => {
    // Another machine draws the glyphs a little heavier: every pixel it adds
    // lies next to a stroke, none on an even surface. The whole surface is
    // four units lighter, as a seam of the dialog is between the two machines.
    const one = withStrokes(BACKGROUND);
    const two = withStrokes([24, 27, 33], [110, 113, 118]);
    expect(sameWork(one, two)).toEqual({ same: true });
  });

  it('AT-H08 takes a diagonal stroke for a stroke, whichever way it runs', () => {
    // A line of single pixels from the bottom left to the top right: next to
    // each of its pixels lie the pixels of the line, diagonally. A stroke is
    // no surface, whichever way it runs.
    const one = sheet(320, 200);
    const two = sheet(320, 200);
    for (let step = 0; step < 80; step++) patch(two, 40 + step, 159 - step, 1, 1, TEXT);
    expect(sameWork(one, two)).toEqual({ same: true });
  });

  it('AT-H08 calls pictures that differ all over another work', () => {
    // Stripes of one pixel: no pixel of them is an even surface, so the rule
    // of the surfaces sees nothing, and the budget speaks.
    const one = sheet(64, 48);
    const two = sheet(64, 48);
    for (let x = 0; x < 64; x++) {
      patch(one, x, 0, 1, 48, x % 2 === 0 ? BACKGROUND : [60, 64, 72]);
      patch(two, x, 0, 1, 48, x % 2 === 0 ? [60, 64, 72] : BACKGROUND);
    }
    expect(sameWork(one, two)).toEqual({
      same: false,
      reason: 'the pictures differ all over',
      measured: '100.00 % of the pixels',
      allowed: '10 %',
    });
  });

  it('AT-H08 calls a picture that differs below what the eye tells the same work', () => {
    expect(sameWork(sheet(64, 48), sheet(64, 48, [24, 27, 33]))).toEqual({ same: true });
  });
});
