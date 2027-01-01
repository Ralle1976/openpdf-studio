/**
 * The record of the unsaved work: made from the session, and laid back over a
 * file (§2.13).
 */
import { DEFAULT_HEADER_FOOTER } from '../core/headerFooter';
import type { HeaderFooterConfig } from '../core/headerFooter';
import { ROTATIONS } from '../core/types';
import type { PageEntry } from '../core/types';
import type { OutlineEntry } from '../core/outline';
import { ENGLISH_KEEP_WORDS, KEPT_VERSION, keepReason } from '../core/keep';
import type { KeptDocument, KeptNotice, KeptSession, KeepWords } from '../core/keep';
import { sanitizeDocumentName } from '../core/keptRecord';
import { cloneFormValues } from '../core/formValues';
import { copyEntry, snapshot } from './document';
import type { OpenedDocument } from './opening';
import { activeDocument, isDirty } from './selectors';
import type { DocumentState, SessionState } from './types';

/** The documents that carry a change, in load order. */
export function unsavedDocuments(state: SessionState): DocumentState[] {
  return state.order.flatMap((id) => {
    const doc = state.docs[id];
    return doc && isDirty(doc) ? [doc] : [];
  });
}

function headerFooterCustomized(config: HeaderFooterConfig): boolean {
  if (config.enabled) return true;
  if (
    config.fontSize !== DEFAULT_HEADER_FOOTER.fontSize ||
    config.color !== DEFAULT_HEADER_FOOTER.color ||
    config.marginX !== DEFAULT_HEADER_FOOTER.marginX ||
    config.marginY !== DEFAULT_HEADER_FOOTER.marginY ||
    config.pageRange !== DEFAULT_HEADER_FOOTER.pageRange
  ) {
    return true;
  }
  return (Object.keys(DEFAULT_HEADER_FOOTER.slots) as (keyof HeaderFooterConfig['slots'])[]).some(
    (slot) => config.slots[slot] !== DEFAULT_HEADER_FOOTER.slots[slot],
  );
}

function cloneOutline(entries: readonly OutlineEntry[]): OutlineEntry[] {
  return entries.map((entry) => ({
    ...entry,
    children: cloneOutline(entry.children),
  }));
}

/**
 * The record of the unsaved work; null while no document carries a change and
 * nothing waits.
 *
 * `carried` is work kept on a sealed file that waits for its password (§4.22):
 * the record keeps naming it, so that no write sweeps its file and the next
 * start hands the work over again. It stands behind the changed documents,
 * and is none of the active ones.
 */
export function keptSession(
  state: SessionState,
  unkept: readonly string[],
  keyOf: (id: string) => string,
  carried: readonly KeptDocument[] = [],
): KeptSession | null {
  const documents = unsavedDocuments(state).filter((doc) => !unkept.includes(doc.id));
  if (documents.length === 0 && carried.length === 0) return null;

  // The active document is the one of the record, whichever else is open.
  const index = documents.findIndex((doc) => doc.id === state.activeDocId);
  return {
    version: KEPT_VERSION,
    savedAt: Date.now(),
    active: index === -1 ? null : index,
    export: {
      bates: state.bates,
      batesEnabled: state.batesEnabled,
      batesScope: state.batesScope,
      flattenForms: state.flattenForms,
      watermark: state.watermark,
      watermarkEnabled: state.watermarkEnabled,
      ...(headerFooterCustomized(state.headerFooter) ? { headerFooter: state.headerFooter } : {}),
    },
    documents: [
      ...documents.map((doc) => ({
        name: sanitizeDocumentName(doc.name),
        sizeBytes: doc.sizeBytes,
        file: keyOf(doc.id),
        active: doc.active,
        order: doc.order,
        formValues: doc.formValues,
        ...(doc.formTabOrder ? { formTabOrder: doc.formTabOrder } : {}),
        metadata: doc.metadata,
        stripMetadata: doc.stripMetadata,
        ...(doc.outline.length > 0 || (doc.initial.outline?.length ?? 0) > 0
          ? { outline: cloneOutline(doc.outline) }
          : {}),
      })),
      ...carried,
    ],
  };
}

/** The kept work on sealed files whose copies stand in the slot of this browser: every record names them (§4.22). */
export function waitingKept(state: SessionState): KeptDocument[] {
  return state.waiting.flatMap((entry) => (entry.inSlot ? [entry.kept] : []));
}

/** Whether every page of the kept order has its place in the document. */
function fits(pageCount: number, order: PageEntry[]): boolean {
  if (order.length === 0) return false;
  const turns: readonly number[] = ROTATIONS;
  const slots = new Set<string>();
  const marks = new Set<string>();
  const inks = new Set<string>();
  const fields = new Set<string>();
  const textEdits = new Set<string>();
  const drawings = new Set<string>();
  const measurements = new Set<string>();

  const fresh = (seen: Set<string>, id: string): boolean => {
    if (seen.has(id)) return false;
    seen.add(id);
    return true;
  };
  return order.every(
    (entry) =>
      entry.sourceIndex < pageCount &&
      turns.includes(entry.rotation) &&
      fresh(slots, entry.id) &&
      entry.markups.every((markup) => fresh(marks, markup.id)) &&
      entry.burns.every((burn) => fresh(inks, burn.id)) &&
      (entry.fields ?? []).every((field) => fresh(fields, field.id)) &&
      (entry.textEdits ?? []).every((edit) => fresh(textEdits, edit.id)) &&
      (entry.drawings ?? []).every((drawing) => fresh(drawings, drawing.id)) &&
      (entry.measurements ?? []).every((measurement) => fresh(measurements, measurement.id)),
  );
}

/**
 * Lays the kept work over a freshly opened document: the pages in their kept
 * order with their ink, the form values and the properties. The result is
 * unsaved against the file, as the work was when it was kept. Null when the
 * work does not fit the document.
 */
export function applyKeptWork(doc: DocumentState, kept: KeptDocument): DocumentState | null {
  if (!fits(doc.pageCount, kept.order)) return null;
  return {
    ...doc,
    order: kept.order.map(copyEntry),
    selection: [],
    anchor: null,
    active: Math.min(Math.max(kept.active, 0), kept.order.length - 1),
    formValues: cloneFormValues(kept.formValues),
    ...(kept.formTabOrder ? { formTabOrder: [...kept.formTabOrder] } : {}),
    metadata: { ...kept.metadata },
    stripMetadata: kept.stripMetadata,
    outline: kept.outline ? cloneOutline(kept.outline) : doc.outline,
  };
}

/**
 * The document a file just opened as, with the work that was kept on it: the
 * file is what the work is unsaved against. Null when the work does not fit
 * the document.
 */
export function keptOnOpened(opened: OpenedDocument, kept: KeptDocument): DocumentState | null {
  const fresh: DocumentState = { ...opened.doc, outline: opened.outline, initial: snapshot(opened.doc) };
  return applyKeptWork(fresh, kept);
}

/**
 * What the record holds, by reference: another signature means the record in
 * the slot is behind the session. The page the user is on is not part of it:
 * a change of the page alone does not ask for the slot again.
 */
export function workSignature(state: SessionState): unknown[] {
  return [
    state.activeDocId,
    state.bates,
    state.batesEnabled,
    state.batesScope,
    state.flattenForms,
    state.watermark,
    state.watermarkEnabled,
    state.headerFooter,
    ...unsavedDocuments(state).flatMap((doc) => [
      doc.id,
      doc.source,
      doc.order,
      doc.formValues,
      doc.formTabOrder,
      doc.metadata,
      doc.stripMetadata,
      doc.outline,
    ]),
    // The work a record carries on a sealed file is part of what the slot holds (§4.22).
    ...waitingKept(state).flatMap((kept) => [kept.file, kept.name]),
  ];
}

/** The page the user was on in each unsaved document. */
export function whereSignature(state: SessionState): number[] {
  return unsavedDocuments(state).map((doc) => doc.active);
}

export function sameSignature(a: readonly unknown[], b: readonly unknown[]): boolean {
  return a.length === b.length && a.every((value, index) => value === b[index]);
}

export interface KeepWarning {
  text: string;
  reason: string;
}

/** The warning that the changes of the active document are not kept; null while they are. */
export function keepWarning(
  state: SessionState,
  words: KeepWords = ENGLISH_KEEP_WORDS,
): KeepWarning | null {
  const doc = activeDocument(state);
  if (!doc || !isDirty(doc)) return null;

  const reasons = [
    state.keep.unkept.includes(doc.id) ? words.couldNotKeep(doc.name) : '',
    keepReason(state.keep.status, words) ?? '',
  ].filter((reason) => reason.length > 0);
  return reasons.length === 0 ? null : { text: words.notKept, reason: reasons.join(' ') };
}

/** Whether the changes of the active document are kept in this browser. */
export function isKept(state: SessionState): boolean {
  const doc = activeDocument(state);
  return doc !== null && isDirty(doc) && state.keep.status === 'on' && !state.keep.unkept.includes(doc.id);
}

/** Whether leaving the page now would cost work: the browser is asked to say so. */
export function needsLeaveGuard(state: SessionState): boolean {
  const unsaved = unsavedDocuments(state);
  return (
    unsaved.length > 0 &&
    (state.keep.status !== 'on' || unsaved.some((doc) => state.keep.unkept.includes(doc.id)))
  );
}

/** Whether the browser holds a copy of unsaved work: turning the keeping off asks first. */
export function keepsWork(state: SessionState): boolean {
  const { status, unkept } = state.keep;
  return (
    ((status === 'on' || status === 'storing' || status === 'restoring') &&
      unsavedDocuments(state).some((doc) => !unkept.includes(doc.id))) ||
    // Work that waits for its password stands kept in the browser until it comes back (§4.22).
    waitingKept(state).length > 0
  );
}

/** The notice as the workbench shows it: a document that closed is no longer named in it. */
export function keptNotice(state: SessionState): KeptNotice | null {
  const { notice } = state;
  if (!notice) return null;
  const restored = notice.restored.filter((entry) => state.docs[entry.id]);
  const dropped = notice.dropped ?? [];
  if (restored.length === 0 && notice.lost.length === 0 && !notice.unreadable && dropped.length === 0) {
    return null;
  }
  return restored.length === notice.restored.length ? notice : { ...notice, restored };
}
