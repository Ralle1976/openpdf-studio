/**
 * The parsers a record of kept work is read with (§2.13).
 *
 * A record is plain data that came out of a browser slot or a session file, so
 * nothing in it is trusted: every field is read on its own, a value of a shape
 * the studio does not know is refused, and a property no parser declares is
 * dropped at the boundary. The shapes of the record itself live in keptRecord.
 */
import type { Point, Quad, Rect } from './types';

type Shape = Record<string, unknown>;

export type ParseResult<T> = { ok: true; value: T } | { ok: false };
export type Parser<T> = (value: unknown) => ParseResult<T>;

export const FAIL: ParseResult<never> = { ok: false };
export const ok = <T>(value: T): ParseResult<T> => ({ ok: true, value });

/** Boundary length caps for strings inside an imported or kept record. */
export const MAX_DOCUMENT_NAME_LENGTH = 255;
export const MAX_KEY_LENGTH = 256;
export const MAX_FIELD_NAME_LENGTH = 4096;
export const MAX_TEXT_LENGTH = 65_536;
export const MAX_SVG_PATH_LENGTH = 500_000;
export const MAX_IMAGE_DATA_URL_LENGTH = 5_000_000;

/** Boundary count caps for the strokes of a layer inside an imported or kept record. */
export const MAX_STROKES = 1_000;
export const MAX_STROKE_POINTS = 20_000;

/**
 * Boundary count caps for the lists of a record. A list is read by its length
 * before one entry of it is parsed, and a list past its cap refuses the
 * record whole: the documents of a session, the pages of a document, every
 * list of a page, the bookmarks of a document and the options of a field.
 */
export const MAX_DOCUMENTS = 1_000;
export const MAX_PAGES = 100_000;
export const MAX_PAGE_ENTRIES = 10_000;
export const MAX_OUTLINE_ENTRIES = 10_000;
export const MAX_FIELD_OPTIONS = 1_000;

/** How many entries the lists of one record may hold between them; the record is refused where the budget ends. */
export const MAX_RECORD_ENTRIES = 1_000_000;
let counted = 0;

/** Starts the budget of a record over. */
export function startRecord(): void {
  counted = 0;
}

/** Counts a list against the budget of the record; true where it is past its cap or the record past its budget. */
export function overBudget(length: number, max = Number.MAX_SAFE_INTEGER): boolean {
  counted += length;
  return length > max || counted > MAX_RECORD_ENTRIES;
}

/**
 * Boundary numeric caps for geometry and typography in an imported or kept record.
 *
 * PDF user space caps real sheets far below `1_000_000` pt; staying within these
 * bounds guarantees that sums, products and rotations never overflow IEEE-754
 * double into `Infinity` or `NaN` inside the PDF engine.
 */
export const MAX_COORDINATE = 1_000_000;
export const MAX_FONT_SIZE = 1_000;
export const MAX_STROKE_WIDTH = 1_000;
export const MAX_ANGLE_DEGREES = 360;

export const CONTROL_CHARS = /[\u0000-\u001f\u007f]/;

/** The raster types a signature of the vault and of a kept layer may carry. */
export const RASTER_IMAGE_DATA_URL = /^data:image\/(?:png|jpe?g|webp|gif|bmp|avif);/i;

/** Of those, the types the export can embed. */
export const EMBEDDABLE_IMAGE_DATA_URL = /^data:image\/(?:png|jpe?g);/i;

export const shape = (value: unknown): value is Shape =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/**
 * Reads only the declared own fields of a shape into a fresh object, dropping
 * unknown properties and refusing when any declared field fails its parser.
 */
export function read<T extends Record<string, Parser<unknown>>>(
  value: unknown,
  fields: T,
): { [K in keyof T]: T[K] extends Parser<infer R> ? R : never } | null {
  if (!shape(value)) return null;
  const out: Record<string, unknown> = {};
  for (const [key, parse] of Object.entries(fields)) {
    const raw = Object.prototype.hasOwnProperty.call(value, key) ? value[key] : undefined;
    const parsed = parse(raw);
    if (!parsed.ok) return null;
    if (parsed.value !== undefined) out[key] = parsed.value;
  }
  return out as { [K in keyof T]: T[K] extends Parser<infer R> ? R : never };
}

/**
 * A text of the work, typed or read from a file: one past `maxLength` is read
 * as empty, so it costs the text and never the record it stands in.
 */
export const freeText =
  (maxLength: number): Parser<string> =>
  (value) => {
    if (typeof value !== 'string') return FAIL;
    return ok(value.length <= maxLength ? value : '');
  };

export const boundedText =
  (maxLength: number): Parser<string> =>
  (value) =>
    typeof value === 'string' && value.length > 0 && value.length <= maxLength ? ok(value) : FAIL;

export const keyText: Parser<string> = (value) =>
  typeof value === 'string' &&
  value.length > 0 &&
  value.length <= MAX_KEY_LENGTH &&
  !CONTROL_CHARS.test(value)
    ? ok(value)
    : FAIL;

export const number: Parser<number> = (value) =>
  typeof value === 'number' && Number.isFinite(value) ? ok(value) : FAIL;

/** A whole number that is not negative. */
export const count: Parser<number> = (value) =>
  typeof value === 'number' && Number.isFinite(value) && Number.isInteger(value) && value >= 0
    ? ok(value)
    : FAIL;

export const flag: Parser<boolean> = (value) => (typeof value === 'boolean' ? ok(value) : FAIL);

/** A number that is neither zero nor negative. */
export const positiveNumber: Parser<number> = (value) =>
  typeof value === 'number' && Number.isFinite(value) && value > 0 ? ok(value) : FAIL;

/** A finite number inside the closed interval `[min, max]`. */
export const boundedNumber =
  (min: number, max: number): Parser<number> =>
  (value) =>
    typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max
      ? ok(value)
      : FAIL;

/** A positive finite number not exceeding `max`. */
export const positiveBounded =
  (max: number): Parser<number> =>
  (value) =>
    typeof value === 'number' && Number.isFinite(value) && value > 0 && value <= max
      ? ok(value)
      : FAIL;

/** A number inside the closed interval from 0 to 1. */
export const unitInterval: Parser<number> = boundedNumber(0, 1);

/** A coordinate or dimension in PDF user space that cannot overflow sums. */
export const coordinate: Parser<number> = boundedNumber(-MAX_COORDINATE, MAX_COORDINATE);

/** A rotation angle in degrees that cannot overflow degree-to-radian conversion. */
export const angleDegrees: Parser<number> = boundedNumber(-MAX_ANGLE_DEGREES, MAX_ANGLE_DEGREES);

/** A positive font size in points within safe typography bounds. */
export const fontSizeNumber: Parser<number> = positiveBounded(MAX_FONT_SIZE);

/** A field a record of an older version leaves out. */
export function optional<T>(parser: Parser<T>): Parser<T | undefined> {
  return (value) => (value === undefined ? ok(undefined) : parser(value));
}

/** A parser that also takes null. */
export function nullable<T>(parser: Parser<T>): Parser<T | null> {
  return (value) => (value === null ? ok(null) : parser(value));
}

export function oneOf<T extends string | number>(values: readonly T[]): Parser<T> {
  const known: readonly unknown[] = values;
  return (value) => (known.includes(value) ? ok(value as T) : FAIL);
}

/** Reads a list of at most `max` entries; a longer one is refused before an entry of it is read. */
export function listOf<T>(item: Parser<T>, max = Number.MAX_SAFE_INTEGER): Parser<T[]> {
  return (value) => {
    if (!Array.isArray(value) || overBudget(value.length, max)) return FAIL;
    const out: T[] = [];
    for (const entry of value) {
      const parsed = item(entry);
      if (!parsed.ok) return FAIL;
      out.push(parsed.value);
    }
    return ok(out);
  };
}

export const parsePoint: Parser<Point> = (value) => {
  const parsed = read(value, { x: coordinate, y: coordinate });
  return parsed ? ok(parsed) : FAIL;
};

export const parseRect: Parser<Rect> = (value) => {
  const parsed = read(value, { x: coordinate, y: coordinate, width: coordinate, height: coordinate });
  return parsed ? ok(parsed) : FAIL;
};

export const parseQuad: Parser<Quad> = (value) => {
  const parsed = read(value, { x1: coordinate, y1: coordinate, x2: coordinate, y2: coordinate });
  return parsed ? ok(parsed) : FAIL;
};
