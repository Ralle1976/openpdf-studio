/**
 * How large a canvas may get.
 *
 * A canvas is held in memory as four bytes per pixel, and a browser draws
 * nothing at all once a canvas is larger than it can hold: the page stays
 * blank. A page of the usual sizes is never touched - A4 takes 1190 x 1684
 * of the 16.8 million pixels at the scale of 2 the workbench renders at.
 * Only a page that asks for more than the budget is scaled down.
 */

/**
 * 4096 x 4096 pixels is 64 MiB, and a canvas of that size is drawn by every
 * browser in use. No browser in use accepts a side longer than 32767 pixels;
 * the widest page the format allows (14400 pt) would ask for 28800 of them.
 */
const MAX_PIXELS = 4096 * 4096;
const MAX_SIDE = 32767;

/** The size of a canvas, with the scale that was really used. */
export interface CanvasSize {
  width: number;
  height: number;
  scale: number;
}

/**
 * The canvas a page of `width` x `height` points is drawn on at `scale`.
 *
 * A page that fits gets the size it asks for. A page that does not is drawn
 * with every number scaled down by the same factor, so that it keeps its
 * proportions; the caller stretches it to the frame the page lies in.
 */
export function fitCanvas(width: number, height: number, scale: number): CanvasSize {
  const across = width * scale;
  const down = height * scale;
  // The one factor that brings the page inside both limits, and never above 1.
  const asked = Math.min(
    1,
    MAX_SIDE / across,
    MAX_SIDE / down,
    Math.sqrt(MAX_PIXELS / (across * down)),
  );
  const used = scale * asked;

  return {
    width: pixels(width, used),
    height: pixels(height, used),
    scale: used,
  };
}

/** Whole pixels, and one at least: nothing can be drawn on a canvas without. */
function pixels(points: number, scale: number): number {
  const count = Math.floor(points * scale);
  return count >= 1 ? count : 1;
}
