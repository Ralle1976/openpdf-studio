/**
 * Page frames (§4.3, v0.2).
 *
 * A PDF page has two useful frames:
 *
 * - **user space** — the space the page content is written in: points, origin
 *   at the lower-left corner of the crop box, y pointing up. It never changes.
 * - **displayed space** — the page as a reader shows it, with the page's
 *   rotation applied: origin at the lower-left corner of the rotated sheet, y
 *   pointing up, width and height swapped for 90° and 270°.
 *
 * Everything the user draws happens in displayed space; everything the file
 * format stores happens in user space. These two functions are the only place
 * where the conversion lives, so a round trip cannot drift apart.
 */
import type { Point, Quad, Rect } from './types';

/** The crop box of a page, in user space. */
export interface PageBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * Folds any finite degree angle into the open interval `(-360, 360)` so
 * multiplying by `Math.PI` can never overflow to `Infinity` and turn
 * `Math.cos` / `Math.sin` into `NaN`.
 */
export function foldAngle(degrees: number): number {
  if (!Number.isFinite(degrees)) return Number.NaN;
  const wrapped = degrees % 360;
  return wrapped === 0 ? 0 : wrapped;
}

/**
 * Rotates a vector counter-clockwise around the origin.
 */
export function rotateVector(point: Point, degrees: number): Point {
  const radians = (foldAngle(degrees) * Math.PI) / 180;
  const cos = Math.cos(radians);
  const sin = Math.sin(radians);
  return {
    x: point.x * cos - point.y * sin,
    y: point.x * sin + point.y * cos,
  };
}

/** The size of the sheet as a reader shows it. */
export function displayedSize(box: PageBox, rotation: number): { width: number; height: number } {
  const swapped = rotation === 90 || rotation === 270;
  return {
    width: swapped ? box.height : box.width,
    height: swapped ? box.width : box.height,
  };
}

/**
 * Maps a point of user space into displayed space.
 */
export function userToDisplayed(box: PageBox, rotation: number, point: Point): Point {
  switch (normalizeRotation(rotation)) {
    case 90:
      return { x: point.y - box.y, y: box.x + box.width - point.x };
    case 180:
      return { x: box.x + box.width - point.x, y: box.y + box.height - point.y };
    case 270:
      return { x: box.y + box.height - point.y, y: point.x - box.x };
    default:
      return { x: point.x - box.x, y: point.y - box.y };
  }
}

/**
 * Maps a point of displayed space into user space.
 */
export function displayedToUser(box: PageBox, rotation: number, point: Point): Point {
  switch (normalizeRotation(rotation)) {
    case 90:
      return { x: box.x + box.width - point.y, y: box.y + point.x };
    case 180:
      return { x: box.x + box.width - point.x, y: box.y + box.height - point.y };
    case 270:
      return { x: box.x + point.y, y: box.y + box.height - point.x };
    default:
      return { x: box.x + point.x, y: box.y + point.y };
  }
}

/**
 * The rectangle of a user-space rectangle in displayed space.
 *
 * A rotation by a multiple of 90° keeps the rectangle axis-aligned, so the
 * bounding box is the rectangle itself.
 */
export function displayedRect(box: PageBox, rotation: number, rect: Rect): Rect {
  const corners = [
    { x: rect.x, y: rect.y },
    { x: rect.x + rect.width, y: rect.y },
    { x: rect.x + rect.width, y: rect.y + rect.height },
    { x: rect.x, y: rect.y + rect.height },
  ].map((corner) => userToDisplayed(box, rotation, corner));

  const xs = corners.map((corner) => corner.x);
  const ys = corners.map((corner) => corner.y);
  const minX = Math.min(...xs);
  const minY = Math.min(...ys);

  return {
    x: minX,
    y: minY,
    width: Math.max(...xs) - minX,
    height: Math.max(...ys) - minY,
  };
}

/**
 * The rectangle of a displayed-space rectangle in user space.
 *
 * The counterpart of {@link displayedRect}: it maps a rectangle the reader
 * sees back into the space the file format stores.
 */
export function displayedRectToUser(box: PageBox, rotation: number, rect: Rect): Rect {
  const corners = [
    { x: rect.x, y: rect.y },
    { x: rect.x + rect.width, y: rect.y },
    { x: rect.x + rect.width, y: rect.y + rect.height },
    { x: rect.x, y: rect.y + rect.height },
  ].map((corner) => displayedToUser(box, rotation, corner));

  const xs = corners.map((corner) => corner.x);
  const ys = corners.map((corner) => corner.y);
  const minX = Math.min(...xs);
  const minY = Math.min(...ys);

  return {
    x: minX,
    y: minY,
    width: Math.max(...xs) - minX,
    height: Math.max(...ys) - minY,
  };
}

/**
 * The corner of a rectangle that a reader sees as the top-left one, given the
 * direction the text runs in.
 *
 * `right` is the direction of the text and `up` the direction of its ascenders,
 * both in user space. Both are axis-aligned for a page rotation.
 */
export function topLeftCorner(rect: Rect, right: Point, up: Point): Point {
  const corners = [
    { x: rect.x, y: rect.y },
    { x: rect.x + rect.width, y: rect.y },
    { x: rect.x + rect.width, y: rect.y + rect.height },
    { x: rect.x, y: rect.y + rect.height },
  ];

  let best = corners[0]!;
  let bestScore = Number.POSITIVE_INFINITY;
  for (const corner of corners) {
    // Distance from the left edge along the text direction, minus the height
    // along the ascender direction: the smallest value is the top-left corner.
    const score = corner.x * right.x + corner.y * right.y - (corner.x * up.x + corner.y * up.y);
    if (score < bestScore) {
      bestScore = score;
      best = corner;
    }
  }
  return best;
}

/**
 * A text quad in displayed space.
 */
export function displayedQuad(box: PageBox, rotation: number, quad: Quad): Quad {
  const a = userToDisplayed(box, rotation, { x: quad.x1, y: quad.y1 });
  const b = userToDisplayed(box, rotation, { x: quad.x2, y: quad.y2 });
  return {
    x1: Math.min(a.x, b.x),
    y1: Math.min(a.y, b.y),
    x2: Math.max(a.x, b.x),
    y2: Math.max(a.y, b.y),
  };
}

/** The nearest of the four turns a page can take; a file may name any number. */
export function normalizeRotation(rotation: number): 0 | 90 | 180 | 270 {
  const steps = ((Math.round(rotation / 90) % 4) + 4) % 4;
  return ([0, 90, 180, 270] as const)[steps] ?? 0;
}
