/**
 * Markup geometry (§3.2, §4.7).
 *
 * Everything here lives in PDF user space: points, origin bottom-left, y up.
 * The functions are pure — they never touch a canvas, a viewport or a PDF.
 */
import type { MarkupKind, Point, Quad, Rect, TextSpan } from './types';

/** A drag shorter than this in both axes is a click, not a markup (§3.2.3).
 * The sheet passes its drag in pixels; `isTrivialRect` applies the number in
 * the units of the rectangle it is given. */
const MIN_DRAG_SIZE = 4;

/** Two baselines closer than this belong to the same text line. */
const MIN_LINE_TOLERANCE = 2;

interface TextLine {
  baseline: number;
  height: number;
  minX: number;
  maxX: number;
}

/**
 * Builds the axis-aligned rectangle spanned by two drag corners.
 */
export function normalizeRect(a: Point, b: Point): Rect {
  return {
    x: Math.min(a.x, b.x),
    y: Math.min(a.y, b.y),
    width: Math.abs(a.x - b.x),
    height: Math.abs(a.y - b.y),
  };
}

/**
 * Reports whether a rectangle is too small to become a markup.
 */
export function isTrivialRect(rect: Rect, threshold = MIN_DRAG_SIZE): boolean {
  return rect.width < threshold && rect.height < threshold;
}

/**
 * Converts a rectangle into the quad that covers it.
 */
export function rectToQuad(rect: Rect): Quad {
  return { x1: rect.x, y1: rect.y, x2: rect.x + rect.width, y2: rect.y + rect.height };
}

/**
 * Returns the bounding rectangle of the quads, or `null` when there are none.
 */
export function quadsToRect(quads: readonly Quad[]): Rect | null {
  if (quads.length === 0) return null;

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  for (const quad of quads) {
    minX = Math.min(minX, quad.x1, quad.x2);
    maxX = Math.max(maxX, quad.x1, quad.x2);
    minY = Math.min(minY, quad.y1, quad.y2);
    maxY = Math.max(maxY, quad.y1, quad.y2);
  }

  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
}

/**
 * Computes one quad per text line that the selection rectangle crosses.
 *
 * Spans are grouped into lines by their baseline; a line contributes the
 * horizontal part that lies inside the rectangle and the full vertical extent
 * of the line. The quads are ordered top-to-bottom, then left-to-right.
 */
export function buildLineQuads(spans: readonly TextSpan[], rect: Rect): Quad[] {
  if (spans.length === 0) return [];

  const sorted = [...spans].sort((a, b) => b.y - a.y || a.x - b.x);

  const lines: TextLine[] = [];
  for (const span of sorted) {
    const current = lines[lines.length - 1];
    if (current) {
      const tolerance = Math.max(MIN_LINE_TOLERANCE, Math.max(span.height, current.height) / 2);
      if (Math.abs(span.y - current.baseline) < tolerance) {
        current.height = Math.max(current.height, span.height);
        current.minX = Math.min(current.minX, span.x);
        current.maxX = Math.max(current.maxX, span.x + span.width);
        continue;
      }
    }
    lines.push({
      baseline: span.y,
      height: span.height,
      minX: span.x,
      maxX: span.x + span.width,
    });
  }

  const rectLeft = rect.x;
  const rectRight = rect.x + rect.width;
  const rectBottom = rect.y;
  const rectTop = rect.y + rect.height;

  const quads: Quad[] = [];
  for (const line of lines) {
    const left = Math.max(line.minX, rectLeft);
    const right = Math.min(line.maxX, rectRight);
    if (left >= right) continue;

    const lineBottom = line.baseline + line.height;
    if (line.baseline > rectTop || lineBottom < rectBottom) continue;

    quads.push({ x1: left, y1: line.baseline, x2: right, y2: lineBottom });
  }

  quads.sort((a, b) => b.y1 - a.y1 || a.x1 - b.x1);
  return quads;
}

/**
 * Downgrades a markup that needs line geometry but has none.
 *
 * A page without a text layer yields no quads; an underline or a strikeout
 * cannot be drawn then and is stored as a highlight instead (§3.2).
 */
export function resolveMarkupKind(kind: MarkupKind, quads: readonly Quad[]): MarkupKind {
  if (quads.length === 0 && (kind === 'underline' || kind === 'strikeout')) return 'highlight';
  return kind;
}
