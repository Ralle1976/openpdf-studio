/**
 * Cropping a page (§4.24).
 *
 * A crop is a *view* of the page, not a cut: the written file carries a
 * smaller crop box, and what lies outside it stays in the file. A redaction
 * is what takes content out of a file. The box is stored in PDF user space,
 * so it survives a rotation and a duplicate of the page.
 *
 * The workbench draws the drag of the hand on the sheet a reader sees, so the
 * free edge of a page is the crop box of the source and nothing else.
 */
import type { PageBox } from './frame';
import type { Rect } from './types';

/** The smallest crop a hand can draw; a smaller box is a click, not a crop. */
export const MIN_CROP_POINTS = 12;

/**
 * How close to the whole sheet a crop has to stand to count as none.
 *
 * A drag that ends a fraction of a point inside every edge would mark the page
 * as cropped without changing what a reader sees.
 */
const FULL_BOX_TOLERANCE = 1;

/** The part of `rect` that lies inside `box`, or null when nothing does. */
export function intersectRect(rect: Rect, box: PageBox): Rect | null {
  const values = [rect.x, rect.y, rect.width, rect.height];
  if (values.some((value) => !Number.isFinite(value))) return null;
  if (rect.width <= 0 || rect.height <= 0) return null;

  const x = Math.max(rect.x, box.x);
  const y = Math.max(rect.y, box.y);
  const right = Math.min(rect.x + rect.width, box.x + box.width);
  const top = Math.min(rect.y + rect.height, box.y + box.height);
  if (right <= x || top <= y) return null;

  return { x, y, width: right - x, height: top - y };
}

/**
 * The crop a page keeps of a rectangle a hand drew on it.
 *
 * Null when the box is no crop: too small, outside the sheet, or so close to
 * the whole sheet that a reader would see no difference. A box that reaches
 * past an edge of the sheet is clamped to it, the way the reader clips it.
 */
export function clampCrop(rect: Rect, box: PageBox): Rect | null {
  const inside = intersectRect(rect, box);
  if (!inside) return null;
  if (inside.width < MIN_CROP_POINTS || inside.height < MIN_CROP_POINTS) return null;

  const coversSheet =
    inside.x <= box.x + FULL_BOX_TOLERANCE &&
    inside.y <= box.y + FULL_BOX_TOLERANCE &&
    inside.x + inside.width >= box.x + box.width - FULL_BOX_TOLERANCE &&
    inside.y + inside.height >= box.y + box.height - FULL_BOX_TOLERANCE;
  return coversSheet ? null : inside;
}
