/**
 * The watermark of the export (§4.16, v0.4).
 *
 * A watermark is text that runs across the sheet of a page: a word, a name, a
 * date. Unlike the watermark a user drags onto a single page (§4.8), this one
 * belongs to the export and can cover a whole document, only the even pages
 * or only a range of them.
 *
 * The rules live here without a PDF engine: how the configuration is bounded
 * and which pages of an export carry the mark.
 */
import { parseRange } from './range';

/** Which pages of an export can carry the watermark. */
export const WATERMARK_SCOPES = ['all', 'range', 'even', 'odd'] as const;

export type WatermarkScope = (typeof WATERMARK_SCOPES)[number];

/** How the watermark reads and where it sits. */
export interface WatermarkConfig {
  /** The text of the mark. */
  text: string;
  /** The size of the text, in points. */
  fontSize: number;
  /** 0..1 */
  opacity: number;
  /** The angle of the text on the sheet, in degrees counter-clockwise. */
  angle: number;
  /** `#rrggbb`. */
  color: string;
  /** Which pages carry the mark. */
  scope: WatermarkScope;
  /** The pages of the `range` scope, as a range expression. */
  range: string;
}

/** The smallest and the largest text size, in points. */
export const WATERMARK_MIN_SIZE = 8;
export const WATERMARK_MAX_SIZE = 200;

/** The configuration a fresh session starts with. */
export const DEFAULT_WATERMARK: WatermarkConfig = {
  text: 'CONFIDENTIAL',
  fontSize: 48,
  opacity: 0.18,
  angle: -45,
  color: '#1b1f27',
  scope: 'all',
  range: 'all',
};

/**
 * A configuration whose numbers sit inside their bounds.
 *
 * An angle of `-45` and one of `315` describe the same line, so the angle is
 * folded into the range `-180 … 180`.
 */
export function normalizeWatermark(config: WatermarkConfig): WatermarkConfig {
  return {
    ...config,
    fontSize: clamp(config.fontSize, WATERMARK_MIN_SIZE, WATERMARK_MAX_SIZE),
    // The opacity moves in hundredths, so the field that shows it stays valid.
    opacity: clamp(Math.round(config.opacity * 100) / 100, 0, 1),
    angle: normalizeAngle(config.angle),
    range: config.range.trim(),
  };
}

/**
 * The pages of an export that carry the watermark, 1-based and ascending.
 *
 * The numbers are the pages of the *export*, so the even scope picks the
 * second, the fourth and the sixth page of the file that is written — not the
 * second page of the source it was cut from.
 */
export function watermarkPages(config: WatermarkConfig, pageCount: number): number[] {
  const wanted =
    config.scope === 'range' ? new Set(parseRange(config.range, pageCount).pages) : null;

  const pages: number[] = [];
  for (let page = 1; page <= pageCount; page += 1) {
    if (wanted ? wanted.has(page) : carriesScope(config.scope, page)) pages.push(page);
  }
  return pages;
}

/**
 * The scope names a page without looking at the expression.
 */
function carriesScope(scope: WatermarkScope, page: number): boolean {
  switch (scope) {
    case 'even':
      return page % 2 === 0;
    case 'odd':
      return page % 2 === 1;
    default:
      return true;
  }
}

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

function normalizeAngle(angle: number): number {
  if (!Number.isFinite(angle)) return DEFAULT_WATERMARK.angle;
  return ((((angle + 180) % 360) + 360) % 360) - 180;
}
