import type { PageViewport } from 'pdfjs-dist';

import { displayedToUser } from '../core/frame';
import type { PageBox } from '../core/frame';
import type { Point, Rect } from '../core/types';

/**
 * Maps a point of the user space into the space of the viewport.
 *
 * Without a viewport the point stays where it is — the overlay then draws the
 * page as it was laid out on the screen.
 */
export function toViewport(viewport: PageViewport | null, point: Point): Point {
  if (!viewport) return point;
  const [x = 0, y = 0] = viewport.convertToViewportPoint(point.x, point.y);
  return { x, y };
}

/**
 * The points of a polygon, as the attribute of an svg polygon.
 */
export function polygon(points: readonly Point[]): string {
  return points.map((point) => `${point.x.toFixed(2)},${point.y.toFixed(2)}`).join(' ');
}

/**
 * The four corners of a rectangle, clockwise from the top left.
 */
export function corners(rect: Rect): Point[] {
  return [
    { x: rect.x, y: rect.y },
    { x: rect.x + rect.width, y: rect.y },
    { x: rect.x + rect.width, y: rect.y + rect.height },
    { x: rect.x, y: rect.y + rect.height },
  ];
}

/**
 * A rectangle of the user space as the points of a polygon.
 */
export function userPolygon(viewport: PageViewport | null, rect: Rect): string {
  return polygon(corners(rect).map((corner) => toViewport(viewport, corner)));
}

/**
 * A rectangle of the displayed space as the points of a polygon.
 */
export function displayedPolygon(
  viewport: PageViewport | null,
  box: PageBox,
  rotation: number,
  rect: Rect,
): string {
  return polygon(corners(rect).map((corner) => toViewport(viewport, displayedToUser(box, rotation, corner))));
}

/** A number of the matrix, cut to the digits an svg attribute needs. */
function fixed(value: number): string {
  return String(Number(value.toFixed(4)));
}

/**
 * The transform that carries a rectangle of the user space onto the page as it
 * stands.
 *
 * The text of a typed value is drawn in the box of its widget, in the
 * coordinates of the box — from its own left edge to its own right edge. This
 * matrix puts that box where the page shows it, with the turn and the scale of
 * the page on it, so a value stands in its box on a turned page too.
 */
export function userMatrix(viewport: PageViewport | null, rect: Rect): string {
  if (rect.width <= 0 || rect.height <= 0) return 'matrix(1 0 0 1 0 0)';
  const origin = toViewport(viewport, { x: rect.x, y: rect.y });
  const along = toViewport(viewport, { x: rect.x + rect.width, y: rect.y });
  const up = toViewport(viewport, { x: rect.x, y: rect.y + rect.height });
  const a = (along.x - origin.x) / rect.width;
  const b = (along.y - origin.y) / rect.width;
  const c = (up.x - origin.x) / rect.height;
  const d = (up.y - origin.y) / rect.height;
  return `matrix(${fixed(a)} ${fixed(b)} ${fixed(c)} ${fixed(d)} ${fixed(origin.x)} ${fixed(origin.y)})`;
}

/**
 * The CSS pixel box (`left`, `top`, `width`, `height`) of a user-space
 * rectangle on the rendered page sheet.
 */
export function viewportBox(
  viewport: PageViewport | null,
  rect: Rect,
): { left: number; top: number; width: number; height: number } {
  const a = toViewport(viewport, { x: rect.x, y: rect.y });
  const b = toViewport(viewport, { x: rect.x + rect.width, y: rect.y + rect.height });
  return {
    left: Math.min(a.x, b.x),
    top: Math.min(a.y, b.y),
    width: Math.abs(b.x - a.x),
    height: Math.abs(b.y - a.y),
  };
}

