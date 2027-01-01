/**
 * Reading the record of a kept session (§2.13).
 *
 * A record is read field by field. One that is of another version, or of a
 * shape or value the studio does not know, is refused whole: it is left as it
 * is and nothing is written over it. Unknown properties are dropped at the
 * boundary instead of carried into the session.
 *
 * What the studio itself wrote but cannot keep inside its bounds — a value or
 * image past its cap, a PNG or JPEG that does not decode, a field named with a
 * control character — costs that value or image and never the record: the work
 * of every other field, layer and document is brought back.
 */
import type { FormValues } from './acroform';
import { emptyFormValues } from './formValues';
import { DRAWING_KINDS } from './drawing';
import type { DrawingMark } from './drawing';
import { KEPT_VERSION } from './keep';
import type { KeptDocument, KeptDrop, KeptSession } from './keep';
import { parseExport } from './keptExport';
import { MEASURE_UNITS } from './measure';
import type { DistanceMeasurement } from './measure';
import { METADATA_FIELDS } from './metadata';
import type { PdfMetadata } from './metadata';
import { MAX_OUTLINE_DEPTH, UNTITLED_BOOKMARK } from './outline';
import type { OutlineEntry } from './outline';
import { BURN_KINDS, MARKUP_KINDS, QUICK_MARKS, ROTATIONS, SIGNATURE_FONT_PRESETS } from './types';
import type { BurnLayer, Markup, PageEntry, PlacedField, Point, TextEdit } from './types';

import { isValidRasterImageDataUrl } from './imageDataUrl';
import {
  CONTROL_CHARS,
  EMBEDDABLE_IMAGE_DATA_URL,
  FAIL,
  MAX_COORDINATE,
  MAX_DOCUMENT_NAME_LENGTH,
  MAX_FIELD_NAME_LENGTH,
  MAX_IMAGE_DATA_URL_LENGTH,
  MAX_STROKES,
  MAX_STROKE_POINTS,
  MAX_STROKE_WIDTH,
  MAX_SVG_PATH_LENGTH,
  MAX_TEXT_LENGTH,
  RASTER_IMAGE_DATA_URL,
  angleDegrees,
  boundedText,
  count,
  flag,
  fontSizeNumber,
  freeText,
  keyText,
  listOf,
  nullable,
  number,
  ok,
  oneOf,
  optional,
  parsePoint,
  parseQuad,
  parseRect,
  positiveBounded,
  read,
  shape,
  unitInterval,
} from './keptParse';
import type { Drop, Parser } from './keptParse';

/** The length and magnitude caps the boundary of a record is read with. */
export {
  MAX_ANGLE_DEGREES,
  MAX_COORDINATE,
  MAX_DOCUMENT_NAME_LENGTH,
  MAX_FIELD_NAME_LENGTH,
  MAX_FONT_SIZE,
  MAX_IMAGE_DATA_URL_LENGTH,
  MAX_KEY_LENGTH,
  MAX_STROKES,
  MAX_STROKE_POINTS,
  MAX_STROKE_WIDTH,
  MAX_SVG_PATH_LENGTH,
  MAX_TEXT_LENGTH,
} from './keptParse';

/**
 * Normalizes a local OS filename at the ingestion/write boundary so characters
 * legal on Linux/macOS (such as `\`) or overly long names never make a kept
 * session unreadable on reload.
 */
export function sanitizeDocumentName(name: string): string {
  const cleaned = name
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .replace(/[\\/]/g, '_');
  const trimmed = cleaned.trim();
  if (trimmed.length === 0 || trimmed === '.' || trimmed === '..') {
    return 'document.pdf';
  }
  if (cleaned.length <= MAX_DOCUMENT_NAME_LENGTH) return cleaned;
  const dot = cleaned.lastIndexOf('.');
  if (dot > 0 && cleaned.length - dot <= 16) {
    const ext = cleaned.slice(dot);
    return `${cleaned.slice(0, MAX_DOCUMENT_NAME_LENGTH - ext.length)}${ext}`;
  }
  return cleaned.slice(0, MAX_DOCUMENT_NAME_LENGTH);
}

const documentName: Parser<string> = (value) => {
  if (typeof value !== 'string' || value.length === 0 || value.length > MAX_DOCUMENT_NAME_LENGTH) {
    return FAIL;
  }
  const trimmed = value.trim();
  if (
    trimmed === '.' ||
    trimmed === '..' ||
    value.includes('/') ||
    value.includes('\\') ||
    CONTROL_CHARS.test(value)
  ) {
    return FAIL;
  }
  return ok(value);
};

const imageDataUrl: Parser<string | undefined> = (value, drop) => {
  if (typeof value !== 'string' || !RASTER_IMAGE_DATA_URL.test(value) || CONTROL_CHARS.test(value)) {
    return FAIL;
  }
  // An image the studio cannot keep whole costs the image and never the record.
  if (value.length > MAX_IMAGE_DATA_URL_LENGTH) {
    drop?.('image');
    return ok(undefined);
  }
  // The vault takes a signature by its type alone, so a PNG or JPEG it holds may
  // not decode: that is no image the layer could show or the export embed.
  if (EMBEDDABLE_IMAGE_DATA_URL.test(value) && !isValidRasterImageDataUrl(value)) {
    drop?.('image');
    return ok(undefined);
  }
  return ok(value);
};

// Every text of the record. The studio itself wrote it — typed or read from a
// file — so a reload must not lose the record for one past its cap: it costs
// the text alone.
const string = freeText(MAX_TEXT_LENGTH);
// A path past its cap costs the path: the layer keeps its strokes.
const svgPath: Parser<string | undefined> = (value, drop) => {
  const parsed = freeText(MAX_SVG_PATH_LENGTH)(value, drop);
  return parsed.ok ? ok(parsed.value || undefined) : FAIL;
};

// The strokes of a layer: polylines of points. A layer past a cap of the
// boundary keeps its place and costs its strokes. The cap is looked at before
// the points are read: a stroke of a million points must not cost a million
// objects before it is thrown away.
const strokes: Parser<Point[][]> = (value, drop) => {
  if (!Array.isArray(value)) return FAIL;
  for (const stroke of value) {
    if (!Array.isArray(stroke)) return FAIL;
  }
  if (value.length > MAX_STROKES || value.some((stroke) => stroke.length > MAX_STROKE_POINTS)) {
    drop?.('ink');
    return ok([]);
  }
  const out: Point[][] = [];
  for (const stroke of value) {
    const parsed = listOf(parsePoint)(stroke, drop);
    if (!parsed.ok) return FAIL;
    out.push(parsed.value);
  }
  return ok(out);
};

const parseFormValues: Parser<FormValues> = (value, drop) => {
  if (!shape(value)) return FAIL;
  const out: FormValues = emptyFormValues();
  for (const [k, v] of Object.entries(value)) {
    // The studio writes text only: anything else is not a record it wrote.
    if (typeof v !== 'string') return FAIL;
    // A value it wrote outside its bounds costs the value and never the record. The
    // values are their own object without a prototype, so a name like `__proto__`
    // or `constructor` is a field name like any other.
    if (CONTROL_CHARS.test(k) || v.length > MAX_TEXT_LENGTH || k.length > MAX_FIELD_NAME_LENGTH) {
      drop?.('text');
      continue;
    }
    out[k] = v;
  }
  return ok(out);
};

const parseFormTabOrder: Parser<string[]> = (value, drop) => {
  if (!Array.isArray(value)) return FAIL;
  const out: string[] = [];
  for (const entry of value) {
    if (typeof entry !== 'string') return FAIL;
    if (CONTROL_CHARS.test(entry) || entry.length > MAX_FIELD_NAME_LENGTH) {
      drop?.('text');
      continue;
    }
    out.push(entry);
  }
  return ok(out);
};

const parseMetadata: Parser<PdfMetadata> = (value, drop) => {
  const fields = Object.fromEntries(METADATA_FIELDS.map((field) => [field, string])) as Record<
    keyof PdfMetadata,
    Parser<string>
  >;
  const parsed = read(value, fields, drop);
  return parsed ? ok(parsed as PdfMetadata) : FAIL;
};

const parseMarkup: Parser<Markup> = (value, drop) => {
  const parsed = read(value, {
    id: keyText,
    kind: oneOf(MARKUP_KINDS),
    rect: parseRect,
    color: keyText,
    opacity: number,
    text: string,
    author: string,
    quads: listOf(parseQuad),
  }, drop);
  return parsed ? ok(parsed as Markup) : FAIL;
};

const signatureFontPreset = oneOf(SIGNATURE_FONT_PRESETS);
const quickMarkKind = oneOf(QUICK_MARKS);

const strokeWidthNumber = positiveBounded(MAX_STROKE_WIDTH);
const scaleNumber = positiveBounded(MAX_COORDINATE);

const parseBurn: Parser<BurnLayer> = (value, drop) => {
  const parsed = read(value, {
    id: keyText,
    kind: oneOf(BURN_KINDS),
    pageId: keyText,
    rect: parseRect,
    text: string,
    subline: optional(string),
    color: keyText,
    fontSize: fontSizeNumber,
    opacity: unitInterval,
    angle: angleDegrees,
    strokes,
    author: string,
    imageDataUrl: optional(imageDataUrl),
    svgPath: optional(svgPath),
    fontPreset: optional(signatureFontPreset),
    strokeWidth: optional(strokeWidthNumber),
    aspectRatio: optional(scaleNumber),
    quickMark: optional(quickMarkKind),
    lockAspect: optional(flag),
  }, drop);
  return parsed ? ok(parsed as BurnLayer) : FAIL;
};

const fieldKind = oneOf(['text', 'checkbox', 'dropdown', 'radio', 'signature'] as const);
const textEditFamily = oneOf(['sans', 'serif', 'mono'] as const);

const parsePlacedField: Parser<PlacedField> = (value, drop) => {
  const parsed = read(value, {
    id: keyText,
    kind: fieldKind,
    name: boundedText(MAX_FIELD_NAME_LENGTH),
    options: listOf(string),
    rect: parseRect,
    required: optional(flag),
    defaultValue: optional(string),
  }, drop);
  return parsed ? ok(parsed as PlacedField) : FAIL;
};

// A field cannot stand without its name: one whose name is past its cap
// costs the field alone, and the fields beside it stay.
const placedFields: Parser<PlacedField[]> = (value, drop) => {
  if (!Array.isArray(value)) return FAIL;
  const out: PlacedField[] = [];
  for (const entry of value) {
    if (shape(entry) && typeof entry.name === 'string' && entry.name.length > MAX_FIELD_NAME_LENGTH) {
      drop?.('text');
      continue;
    }
    const parsed = parsePlacedField(entry, drop);
    if (!parsed.ok) return FAIL;
    out.push(parsed.value);
  }
  return ok(out);
};

const parseTextEdit: Parser<TextEdit> = (value, drop) => {
  const parsed = read(value, {
    id: keyText,
    pageId: keyText,
    rect: parseRect,
    sourceRect: parseRect,
    anchor: parsePoint,
    text: string,
    originalText: string,
    fontSize: fontSizeNumber,
    color: keyText,
    bgColor: keyText,
    fontFamily: textEditFamily,
    bold: flag,
    italic: flag,
    angle: angleDegrees,
  }, drop);
  return parsed ? ok(parsed as TextEdit) : FAIL;
};

const parseDrawing: Parser<DrawingMark> = (value, drop) => {
  const parsed = read(value, {
    id: keyText,
    kind: oneOf(DRAWING_KINDS),
    start: parsePoint,
    end: parsePoint,
    strokes,
    color: keyText,
    strokeWidth: strokeWidthNumber,
    opacity: unitInterval,
  }, drop);
  return parsed ? ok(parsed as DrawingMark) : FAIL;
};

const parseMeasurement: Parser<DistanceMeasurement> = (value, drop) => {
  const parsed = read(value, {
    id: keyText,
    start: parsePoint,
    end: parsePoint,
    unit: oneOf(MEASURE_UNITS),
    scaleRatio: scaleNumber,
    color: keyText,
  }, drop);
  return parsed ? ok(parsed as DistanceMeasurement) : FAIL;
};

const parseEntry: Parser<PageEntry> = (value, drop) => {
  const parsed = read(value, {
    id: keyText,
    sourceIndex: count,
    rotation: oneOf(ROTATIONS),
    deleted: flag,
    markups: listOf(parseMarkup),
    burns: listOf(parseBurn),
    fields: optional(placedFields),
    textEdits: optional(listOf(parseTextEdit)),
    // A record of an older version carries no drawing and no measurement; one
    // that carries them must carry them whole.
    drawings: optional(listOf(parseDrawing)),
    measurements: optional(listOf(parseMeasurement)),
    // A record of an older version carries no crop; one that carries a
    // crop must carry a rectangle of numbers.
    crop: optional(parseRect),
  }, drop);
  return parsed ? ok(parsed as PageEntry) : FAIL;
};

// A bookmark never stands without a title: one past its cap is read as the
// title the studio gives a bookmark a file carries without one. The title is
// trimmed as the reader of a file trims it: both readers name one bookmark
// the same way (§4.15).
const outlineTitle: Parser<string> = (value, drop) => {
  const parsed = string(value, drop);
  return parsed.ok ? ok(parsed.value.trim() || UNTITLED_BOOKMARK) : FAIL;
};

function parseOutlineEntry(depth: number): Parser<OutlineEntry> {
  return (value, drop) => {
    const parsed = read(value, {
      id: keyText,
      title: outlineTitle,
      pageIndex: nullable(count),
      children:
        depth >= MAX_OUTLINE_DEPTH
          ? (raw) => (Array.isArray(raw) ? ok([]) : FAIL)
          : listOf(parseOutlineEntry(depth + 1)),
    }, drop);
    return parsed ? ok(parsed as OutlineEntry) : FAIL;
  };
}

const parseDocument: Parser<KeptDocument> = (value, drop) => {
  const document = read(value, {
    name: documentName,
    sizeBytes: count,
    file: keyText,
    active: count,
    order: listOf(parseEntry),
    formValues: parseFormValues,
    formTabOrder: optional(parseFormTabOrder),
    metadata: parseMetadata,
    stripMetadata: flag,
    outline: optional(listOf(parseOutlineEntry(0))),
  }, drop);
  // The page the user was on lies inside the order, and a document has a page.
  if (!document || document.order.length === 0 || document.active >= document.order.length) {
    return FAIL;
  }
  return ok(document as KeptDocument);
};

export function parseKeptSession(value: unknown): KeptSession | null {
  return readKeptSession(value).session;
}

/** A record of kept work, and what the boundary could not keep of it. */
export interface KeptSessionRead {
  session: KeptSession | null;
  /** The kinds of value the boundary had to leave out (§2.13). */
  dropped: KeptDrop[];
}

/**
 * Reads a record and says what it could not keep.
 *
 * A value past its cap costs that value and never the record: the work of every
 * other field, layer and document is brought back, and the user is told what
 * did not come back with it.
 */
export function readKeptSession(value: unknown): KeptSessionRead {
  const dropped: KeptDrop[] = [];
  const drop: Drop = (what) => {
    if (!dropped.includes(what)) dropped.push(what);
  };
  const record = read(value, {
    version: number,
    savedAt: number,
    active: nullable(count),
    documents: listOf(parseDocument),
    export: parseExport,
  }, drop);
  if (!record || record.version !== KEPT_VERSION || record.documents.length === 0) {
    return { session: null, dropped: [] };
  }
  // The active document is one of the record, or none of them.
  if (record.active !== null && record.active >= record.documents.length) {
    return { session: null, dropped: [] };
  }

  return {
    session: {
      version: KEPT_VERSION,
      savedAt: record.savedAt,
      active: record.active,
      export: record.export,
      documents: record.documents,
    },
    dropped,
  };
}
