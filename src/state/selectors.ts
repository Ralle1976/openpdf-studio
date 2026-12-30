import type { BurnLayer, ExportPage, Markup, PageEntry, PlacedField } from '../core/types';
import { ownFieldValue } from '../core/acroform';
import type { FormValues } from '../core/acroform';
import { compresses } from '../core/compression';
import { resolveForm } from '../core/formCalc';
import { metadataChanged } from '../core/metadata';
import { isPdfAMode } from '../core/pdfa';
import type { DocumentState, ExportSettings, SessionState, Snapshot } from './types';

export interface RailPage {
  /** Position inside the current page order. */
  position: number;
  /** Index of the page in the source document. */
  sourceIndex: number;
  /** The number the rail shows — the position in the current order (§5). */
  number: number;
  /** The page's number in the source file, which reordering never changes (§2.2). */
  sourceNumber: number;
  deleted: boolean;
  selected: boolean;
  active: boolean;
  rotation: number;
  markupCount: number;
  burnCount: number;
  /** The number of layers of ink on the page. */
  inkCount: number;
  /** Whether the written page keeps less than the whole sheet (§4.24). */
  cropped: boolean;
  /** The page slot behind the thumbnail. */
  entry: PageEntry;
}

export function activeDocument(state: SessionState): DocumentState | null {
  if (!state.activeDocId) return null;
  return state.docs[state.activeDocId] ?? null;
}

export function railPages(doc: DocumentState): RailPage[] {
  return doc.order.map((entry, position) => ({
    position,
    sourceIndex: entry.sourceIndex,
    number: position + 1,
    sourceNumber: entry.sourceIndex + 1,
    deleted: entry.deleted,
    selected: doc.selection.includes(position),
    active: doc.active === position,
    rotation: entry.rotation,
    markupCount: entry.markups.length,
    burnCount: entry.burns.length,
    inkCount: entry.markups.length + entry.burns.length,
    cropped: Boolean(entry.crop),
    entry,
  }));
}

/** The pages that an export would contain, in output order. */
export function exportPlan(doc: DocumentState, positions?: readonly number[]): ExportPage[] {
  const wanted = positions ? new Set(positions) : null;

  const pages: ExportPage[] = [];
  doc.order.forEach((entry, position) => {
    if (entry.deleted) return;
    if (wanted && !wanted.has(position)) return;
    pages.push({
      sourceDocId: doc.id,
      sourceIndex: entry.sourceIndex,
      rotation: entry.rotation,
      markups: entry.markups,
      burns: entry.burns,
      fields: entry.fields,
      textEdits: entry.textEdits,
      drawings: entry.drawings,
      measurements: entry.measurements,
      crop: entry.crop,
    });
  });
  return pages;
}

export interface MarkupEntry {
  position: number;
  sourceIndex: number;
  markup: Markup;
}

export function markupEntries(doc: DocumentState): MarkupEntry[] {
  const entries: MarkupEntry[] = [];
  doc.order.forEach((entry, position) => {
    for (const markup of entry.markups) {
      entries.push({ position, sourceIndex: entry.sourceIndex, markup });
    }
  });
  return entries;
}

export interface BurnEntry {
  position: number;
  sourceIndex: number;
  layer: BurnLayer;
}

export function burnEntries(doc: DocumentState): BurnEntry[] {
  const entries: BurnEntry[] = [];
  doc.order.forEach((entry, position) => {
    for (const layer of entry.burns) {
      entries.push({ position, sourceIndex: entry.sourceIndex, layer });
    }
  });
  return entries;
}

export interface FieldEntry {
  position: number;
  sourceIndex: number;
  field: PlacedField;
}

export function fieldEntries(doc: DocumentState): FieldEntry[] {
  const entries: FieldEntry[] = [];
  doc.order.forEach((entry, position) => {
    for (const field of entry.fields ?? []) {
      entries.push({ position, sourceIndex: entry.sourceIndex, field });
    }
  });
  return entries;
}

/**
 * The position of a page in the current order, found by its source index.
 *
 * A deleted page has no sheet on the canvas. A duplicated page appears twice;
 * the first slot that is alive wins.
 */
export function positionOfSource(doc: DocumentState, sourceIndex: number): number {
  return doc.order.findIndex((entry) => !entry.deleted && entry.sourceIndex === sourceIndex);
}

/**
 * The numbers of the pages the user deleted, as a range expression counts them.
 *
 * A deleted page is left out of every file, so the dialogs that write pages
 * have to know which ones are gone.
 */
export function deletedPages(doc: DocumentState | null): number[] {
  if (!doc) return [];
  return doc.order.reduce<number[]>((numbers, entry, position) => {
    if (entry.deleted) numbers.push(position + 1);
    return numbers;
  }, []);
}

/**
 * First non-deleted index stepped from `from` in `direction`, or `null` when none exists.
 */
export function adjacentLiveIndex(
  total: number,
  from: number,
  direction: 1 | -1,
  isDeleted: (position: number) => boolean,
): number | null {
  for (let i = from + direction; i >= 0 && i < total; i += direction) {
    if (!isDeleted(i)) return i;
  }
  return null;
}

/**
 * Nearest non-deleted slot position to `from` (searching forward first, then backward).
 * Returns `from` clamped to the order when no live page remains.
 */
export function nearestLivePosition(order: readonly PageEntry[], from: number): number {
  if (order.length === 0) return 0;
  const clamped = Math.min(Math.max(from, 0), order.length - 1);
  if (!order[clamped]?.deleted) return clamped;
  const isDeleted = (position: number) => Boolean(order[position]?.deleted);
  return (
    adjacentLiveIndex(order.length, clamped, 1, isDeleted) ??
    adjacentLiveIndex(order.length, clamped, -1, isDeleted) ??
    clamped
  );
}

/** Next or previous live slot position from `from` in `order`, or `null` at the edge. */
export function adjacentLivePosition(
  order: readonly PageEntry[],
  from: number,
  direction: 1 | -1,
): number | null {
  return adjacentLiveIndex(order.length, from, direction, (position) => Boolean(order[position]?.deleted));
}

export function canUndo(doc: DocumentState | null): boolean {
  return (doc?.past.length ?? 0) > 0;
}

export function canRedo(doc: DocumentState | null): boolean {
  return (doc?.future.length ?? 0) > 0;
}

/**
 * What an export of the session uses: the stamps, the watermark, the form
 * values, the properties of the document and whether the fields are baked
 * into the pages.
 */
export function exportSettings(state: SessionState): ExportSettings {
  const formValues: Record<string, FormValues> = {};
  for (const [id, doc] of Object.entries(state.docs)) {
    // The export carries the computed values in place of the values of the file.
    formValues[id] = resolveForm(doc.formFields, doc.formValues).values;
  }
  const active = state.activeDocId ? state.docs[state.activeDocId] : undefined;
  return {
    bates: state.batesEnabled ? state.bates : null,
    batesScope: state.batesScope,
    flattenForms: state.flattenForms,
    formValues,
    formTabOrder: active?.formTabOrder,
    watermark: state.watermarkEnabled ? state.watermark : null,
    metadata: active?.metadata ?? null,
    stripMetadata: active?.stripMetadata ?? false,
    compression: compresses(state.compression) ? state.compression : null,
    password: state.exportPassword || null,
    permissions: state.exportPermissions,
    sanitize: state.sanitizeOnExport,
    blackInkOnly: state.exportBlackInkOnly,
    pdfa: isPdfAMode(state.pdfaMode) ? state.pdfaMode : undefined,
    headerFooter: state.headerFooter.enabled ? state.headerFooter : null,
    filename: active?.name,
    dateText: new Date().toISOString().slice(0, 10),
    outlines: active?.outline,
  };
}

/**
 * Two documents carry the same content when their pages match. The selection
 * is not part of the content.
 */
function sameContent(a: Snapshot, b: Snapshot): boolean {
  if (a.order.length !== b.order.length) return false;
  if (!sameValues(a.formValues, b.formValues)) return false;
  if (!sameValue(a.formTabOrder ?? [], b.formTabOrder ?? [])) return false;
  if (metadataChanged(a.metadata, b.metadata)) return false;
  if (a.stripMetadata !== b.stripMetadata) return false;
  if (!sameValue(a.outline ?? [], b.outline ?? [])) return false;

  return a.order.every((entry, index) => {
    const other = b.order[index];
    if (!other) return false;
    if (entry.id !== other.id) return false;
    if (entry.sourceIndex !== other.sourceIndex) return false;
    if (entry.rotation !== other.rotation) return false;
    if (entry.deleted !== other.deleted) return false;
    return (
      sameValue(entry.crop ?? null, other.crop ?? null) &&
      sameValue(entry.markups, other.markups) &&
      sameValue(entry.burns, other.burns) &&
      sameValue(entry.fields ?? [], other.fields ?? []) &&
      sameValue(entry.textEdits ?? [], other.textEdits ?? []) &&
      sameValue(entry.drawings ?? [], other.drawings ?? []) &&
      sameValue(entry.measurements ?? [], other.measurements ?? [])
    );
  });
}

/**
 * Whether two values hold the same content, compared item by item and key by
 * key. A mark is compared by what it says: once the reference holds the mark —
 * after an export — a new colour, text or place of it is still a change.
 */
function sameValue(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== 'object' || a === null || typeof b !== 'object' || b === null) return false;
  const left = a as Record<string, unknown>;
  const right = b as Record<string, unknown>;
  const keys = Object.keys(left);
  if (keys.length !== Object.keys(right).length) return false;
  return keys.every((key) => key in right && sameValue(left[key], right[key]));
}

/**
 * Two sets of form values carry the same content when every field has the
 * same value.
 */
function sameValues(a: FormValues, b: FormValues): boolean {
  const names = new Set([...Object.keys(a), ...Object.keys(b)]);
  for (const name of names) {
    if (ownFieldValue(a, name) !== ownFieldValue(b, name)) return false;
  }
  return true;
}

/**
 * A document is dirty when it differs from the state it was opened in.
 *
 * Undoing back to the opening state therefore clears the indicator again.
 */
export function isDirty(doc: DocumentState | null): boolean {
  if (!doc) return false;
  const current: Snapshot = {
    order: doc.order,
    selection: doc.selection,
    formValues: doc.formValues,
    formTabOrder: doc.formTabOrder,
    metadata: doc.metadata,
    stripMetadata: doc.stripMetadata,
    outline: doc.outline,
  };
  return !sameContent(current, doc.initial);
}
