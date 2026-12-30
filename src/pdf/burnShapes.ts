/**
 * The shapes of the ink.
 *
 * A burned layer is drawn with three kinds of mark: the words of a text, the
 * frame of a stamp, the box of a redaction and the strokes of a signature.
 * The words are drawn where the text of the layer says; the shapes are drawn
 * here, out of the points they stand on.
 */
import { rgb } from '@cantoo/pdf-lib';
import type { PDFPage } from '@cantoo/pdf-lib';

import { parseHexColor } from '../core/color';
import type { Point, Rect } from '../core/types';

function isFinitePoint(point: Point): boolean {
  return Number.isFinite(point.x) && Number.isFinite(point.y);
}

/**
 * Draws the strokes of a handwritten signature.
 *
 * The strokes are in the user space of the page; the path syntax of SVG
 * counts the y axis downwards, so the y of every point is turned.
 */
export function drawStrokes(
  page: PDFPage,
  strokes: readonly Point[][],
  fromUser: (point: Point) => Point,
  color: string,
): void {
  const path = strokes
    .map((stroke) => {
      const mapped = stroke.map(fromUser);
      if (!mapped.every(isFinitePoint)) return '';
      return mapped
        .map((drawn, index) => `${index === 0 ? 'M' : 'L'} ${drawn.x.toFixed(3)} ${(-drawn.y).toFixed(3)}`)
        .join(' ');
    })
    .filter((segment) => segment.length > 0)
    .join(' ');

  if (path.length === 0) return;

  page.drawSvgPath(path, {
    x: 0,
    y: 0,
    borderColor: rgb(...parseHexColor(color)),
    borderWidth: 1.4,
    borderLineCap: 1,
  });
}

/**
 * Draws a closed polygon.
 *
 * A polygon of fewer than three points, or with any non-finite coordinate, is
 * not a shape and is left out.
 */
export function drawPolygon(
  page: PDFPage,
  points: readonly Point[],
  style: { fill?: [number, number, number]; stroke?: [number, number, number]; lineWidth?: number },
): void {
  if (points.length < 3 || !points.every(isFinitePoint)) return;

  const path = `${points
    .map((point, index) => `${index === 0 ? 'M' : 'L'} ${point.x.toFixed(3)} ${(-point.y).toFixed(3)}`)
    .join(' ')} Z`;

  page.drawSvgPath(path, {
    x: 0,
    y: 0,
    color: style.fill ? rgb(...style.fill) : undefined,
    borderColor: style.stroke ? rgb(...style.stroke) : undefined,
    borderWidth: style.stroke ? (style.lineWidth ?? 1) : undefined,
  });
}

/**
 * The corners of a rectangle, counter-clockwise from the lower-left one.
 */
export function corners(rect: Rect): Point[] {
  return [
    { x: rect.x, y: rect.y },
    { x: rect.x + rect.width, y: rect.y },
    { x: rect.x + rect.width, y: rect.y + rect.height },
    { x: rect.x, y: rect.y + rect.height },
  ];
}
