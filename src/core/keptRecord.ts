/**
 * Reading the record of a kept session (§2.13).
 *
 * A record is read field by field. One that is of another version, or of a
 * shape or value the studio does not know, is refused whole: it is left as it
 * is and nothing is written over it. Unknown properties are dropped at the
 * boundary instead of carried into the session.
 */
import { BATES_POSITIONS, BATES_SCOPES, normalizeBates } from './bates';
import type { BatesConfig } from './bates';
import type { FormValues } from './acroform';
import { normalizeHeaderFooter } from './headerFooter';
import type { HeaderFooterConfig, HeaderFooterSlots } from './headerFooter';
import { KEPT_VERSION } from './keep';
import type { KeptDocument, KeptExport, KeptSession } from './keep';
import { METADATA_FIELDS } from './metadata';
import type { PdfMetadata } from './metadata';
import { MAX_OUTLINE_DEPTH } from './outline';
import type { OutlineEntry } from './outline';
import { BURN_KINDS, MARKUP_KINDS, QUICK_MARKS, ROTATIONS, SIGNATURE_FONT_PRESETS } from './types';
import type { BurnLayer, Markup, PageEntry, PlacedField, Point, Quad, Rect, TextEdit } from './types';
import { normalizeWatermark, WATERMARK_SCOPES } from './watermark';
import type { WatermarkConfig } from './watermark';

type Shape = Record<string, unknown>;

type ParseResult<T> = { ok: true; value: T } | { ok: false };
type Parser<T> = (value: unknown) => ParseResult<T>;

const FAIL: ParseResult<never> = { ok: false };
const ok = <T>(value: T): ParseResult<T> => ({ ok: true, value });

/** Boundary length caps for strings inside an imported or kept record. */
export const MAX_DOCUMENT_NAME_LENGTH = 255;
export const MAX_KEY_LENGTH = 256;
export const MAX_FIELD_NAME_LENGTH = 4096;
export const MAX_TEXT_LENGTH = 65_536;
export const MAX_SVG_PATH_LENGTH = 500_000;
export const MAX_IMAGE_DATA_URL_LENGTH = 5_000_000;

const CONTROL_CHARS = /[\u0000-\u001f\u007f]/;
const IMAGE_DATA_URL = /^data:image\/(?:png|jpe?g|webp|gif|bmp|avif);/i;
const DANGEROUS_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

const shape = (value: unknown): value is Shape =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/**
 * Reads only the declared own fields of a shape into a fresh object, dropping
 * unknown properties and refusing when any declared field fails its parser.
 */
function read<T extends Record<string, Parser<unknown>>>(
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

const boundedString =
  (maxLength: number): Parser<string> =>
  (value) =>
    typeof value === 'string' && value.length <= maxLength ? ok(value) : FAIL;

const boundedText =
  (maxLength: number): Parser<string> =>
  (value) =>
    typeof value === 'string' && value.length > 0 && value.length <= maxLength ? ok(value) : FAIL;

const keyText: Parser<string> = (value) =>
  typeof value === 'string' &&
  value.length > 0 &&
  value.length <= MAX_KEY_LENGTH &&
  !CONTROL_CHARS.test(value)
    ? ok(value)
    : FAIL;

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
  if (typeof value !== 'string' || !IMAGE_DATA_URL.test(value) || CONTROL_CHARS.test(value)) {
    return FAIL;
  }
  // Drop only an oversized valid raster data URL rather than rejecting the whole record.
  if (value.length > MAX_IMAGE_DATA_URL_LENGTH) return ok(undefined);
  return ok(value);
};

const string = boundedString(MAX_TEXT_LENGTH);
const svgPath = boundedString(MAX_SVG_PATH_LENGTH);

const number: Parser<number> = (value) =>
  typeof value === 'number' && Number.isFinite(value) ? ok(value) : FAIL;

/** A whole number that is not negative. */
const count: Parser<number> = (value) =>
  typeof value === 'number' && Number.isFinite(value) && Number.isInteger(value) && value >= 0
    ? ok(value)
    : FAIL;

const flag: Parser<boolean> = (value) => (typeof value === 'boolean' ? ok(value) : FAIL);

/** A field a record of an older version leaves out. */
function optional<T>(parser: Parser<T>): Parser<T | undefined> {
  return (value) => (value === undefined ? ok(undefined) : parser(value));
}

/** A parser that also takes null. */
function nullable<T>(parser: Parser<T>): Parser<T | null> {
  return (value) => (value === null ? ok(null) : parser(value));
}

function oneOf<T extends string | number>(values: readonly T[]): Parser<T> {
  const known: readonly unknown[] = values;
  return (value) => (known.includes(value) ? ok(value as T) : FAIL);
}

function listOf<T>(item: Parser<T>): Parser<T[]> {
  return (value) => {
    if (!Array.isArray(value)) return FAIL;
    const out: T[] = [];
    for (const entry of value) {
      const parsed = item(entry);
      if (!parsed.ok) return FAIL;
      out.push(parsed.value);
    }
    return ok(out);
  };
}

const parsePoint: Parser<Point> = (value) => {
  const parsed = read(value, { x: number, y: number });
  return parsed ? ok(parsed) : FAIL;
};

const parseRect: Parser<Rect> = (value) => {
  const parsed = read(value, { x: number, y: number, width: number, height: number });
  return parsed ? ok(parsed) : FAIL;
};

const parseQuad: Parser<Quad> = (value) => {
  const parsed = read(value, { x1: number, y1: number, x2: number, y2: number });
  return parsed ? ok(parsed) : FAIL;
};

const parseFormValues: Parser<FormValues> = (value) => {
  if (!shape(value)) return FAIL;
  const out: FormValues = {};
  for (const [k, v] of Object.entries(value)) {
    if (DANGEROUS_KEYS.has(k) || CONTROL_CHARS.test(k)) return FAIL;
    if (typeof v !== 'string' || v.length > MAX_TEXT_LENGTH) return FAIL;
    if (k.length > MAX_FIELD_NAME_LENGTH) continue;
    out[k] = v;
  }
  return ok(out);
};

const parseFormTabOrder: Parser<string[]> = (value) => {
  if (!Array.isArray(value)) return FAIL;
  const out: string[] = [];
  for (const entry of value) {
    if (typeof entry !== 'string' || CONTROL_CHARS.test(entry)) return FAIL;
    if (entry.length > MAX_FIELD_NAME_LENGTH) continue;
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
    quads: listOf(parseQuad),
  });
  return parsed ? ok(parsed as Markup) : FAIL;
};

const signatureFontPreset = oneOf(SIGNATURE_FONT_PRESETS);
const quickMarkKind = oneOf(QUICK_MARKS);

const parseBurn: Parser<BurnLayer> = (value) => {
  const parsed = read(value, {
    id: keyText,
    kind: oneOf(BURN_KINDS),
    pageId: keyText,
    rect: parseRect,
    text: string,
    subline: optional(string),
    color: keyText,
    fontSize: number,
    opacity: number,
    angle: number,
    strokes: listOf(listOf(parsePoint)),
    author: string,
    imageDataUrl: optional(imageDataUrl),
    svgPath: optional(svgPath),
    fontPreset: optional(signatureFontPreset),
    strokeWidth: optional(number),
    aspectRatio: optional(number),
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
    options: listOf(string),
    rect: parseRect,
    required: optional(flag),
    defaultValue: optional(string),
  });
  return parsed ? ok(parsed as PlacedField) : FAIL;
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
    fontSize: number,
    color: keyText,
    bgColor: keyText,
    fontFamily: textEditFamily,
    bold: flag,
    italic: flag,
    angle: number,
  });
  return parsed ? ok(parsed as TextEdit) : FAIL;
};

const parseEntry: Parser<PageEntry> = (value) => {
  const parsed = read(value, {
    id: keyText,
    sourceIndex: count,
    rotation: oneOf(ROTATIONS),
    deleted: flag,
    markups: listOf(parseMarkup),
    burns: listOf(parseBurn),
    fields: optional(listOf(parsePlacedField)),
    textEdits: optional(listOf(parseTextEdit)),
    // A record of an older version carries no crop; one that carries a
    // crop must carry a rectangle of numbers.
    crop: optional(parseRect),
  });
  return parsed ? ok(parsed as PageEntry) : FAIL;
};

function parseOutlineEntry(depth: number): Parser<OutlineEntry> {
  return (value) => {
    const parsed = read(value, {
      id: keyText,
      title: string,
      pageIndex: nullable(count),
      children:
        depth >= MAX_OUTLINE_DEPTH
          ? (raw) => (Array.isArray(raw) ? ok([]) : FAIL)
          : listOf(parseOutlineEntry(depth + 1)),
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
    order: listOf(parseEntry),
    formValues: parseFormValues,
    formTabOrder: optional(parseFormTabOrder),
    metadata: parseMetadata,
    stripMetadata: flag,
    outline: optional(listOf(parseOutlineEntry(0))),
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
  const record = read(value, {
    version: number,
    savedAt: number,
    active: nullable(count),
    documents: listOf(parseDocument),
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
