/**
 * Pure vector drawing markup models and geometry helpers (Wave P4).
 *
 * Coordinates live in PDF user space (points, origin bottom-left, y pointing up)
 * so on-screen SVG overlays and exported vector paths agree down to the point.
 */
import type { Point, Rect } from './types';

export const DRAWING_KINDS = ['line', 'arrow', 'ellipse', 'ink'] as const;

export type DrawingKind = (typeof DRAWING_KINDS)[number];

export const DRAWING_STROKE_WIDTHS = [1, 2, 4, 6] as const;

export interface DrawingMark {
  id: string;
  kind: DrawingKind;
  /** First endpoint / drag start in PDF user space. */
  start: Point;
  /** Second endpoint / drag end in PDF user space. */
  end: Point;
  /** Polylines in PDF user space when `kind === 'ink'`. */
  strokes: Point[][];
  color: string;
  strokeWidth: number;
  opacity: number;
}

/** Bounding rectangle enclosing start and end points. */
export function drawingBounds(start: Point, end: Point): Rect {
  const x = Math.min(start.x, end.x);
  const y = Math.min(start.y, end.y);
  return {
    x,
    y,
    width: Math.abs(end.x - start.x),
    height: Math.abs(end.y - start.y),
  };
}

/**
 * Computes two wing tips and tip vertex `[wingA, tip, wingB]` for an arrowhead at `end`.
 */
export function arrowHeadVertices(
  start: Point,
  end: Point,
  strokeWidth: number,
): [Point, Point, Point] | null {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const len = Math.hypot(dx, dy);
  if (len < 2) return null;
  const angle = Math.atan2(dy, dx);
  const headLen = Math.min(Math.max(8, strokeWidth * 4), len * 0.45);
  const spread = Math.PI / 6.5;
  return [
    {
      x: end.x - headLen * Math.cos(angle - spread),
      y: end.y - headLen * Math.sin(angle - spread),
    },
    { x: end.x, y: end.y },
    {
      x: end.x - headLen * Math.cos(angle + spread),
      y: end.y - headLen * Math.sin(angle + spread),
    },
  ];
}

/**
 * Returns the Euclidean segment distance in PDF points.
 */
export function segmentLengthPoints(start: Point, end: Point): number {
  return Math.hypot(end.x - start.x, end.y - start.y);
}
