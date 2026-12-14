/**
 * The types of the picture module.
 *
 * The proof runs under plain Node, so its modules are JavaScript. The suite
 * proves them, and TypeScript needs to know what they offer.
 */

/** The picture of the browser: its size and its pixels, three bytes each. */
export interface Picture {
  width: number;
  height: number;
  channels: number;
  pixels: Buffer;
}

/** The difference of a colour, of 255, that the eye cannot tell. */
export const VISIBLE: number;

/**
 * Reads a picture of the browser: 8 bits per colour, no interlacing.
 */
export function readPicture(bytes: Buffer): Picture;

/** The pixels in which two pictures differ so far that the eye can tell. */
export function differingPixels(one: Picture, two: Picture): number;

/** The pixels in which two pictures differ so far that the eye can tell. */
export function visibleDifferences(before: Buffer, after: Buffer): number;
