/**
 * Zoom model (§5).
 *
 * The workbench zooms between 25 % and 400 % in 12.5 % steps. Two viewport
 * fit modes sit beside the fixed percentages: `fit-width` and `fit-page`.
 */

/** Smallest zoom level the canvas offers, in percent. */
export const ZOOM_MIN = 25;
/** Largest zoom level the canvas offers, in percent. */
export const ZOOM_MAX = 400;
/** Distance between two zoom levels, in percent. */
export const ZOOM_STEP = 12.5;

/**
 * Clamps a zoom percentage into the offered range.
 */
export function clampZoom(percent: number): number {
  if (!Number.isFinite(percent)) return ZOOM_MIN;
  return Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, percent));
}

/**
 * The next zoom level in one direction.
 *
 * The result stays inside the range, so stepping at the edge returns the edge.
 */
export function stepZoom(percent: number, direction: 1 | -1): number {
  const stepped = percent + direction * ZOOM_STEP;
  // Two decimals keep 12.5 % steps exact without floating point dust.
  return clampZoom(Math.round(stepped * 100) / 100);
}

/**
 * The zoom percentage that fits a page of `pageWidth` points into `available`
 * pixels, honouring the device pixel ratio.
 */
export function fitZoom(
  pageWidth: number,
  pageHeight: number,
  availableWidth: number,
  availableHeight: number,
  mode: 'fit-width' | 'fit-page',
): number {
  if (pageWidth <= 0 || pageHeight <= 0) return 100;
  const widthFactor = availableWidth / pageWidth;
  const heightFactor = availableHeight / pageHeight;
  const factor = mode === 'fit-width' ? widthFactor : Math.min(widthFactor, heightFactor);
  return clampZoom(Math.round(factor * 1000) / 10);
}
