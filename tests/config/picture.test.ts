import { describe, expect, it } from 'vitest';

import { differingPixels } from './picture';
import type { Picture } from './picture';

/**
 * A picture of a given size, filled with one colour.
 */
function flat(width: number, height: number, rgb: [number, number, number]): Picture {
  const pixels = Buffer.alloc(width * height * 3);
  for (let i = 0; i < pixels.length; i += 3) {
    pixels[i] = rgb[0];
    pixels[i + 1] = rgb[1];
    pixels[i + 2] = rgb[2];
  }
  return { width, height, channels: 3, pixels };
}

describe('the comparison of two pictures', () => {
  it('AT-H08 calls a rounding of a border no difference', () => {
    // The tile boundary of the browser rounds the antialiasing of an edge a
    // little differently from one run to the next: one or two units of a
    // colour, on a handful of pixels.
    const before = flat(2, 2, [35, 40, 50]);
    const after = flat(2, 2, [34, 39, 48]);
    expect(differingPixels(before, after)).toBe(0);
  });

  it('AT-H08 calls a changed colour a difference', () => {
    const before = flat(2, 2, [35, 40, 50]);
    const after = flat(2, 2, [34, 39, 200]);
    expect(differingPixels(before, after)).toBe(4);
  });

  it('AT-H08 calls a moved panel a difference', () => {
    // A panel that stands somewhere else changes many pixels at once.
    const before = flat(4, 4, [0, 0, 0]);
    const after = flat(4, 4, [0, 0, 0]);
    after.pixels.fill(255, 0, 24);
    expect(differingPixels(before, after)).toBe(8);
  });

  it('AT-H08 calls a picture of another size a difference', () => {
    const before = flat(2, 2, [0, 0, 0]);
    const after = flat(4, 4, [0, 0, 0]);
    expect(differingPixels(before, after)).toBe(16);
  });
});
