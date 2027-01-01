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
 *
 * A list is read by its length before an entry of it is parsed: one past its
 * cap, or a record whose lists together pass their budget, is refused whole.
 */
import { BATES_POSITIONS, BATES_SCOPES, normalizeBates } from './bates';
import type { BatesConfig } from './bates';
import type { FormValues } from './acroform';
import { emptyFormValues } from './formValues';
import { DRAWING_KINDS } from './drawing';
import type { DrawingMark } from './drawing';
import { normalizeHeaderFooter } from './headerFooter';
import type { HeaderFooterConfig, HeaderFooterSlots } from './headerFooter';
import { KEPT_VERSION } from './keep';
import type { KeptDocument, KeptExport, KeptSession } from './keep';
import { MEASURE_UNITS } from './measure';
import type { DistanceMeasurement } from './measure';
import { METADATA_FIELDS } from './metadata';
import type { PdfMetadata } from './metadata';
import { MAX_OUTLINE_DEPTH, UNTITLED_BOOKMARK } from './outline';
import type { OutlineEntry } from './outline';
import { BURN_KINDS, MARKUP_KINDS, QUICK_MARKS, ROTATIONS, SIGNATURE_FONT_PRESETS } from './types';
import type { BurnLayer, Markup, PageEntry, PlacedField, Point, TextEdit } from './types';
import { normalizeWatermark, WATERMARK_SCOPES } from './watermark';
import type { WatermarkConfig } from './watermark';

import { isKeepableRaster, isValidRasterImageDataUrl } from './imageDataUrl';
import {
  CONTROL_CHARS,
  EMBEDDABLE_IMAGE_DATA_URL,
  FAIL,
  MAX_COORDINATE,
  MAX_DOCUMENT_NAME_LENGTH,
  MAX_DOCUMENTS,
  MAX_FIELD_NAME_LENGTH,
  MAX_FIELD_OPTIONS,
  MAX_IMAGE_DATA_URL_LENGTH,
  MAX_OUTLINE_ENTRIES,
  MAX_PAGE_ENTRIES,
  MAX_PAGES,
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
  overBudget,
  parsePoint,
  parseQuad,
  parseRect,
  positiveBounded,
  read,
  shape,
  startRecord,
  unitInterval,
} from './keptParse';
import type { Parser } from './keptParse';

/** The length and magnitude caps the boundary of a record is read with. */
export {
  MAX_ANGLE_DEGREES,
  MAX_COORDINATE,
  MAX_DOCUMENT_NAME_LENGTH,
  MAX_DOCUMENTS,
  MAX_FIELD_NAME_LENGTH,
  MAX_FIELD_OPTIONS,
  MAX_FONT_SIZE,
  MAX_IMAGE_DATA_URL_LENGTH,
  MAX_KEY_LENGTH,
  MAX_OUTLINE_ENTRIES,
  MAX_PAGE_ENTRIES,
  MAX_PAGES,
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

const imageDataUrl: Parser<string | undefined> = (value) => {
  if (typeof value !== 'string' || !RASTER_IMAGE_DATA_URL.test(value) || CONTROL_CHARS.test(value)) {
    return FAIL;
  }
  // An image the studio cannot keep whole costs the image and never the record.
  if (value.length > MAX_IMAGE_DATA_URL_LENGTH) return ok(undefined);
  // The vault takes a signature by its type alone, so a PNG or JPEG it holds may
  // not decode: that is no image the layer could show or the export embed.
  if (EMBEDDABLE_IMAGE_DATA_URL.test(value) && !isValidRasterImageDataUrl(value)) return ok(undefined);
  // The header of the image names its size: an image that names more than a
  // canvas takes is no image the layer could show.
  if (!isKeepableRaster(value)) return ok(undefined);
  return ok(value);
};

// Every text of the record. The studio itself wrote it — typed or read from a
// file — so a reload must not lose the record for one past its cap: it costs
// the text alone.
const string = freeText(MAX_TEXT_LENGTH);
// A path past its cap costs the path: the layer keeps its strokes.
const svgPath: Parser<string | undefined> = (value) => {
  const parsed = freeText(MAX_SVG_PATH_LENGTH)(value);
  return parsed.ok ? ok(parsed.value || undefined) : FAIL;
};

// The strokes of a layer: polylines of points. A layer past a cap of the
// boundary keeps its place and costs its strokes.
const strokes: Parser<Point[][]> = (value) => {
  if (!Array.isArray(value) || overBudget(value.length)) return FAIL;
  const out: Point[][] = [];
  let overlong = value.length > MAX_STROKES;
  for (const stroke of value) {
    const parsed = listOf(parsePoint)(stroke);
    if (!parsed.ok) return FAIL;
    overlong ||= stroke.length > MAX_STROKE_POINTS;
    out.push(parsed.value);
  }
  return ok(overlong ? [] : out);
};

const parseFormValues: Parser<FormValues> = (value) => {
  if (!shape(value) || overBudget(Object.keys(value).length)) return FAIL;
  const out: FormValues = emptyFormValues();
  for (const [k, v] of Object.entries(value)) {
    // The studio writes text only: anything else is not a record it wrote.
    if (typeof v !== 'string') return FAIL;
    // A value it wrote outside its bounds costs the value and never the record. The
    // values are their own object without a prototype, so a name like `__proto__`
    // or `constructor` is a field name like any other.
    if (CONTROL_CHARS.test(k) || v.length > MAX_TEXT_LENGTH || k.length > MAX_FIELD_NAME_LENGTH) continue;
    out[k] = v;
  }
  return ok(out);
};

const parseFormTabOrder: Parser<string[]> = (value) => {
  if (!Array.isArray(value) || overBudget(value.length)) return FAIL;
  const out: string[] = [];
  for (const entry of value) {
    if (typeof entry !== 'string') return FAIL;
    if (CONTROL_CHARS.test(entry) || entry.length > MAX_FIELD_NAME_LENGTH) continue;
    out.push(entry);
  }
  return ok(out);
};

const parseMetadata: Parser<PdfMetadata> = (value) => {
  const fields = Object.fromEntries(METADATA_FIELDS.map((field) => [field, string])) as Record<
    keyof PdfMetadata,
    Parser<string>
  >;
  const parsed = read(value, fields);
  return parsed ? ok(parsed as PdfMetadata) : FAIL;
};

const parseMarkup: Parser<Markup> = (value) => {
  const parsed = read(value, {
    id: keyText,
    kind: oneOf(MARKUP_KINDS),
    rect: parseRect,
    color: keyText,
    opacity: number,
    text: string,
    author: string,
    quads: listOf(parseQuad, MAX_PAGE_ENTRIES),
  });
  return parsed ? ok(parsed as Markup) : FAIL;
};

const signatureFontPreset = oneOf(SIGNATURE_FONT_PRESETS);
const quickMarkKind = oneOf(QUICK_MARKS);

const strokeWidthNumber = positiveBounded(MAX_STROKE_WIDTH);
const scaleNumber = positiveBounded(MAX_COORDINATE);

const parseBurn: Parser<BurnLayer> = (value) => {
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
  });
  return parsed ? ok(parsed as BurnLayer) : FAIL;
};

const fieldKind = oneOf(['text', 'checkbox', 'dropdown', 'radio', 'signature'] as const);
const textEditFamily = oneOf(['sans', 'serif', 'mono'] as const);

const parsePlacedField: Parser<PlacedField> = (value) => {
  const parsed = read(value, {
    id: keyText,
    kind: fieldKind,
    name: boundedText(MAX_FIELD_NAME_LENGTH),
    options: listOf(string, MAX_FIELD_OPTIONS),
    rect: parseRect,
    required: optional(flag),
    defaultValue: optional(string),
  });
  return parsed ? ok(parsed as PlacedField) : FAIL;
};

// A field cannot stand without its name: one whose name is past its cap
// costs the field alone, and the fields beside it stay.
const placedFields: Parser<PlacedField[]> = (value) => {
  if (!Array.isArray(value) || overBudget(value.length, MAX_PAGE_ENTRIES)) return FAIL;
  const out: PlacedField[] = [];
  for (const entry of value) {
    if (shape(entry) && typeof entry.name === 'string' && entry.name.length > MAX_FIELD_NAME_LENGTH) continue;
    const parsed = parsePlacedField(entry);
    if (!parsed.ok) return FAIL;
    out.push(parsed.value);
  }
  return ok(out);
};

const parseTextEdit: Parser<TextEdit> = (value) => {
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
  });
  return parsed ? ok(parsed as TextEdit) : FAIL;
};

const parseDrawing: Parser<DrawingMark> = (value) => {
  const parsed = read(value, {
    id: keyText,
    kind: oneOf(DRAWING_KINDS),
    start: parsePoint,
    end: parsePoint,
    strokes,
    color: keyText,
    strokeWidth: strokeWidthNumber,
    opacity: unitInterval,
  });
  return parsed ? ok(parsed as DrawingMark) : FAIL;
};

const parseMeasurement: Parser<DistanceMeasurement> = (value) => {
  const parsed = read(value, {
    id: keyText,
    start: parsePoint,
    end: parsePoint,
    unit: oneOf(MEASURE_UNITS),
    scaleRatio: scaleNumber,
    color: keyText,
  });
  return parsed ? ok(parsed as DistanceMeasurement) : FAIL;
};

const parseEntry: Parser<PageEntry> = (value) => {
  const parsed = read(value, {
    id: keyText,
    sourceIndex: count,
    rotation: oneOf(ROTATIONS),
    deleted: flag,
    markups: listOf(parseMarkup, MAX_PAGE_ENTRIES),
    burns: listOf(parseBurn, MAX_PAGE_ENTRIES),
    fields: optional(placedFields),
    textEdits: optional(listOf(parseTextEdit, MAX_PAGE_ENTRIES)),
    // A record of an older version carries no drawing and no measurement; one
    // that carries them must carry them whole.
    drawings: optional(listOf(parseDrawing, MAX_PAGE_ENTRIES)),
    measurements: optional(listOf(parseMeasurement, MAX_PAGE_ENTRIES)),
    // A record of an older version carries no crop; one that carries a
    // crop must carry a rectangle of numbers.
    crop: optional(parseRect),
  });
  return parsed ? ok(parsed as PageEntry) : FAIL;
};

// A bookmark never stands without a title: one past its cap is read as the
// title the studio gives a bookmark a file carries without one.
const outlineTitle: Parser<string> = (value) => {
  const parsed = string(value);
  return parsed.ok ? ok(parsed.value || UNTITLED_BOOKMARK) : FAIL;
};

function parseOutlineEntry(depth: number): Parser<OutlineEntry> {
  return (value) => {
    const parsed = read(value, {
      id: keyText,
      title: outlineTitle,
      pageIndex: nullable(count),
      children:
        depth >= MAX_OUTLINE_DEPTH
          ? (raw) => (Array.isArray(raw) ? ok([]) : FAIL)
          : listOf(parseOutlineEntry(depth + 1), MAX_OUTLINE_ENTRIES),
    });
    return parsed ? ok(parsed as OutlineEntry) : FAIL;
  };
}

const parseDocument: Parser<KeptDocument> = (value) => {
  const document = read(value, {
    name: documentName,
    sizeBytes: count,
    file: keyText,
    active: count,
    order: listOf(parseEntry, MAX_PAGES),
    formValues: parseFormValues,
    formTabOrder: optional(parseFormTabOrder),
    metadata: parseMetadata,
    stripMetadata: flag,
    outline: optional(listOf(parseOutlineEntry(0), MAX_OUTLINE_ENTRIES)),
  });
  // The page the user was on lies inside the order, and a document has a page.
  if (!document || document.order.length === 0 || document.active >= document.order.length) {
    return FAIL;
  }
  return ok(document as KeptDocument);
};

const parseBates: Parser<BatesConfig> = (value) => {
  const parsed = read(value, {
    prefix: string,
    start: number,
    digits: number,
    position: oneOf(BATES_POSITIONS),
    footer: string,
    fontSize: number,
    footerSize: number,
    color: keyText,
  });
  return parsed ? ok(parsed as BatesConfig) : FAIL;
};

const parseWatermark: Parser<WatermarkConfig> = (value) => {
  const parsed = read(value, {
    text: string,
    fontSize: number,
    opacity: number,
    angle: number,
    color: keyText,
    scope: oneOf(WATERMARK_SCOPES),
    range: string,
  });
  return parsed ? ok(parsed as WatermarkConfig) : FAIL;
};

const parseHeaderFooterSlots: Parser<HeaderFooterSlots> = (value) => {
  const parsed = read(value, {
    topLeft: string,
    topCenter: string,
    topRight: string,
    bottomLeft: string,
    bottomCenter: string,
    bottomRight: string,
  });
  return parsed ? ok(parsed as HeaderFooterSlots) : FAIL;
};

const parseHeaderFooter: Parser<HeaderFooterConfig> = (value) => {
  const parsed = read(value, {
    enabled: flag,
    slots: parseHeaderFooterSlots,
    fontSize: number,
    color: keyText,
    marginX: number,
    marginY: number,
    pageRange: string,
  });
  return parsed ? ok(parsed as HeaderFooterConfig) : FAIL;
};

const parseExport: Parser<KeptExport> = (value) => {
  const settings = read(value, {
    bates: parseBates,
    batesEnabled: flag,
    batesScope: oneOf(BATES_SCOPES),
    flattenForms: flag,
    watermark: parseWatermark,
    watermarkEnabled: flag,
    headerFooter: optional(parseHeaderFooter),
  });
  if (!settings) return FAIL;
  // The numbers are of their kind; the panels need them inside their bounds.
  return ok({
    bates: normalizeBates(settings.bates),
    batesEnabled: settings.batesEnabled,
    batesScope: settings.batesScope,
    flattenForms: settings.flattenForms,
    watermark: normalizeWatermark(settings.watermark),
    watermarkEnabled: settings.watermarkEnabled,
    ...(settings.headerFooter ? { headerFooter: normalizeHeaderFooter(settings.headerFooter) } : {}),
  });
};

export function parseKeptSession(value: unknown): KeptSession | null {
  startRecord();
  const record = read(value, {
    version: number,
    savedAt: number,
    active: nullable(count),
    documents: listOf(parseDocument, MAX_DOCUMENTS),
    export: parseExport,
  });
  if (!record || record.version !== KEPT_VERSION || record.documents.length === 0) {
    return null;
  }
  // The active document is one of the record, or none of them.
  if (record.active !== null && record.active >= record.documents.length) return null;

  return {
    version: KEPT_VERSION,
    savedAt: record.savedAt,
    active: record.active,
    export: record.export,
    documents: record.documents,
  };
}
