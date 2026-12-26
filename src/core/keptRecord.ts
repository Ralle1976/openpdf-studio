/**
 * Reading the record of a kept session (§2.13).
 *
 * A record is read field by field. One that is of another version, or of a
 * shape the studio does not know, is refused whole: it is left as it is and
 * nothing is written over it.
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
import type { OutlineEntry } from './outline';
import { BURN_KINDS, MARKUP_KINDS, QUICK_MARKS, ROTATIONS, SIGNATURE_FONT_PRESETS } from './types';
import type { BurnLayer, Markup, PageEntry, PlacedField, Point, Quad, Rect, TextEdit } from './types';
import { normalizeWatermark, WATERMARK_SCOPES } from './watermark';
import type { WatermarkConfig } from './watermark';

type Shape = Record<string, unknown>;

type Reader<T> = (value: unknown) => value is T;

/** What a reader reads. */
type Read<T> = T extends (value: unknown) => value is infer R ? R : never;

/**
 * Reads the named fields of a shape, or answers null when one of them is
 * missing or of another kind.
 */
function read<T extends Record<string, (value: unknown) => unknown>>(
  value: unknown,
  fields: T,
): { [K in keyof T]: Read<T[K]> } | null {
  if (!shape(value)) return null;
  for (const [key, accept] of Object.entries(fields)) {
    if (!accept(value[key])) return null;
  }
  return value as { [K in keyof T]: Read<T[K]> };
}

const text = (value: unknown): value is string =>
  typeof value === 'string' && value.length > 0;

const string = (value: unknown): value is string => typeof value === 'string';

const number = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value);

/** A whole number that is not negative. */
const count = (value: unknown): value is number =>
  number(value) && Number.isInteger(value) && value >= 0;

const flag = (value: unknown): value is boolean => typeof value === 'boolean';

/** A field a record of an older version leaves out. */
const optional =
  <T>(reader: Reader<T>): Reader<T | undefined> =>
  (value): value is T | undefined =>
    value === undefined || reader(value);

const shape = (value: unknown): value is Shape =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const point = (value: unknown): value is Point => read(value, { x: number, y: number }) !== null;

const rect = (value: unknown): value is Rect =>
  read(value, { x: number, y: number, width: number, height: number }) !== null;

const quad = (value: unknown): value is Quad =>
  read(value, { x1: number, y1: number, x2: number, y2: number }) !== null;

function oneOf<T extends string | number>(values: readonly T[]): Reader<T> {
  const known: readonly unknown[] = values;
  return (value): value is T => known.includes(value);
}

function listOf<T>(item: Reader<T>): Reader<T[]> {
  return (value): value is T[] => Array.isArray(value) && value.every(item);
}

const values = (value: unknown): value is FormValues =>
  shape(value) && Object.values(value).every(string);

const metadata = (value: unknown): value is PdfMetadata =>
  read(value, Object.fromEntries(METADATA_FIELDS.map((field) => [field, string]))) !== null;

function parseMarkup(value: unknown): value is Markup {
  return (
    read(value, {
      id: text,
      kind: oneOf(MARKUP_KINDS),
      rect,
      color: text,
      opacity: number,
      text: string,
      author: string,
      quads: listOf(quad),
    }) !== null
  );
}

const signatureFontPreset = oneOf(SIGNATURE_FONT_PRESETS);
const quickMarkKind = oneOf(QUICK_MARKS);

function parseBurn(value: unknown): value is BurnLayer {
  return (
    read(value, {
      id: text,
      kind: oneOf(BURN_KINDS),
      pageId: text,
      rect,
      text: string,
      subline: optional(string),
      color: text,
      fontSize: number,
      opacity: number,
      angle: number,
      strokes: listOf(listOf(point)),
      author: string,
      imageDataUrl: optional(text),
      svgPath: optional(string),
      fontPreset: optional(signatureFontPreset),
      strokeWidth: optional(number),
      aspectRatio: optional(number),
      quickMark: optional(quickMarkKind),
      lockAspect: optional(flag),
    }) !== null
  );
}

const fieldKind = oneOf(['text', 'checkbox', 'dropdown', 'radio', 'signature'] as const);
const textEditFamily = oneOf(['sans', 'serif', 'mono'] as const);

function parsePlacedField(value: unknown): value is PlacedField {
  return (
    read(value, {
      id: text,
      kind: fieldKind,
      name: text,
      options: listOf(string),
      rect,
      required: optional(flag),
      defaultValue: optional(string),
    }) !== null
  );
}

function parseTextEdit(value: unknown): value is TextEdit {
  return (
    read(value, {
      id: text,
      pageId: text,
      rect,
      sourceRect: rect,
      anchor: point,
      text: string,
      originalText: string,
      fontSize: number,
      color: text,
      bgColor: text,
      fontFamily: textEditFamily,
      bold: flag,
      italic: flag,
      angle: number,
    }) !== null
  );
}

function parseEntry(value: unknown): value is PageEntry {
  return (
    read(value, {
      id: text,
      sourceIndex: count,
      rotation: oneOf(ROTATIONS),
      deleted: flag,
      markups: listOf(parseMarkup),
      burns: listOf(parseBurn),
      fields: optional(listOf(parsePlacedField)),
      textEdits: optional(listOf(parseTextEdit)),
      // A record of an older version carries no crop; one that carries a
      // crop must carry a rectangle of numbers.
      crop: optional(rect),
    }) !== null
  );
}

function parseOutlineEntry(value: unknown): value is OutlineEntry {
  return (
    read(value, {
      id: text,
      title: string,
      pageIndex: nullable(count),
      children: listOf(parseOutlineEntry),
    }) !== null
  );
}

function parseDocument(value: unknown): value is KeptDocument {
  const document = read(value, {
    name: text,
    sizeBytes: count,
    file: text,
    active: count,
    order: listOf(parseEntry),
    formValues: values,
    formTabOrder: optional(listOf(string)),
    metadata,
    stripMetadata: flag,
    outline: optional(listOf(parseOutlineEntry)),
  });
  // The page the user was on lies inside the order, and a document has a page.
  return document !== null && document.order.length > 0 && document.active < document.order.length;
}

function parseBates(value: unknown): value is BatesConfig {
  return (
    read(value, {
      prefix: string,
      start: number,
      digits: number,
      position: oneOf(BATES_POSITIONS),
      footer: string,
      fontSize: number,
      footerSize: number,
      color: text,
    }) !== null
  );
}

function parseWatermark(value: unknown): value is WatermarkConfig {
  return (
    read(value, {
      text: string,
      fontSize: number,
      opacity: number,
      angle: number,
      color: text,
      scope: oneOf(WATERMARK_SCOPES),
      range: string,
    }) !== null
  );
}

function parseHeaderFooterSlots(value: unknown): value is HeaderFooterSlots {
  return (
    read(value, {
      topLeft: string,
      topCenter: string,
      topRight: string,
      bottomLeft: string,
      bottomCenter: string,
      bottomRight: string,
    }) !== null
  );
}

function parseHeaderFooter(value: unknown): value is HeaderFooterConfig {
  return (
    read(value, {
      enabled: flag,
      slots: parseHeaderFooterSlots,
      fontSize: number,
      color: text,
      marginX: number,
      marginY: number,
      pageRange: string,
    }) !== null
  );
}

function parseExport(value: unknown): KeptExport | null {
  const settings = read(value, {
    bates: parseBates,
    batesEnabled: flag,
    batesScope: oneOf(BATES_SCOPES),
    flattenForms: flag,
    watermark: parseWatermark,
    watermarkEnabled: flag,
    headerFooter: optional(parseHeaderFooter),
  });
  if (!settings) return null;
  // The numbers are of their kind; the panels need them inside their bounds.
  return {
    ...settings,
    bates: normalizeBates(settings.bates),
    watermark: normalizeWatermark(settings.watermark),
    ...(settings.headerFooter ? { headerFooter: normalizeHeaderFooter(settings.headerFooter) } : {}),
  };
}

/** A reader that also takes null. */
function nullable<T>(reader: Reader<T>): Reader<T | null> {
  return (value): value is T | null => value === null || reader(value);
}

export function parseKeptSession(value: unknown): KeptSession | null {
  const record = read(value, {
    version: number,
    savedAt: number,
    active: nullable(count),
    documents: listOf(parseDocument),
    export: shape,
  });
  const settings = record && parseExport(record.export);
  if (!record || !settings || record.version !== KEPT_VERSION || record.documents.length === 0) {
    return null;
  }
  // The active document is one of the record, or none of them.
  if (record.active !== null && record.active >= record.documents.length) return null;

  return {
    version: KEPT_VERSION,
    savedAt: record.savedAt,
    active: record.active,
    export: settings,
    documents: record.documents,
  };
}
