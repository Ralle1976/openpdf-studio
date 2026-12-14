/**
 * tests/config/synthetic.ts — small pictures made up for the tests of the
 * comparison: a sheet of one colour, a rectangle painted into it, and a row
 * of strokes that stands in for text.
 */
import type { Picture } from './picture';

export type Rgb = [number, number, number];

export const BACKGROUND: Rgb = [20, 23, 29];
export const PANEL: Rgb = [35, 40, 51];
export const TEXT: Rgb = [201, 204, 209];

/**
 * A picture of a given size, filled with one colour.
 */
export function sheet(width: number, height: number, colour: Rgb = BACKGROUND): Picture {
  const pixels = Buffer.alloc(width * height * 3);
  for (let i = 0; i < pixels.length; i += 3) pixels.set(colour, i);
  return { width, height, channels: 3, pixels };
}

/**
 * Fills a rectangle of a picture with one colour.
 */
export function patch(picture: Picture, x: number, y: number, width: number, height: number, colour: Rgb): void {
  for (let row = y; row < y + height; row++) {
    for (let column = x; column < x + width; column++) {
      picture.pixels.set(colour, (row * picture.width + column) * picture.channels);
    }
  }
}

/**
 * The background with a row of strokes: text, reduced to what a rasteriser
 * does to it. The optional fringe is the pixel a heavier rasteriser adds next
 * to each stroke.
 */
export function withStrokes(background: Rgb, fringe?: Rgb): Picture {
  const picture = sheet(64, 48, background);
  for (let x = 8; x < 56; x += 6) {
    patch(picture, x, 12, 1, 24, TEXT);
    if (fringe) patch(picture, x + 1, 12, 1, 24, fringe);
  }
  return picture;
}
