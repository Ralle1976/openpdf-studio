/**
 * Burned-in ink (§4.8, v0.2).
 *
 * A burn layer is ink that becomes part of the page: a note, a stamp, a
 * watermark, a signature or a redaction box. Unlike an annotation it cannot be
 * switched off in a reader, so the geometry has to be exact.
 *
 * The layer keeps its placement in PDF user space and the direction of its text
 * as an angle in the same space. A page that is rotated afterwards carries its
 * ink with it, the way ink on paper behaves.
 */
import { rotateVector, topLeftCorner } from './frame';
import type { PageBox } from './frame';
import type { BurnKind, BurnLayer, Point, Rect } from './types';

/** The angle a watermark runs at, in displayed space. */
export const WATERMARK_ANGLE = 45;

/** The descent of the standard fonts, as a part of the font size. */
const DESCENT = 0.25;

/**
 * The distance between two baselines, in points.
 */
export function lineHeight(fontSize: number): number {
  return fontSize * 1.2;
}

/**
 * The height of the capital letters above the baseline, in points.
 */
export function ascent(fontSize: number): number {
  return fontSize * 0.75;
}

/**
 * The lines of a text block.
 */
export function burnLines(text: string): string[] {
  return text.split(/\r?\n/);
}

/**
 * The direction of a text in user space, given its angle.
 */
export function textDirection(angle: number): Point {
  return rotateVector({ x: 1, y: 0 }, angle);
}

/**
 * The direction of the ascenders of a text in user space.
 */
export function textUp(angle: number): Point {
  return rotateVector({ x: 0, y: 1 }, angle);
}

/**
 * The baseline of the first line of a text that starts at the top-left corner
 * of a rectangle.
 */
export function textAnchor(rect: Rect, angle: number, fontSize: number): Point {
  const right = textDirection(angle);
  const up = textUp(angle);
  const corner = topLeftCorner(rect, right, up);
  return { x: corner.x - up.x * ascent(fontSize), y: corner.y - up.y * ascent(fontSize) };
}

/**
 * The baseline of a text that sits in the middle of a rectangle.
 *
 * The rectangle and the angle live in the same space, so the result can be
 * used in user space and in displayed space alike.
 */
export function centredBaseline(
  rect: Rect,
  angle: number,
  width: number,
  fontSize: number,
  lines = 1,
): Point {
  const direction = textDirection(angle);
  const up = textUp(angle);
  const offset = (ascent(fontSize) - (lines - 1) * lineHeight(fontSize) - DESCENT * fontSize) / 2;

  return {
    x: rect.x + rect.width / 2 - (width / 2) * direction.x - offset * up.x,
    y: rect.y + rect.height / 2 - (width / 2) * direction.y - offset * up.y,
  };
}

/**
 * The bounding rectangle of a set of strokes.
 */
export function strokeBounds(strokes: readonly Point[][]): Rect {
  const points = strokes.flat();
  if (points.length === 0) return { x: 0, y: 0, width: 0, height: 0 };

  const xs = points.map((point) => point.x);
  const ys = points.map((point) => point.y);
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
 * Whether a set of strokes draws anything at all.
 *
 * A stroke counts only when it carries a point. A record can come with strokes
 * that are empty lines (`[[]]`), and those draw nothing — not on the sheet and
 * not in a file — so every place that asks whether a layer has ink asks here.
 */
export function strokesCarryInk(strokes: readonly Point[][]): boolean {
  return strokes.some((stroke) => stroke.length > 0);
}

export interface BurnDraft {
  kind: BurnKind;
  /** The crop box of the page, in user space. */
  box: PageBox;
  /** The rotation of the page when the layer was placed. */
  rotation: number;
  /** The rectangle the user dragged, in user space. */
  rect: Rect;
  text: string;
  subline?: string;
  color: string;
  fontSize: number;
  opacity: number;
  /** Angle of a watermark in displayed space. */
  angle?: number;
  /** Handwritten strokes in user space. */
  strokes?: Point[][];
  author?: string;
}

/**
 * Builds a burn layer from a drag.
 *
 * A watermark covers the whole sheet, so it ignores the rectangle and takes
 * the page box instead.
 */
export function createBurnLayer(id: string, draft: BurnDraft): BurnLayer {
  const angle = normalizeAngle(
    draft.kind === 'watermark' ? draft.rotation + (draft.angle ?? WATERMARK_ANGLE) : draft.rotation,
  );

  const rect =
    draft.kind === 'watermark'
      ? { x: draft.box.x, y: draft.box.y, width: draft.box.width, height: draft.box.height }
      : draft.rect;

  return {
    id,
    kind: draft.kind,
    pageId: '',
    rect,
    text: draft.text,
    ...(draft.subline !== undefined ? { subline: draft.subline } : {}),
    color: draft.color,
    fontSize: draft.fontSize,
    opacity: draft.opacity,
    angle,
    strokes: draft.strokes ?? [],
    author: draft.author ?? 'Studio',
  };
}

function normalizeAngle(angle: number): number {
  return ((Math.round(angle) % 360) + 360) % 360;
}
