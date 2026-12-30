import { useCallback, useMemo } from 'react';

import { uid } from '../core/ids';
import { invertSelection, selectAll, selectOne, selectRange, toggleSelection } from '../core/selection';
import { searchDocument } from '../core/search';
import { resolveMarkupKind } from '../core/markup';
import { nextFieldName, RADIO_DEFAULT_OPTIONS } from '../core/acroform';
import type { BurnLayer, FieldKind, Markup, MarkupKind, PlacedField, Point, Quad, Rect, TextEdit } from '../core/types';
import type { DrawingKind, DrawingMark } from '../core/drawing';
import type { DistanceMeasurement } from '../core/measure';
import {
  addOutlineEntry,
  deleteOutlineEntry,
  indentOutlineEntry,
  moveOutlineEntry,
  outdentOutlineEntry,
  renameOutlineEntry,
} from '../core/outlineEdit';
import { PdfError } from '../pdf/document';
import { pageText } from '../pdf/textIndex';
import { clearQuestion, closeQuestion, switchQuestion, throwAwayQuestion } from './confirmQuestions';
import { useSession } from './context';
import { describeError } from './describeError';
import type { ClearOutcome } from './keeper';
import { signatureVaultStore } from './signatureVaultStore';
import { useExportActions } from './exportActions';
import { downloadSessionFile } from './delivery';
import { keepsWork, keptNotice, unsavedDocuments, waitingKept } from './keepRecord';
import { useOpeningActions } from './openingActions';
import { useOrganizeActions } from './organizeActions';
import { buildSessionFile } from './sessionFile';
import { activeDocument, isDirty } from './selectors';
import type { Action } from './types';

/** The actions that write a file. */
export type ExportActions = ReturnType<typeof useExportActions>;

/**
 * The actions that write a file, with every failure reported in the banner.
 *
 * A file that is not written and no message is a workbench that looks broken:
 * the buyer clicks *Export* and nothing happens, and nothing tells them why.
 */
export function reportFailures(
  dispatch: (action: Action) => void,
  files: ExportActions,
): ExportActions {
  const report = (failure: unknown) => {
    // A cancelled export was the user's choice, not a write that failed.
    if (failure instanceof DOMException && failure.name === 'AbortError') return;
    dispatch({
      type: 'error/set',
      message:
        failure instanceof PdfError ? describeError(failure) : 'The file could not be written.',
    });
  };

  return {
    ...files,
    exportWorking: () => files.exportWorking().catch(report),
    exportSelection: () => files.exportSelection().catch(report),
    exportRange: (expression: string) => files.exportRange(expression).catch(report),
    splitDocument: (separator: string) => files.splitDocument(separator).catch(report),
    extractPages: (expression: string) => files.extractPages(expression).catch(report),
    splitRanges: (expression: string) => files.splitRanges(expression).catch(report),
    splitEqualChunks: (pagesPerChunk: number, asZip?: boolean) =>
      files.splitEqualChunks(pagesPerChunk, asZip).catch(report),
    exportPageImages: (
      format: 'png' | 'jpeg',
      options?: { dpi?: 150 | 300; scope?: 'all' | 'selected'; zip?: boolean },
    ) => files.exportPageImages(format, options).catch(report),
    exportTextDocument: (format: 'txt' | 'md') => files.exportTextDocument(format).catch(report),
    printWorking: () => files.printWorking().catch(report),
    mergeDocuments: (ranges: Record<string, string>, order?: string[]) =>
      files.mergeDocuments(ranges, order).catch(report),
  };
}

/**
 * The actions of the session: marking a document up and choosing the pages
 * that are worked on. The actions that open files live in `useOpeningActions`,
 * the ones that write files in `useExportActions`.
 */
export function useActions() {
  const { state, dispatch, keeper } = useSession();
  const files = useExportActions();
  const opening = useOpeningActions();
  const organize = useOrganizeActions();
  const guarded = useMemo(() => reportFailures(dispatch, files), [dispatch, files]);

  // The document switcher and the shortcut both end here, so both ask.
  const closeDocument = useCallback(
    (id: string) => {
      const doc = state.docs[id];
      if (doc && isDirty(doc) && !window.confirm(closeQuestion(doc.name))) return;
      dispatch({ type: 'doc/close', id });
    },
    [dispatch, state.docs],
  );

  /**
   * Throws the kept work away: the brought-back documents close, the unreadable
   * record is cleared, and work that waits for its password goes with its copy.
   */
  const discardKept = useCallback(() => {
    const waiting = waitingKept(state).map((kept) => kept.name);
    if (waiting.length > 0) {
      // Nothing but the copy in the browser holds this work.
      if (!window.confirm(throwAwayQuestion(waiting.join(', ')))) return;
      dispatch({ type: 'sealed/clear' });
    }
    const notice = keptNotice(state);
    if (!notice) return;
    if (notice.unreadable) {
      if (window.confirm('Throw away the work kept from the last session? It could not be read, and what it holds is lost.')) {
        keeper.discardUnreadable();
      }
      return;
    }
    const docs = notice.restored.flatMap(({ id }) => state.docs[id] ?? []);
    if (docs.some(isDirty) && !window.confirm(closeQuestion(docs.length === 1 ? docs[0]!.name : `${docs.length} documents`))) {
      return;
    }
    for (const { id } of docs) dispatch({ type: 'doc/close', id });
    dispatch({ type: 'notice/set', notice: null });
  }, [dispatch, keeper, state]);

  /** Throws the switch of the keeping (§4.20); a tab that keeps a copy or saved signatures asks first. */
  const setKeepingOff = useCallback(
    (off: boolean) => {
      const waiting = waitingKept(state).map((kept) => kept.name);
      const hasSignatures = signatureVaultStore.getState().items.length > 0;
      if (off && (keepsWork(state) || hasSignatures) && !window.confirm(switchQuestion(waiting))) return;
      if (off) void keeper.turnOff();
      else keeper.turnOn();
    },
    [keeper, state],
  );

  /**
   * Closes every document and empties the keeping in one click (§2.14): the
   * browser is left without anything of the session. Work that stands nowhere
   * else is asked about first; the keeping is emptied before the documents
   * close, so no write of a closing document lands in the slot.
   */
  const clearAll = useCallback(async (): Promise<ClearOutcome | null> => {
    const notice = keptNotice(state);
    const waiting = waitingKept(state).map((kept) => kept.name);
    const hasSignatures = signatureVaultStore.getState().items.length > 0;
    const asks =
      unsavedDocuments(state).length > 0 ||
      (notice !== null && notice.unreadable) ||
      waiting.length > 0 ||
      hasSignatures;
    if (asks && !window.confirm(clearQuestion(waiting))) return null;
    // The keeper owns the sweep of the browser: it empties the slot, the
    // vault and the counts of the exports in one awaited run. A second clear
    // of the vault here would queue a second delete request behind the first.
    dispatch({ type: 'exportPassword/set', password: '' });
    let outcome: ClearOutcome = 'sweep-failed';
    try {
      outcome = await keeper.clearAll();
    } catch {
      outcome = 'sweep-failed';
    }
    for (const id of Object.keys(state.docs)) dispatch({ type: 'doc/close', id });
    dispatch({ type: 'notice/set', notice: null });
    dispatch({ type: 'error/set', message: null });
    return outcome;
  }, [dispatch, keeper, state]);

  const addMarkup = useCallback(
    (pageId: string, kind: MarkupKind, rect: Rect, quads: Quad[], text = '', author = 'Studio'): Markup => {
      const resolved = resolveMarkupKind(kind, quads);
      const markup: Markup = {
        id: uid('mk'),
        kind: resolved,
        rect,
        // The strokes take the ink swatch; sticky notes take `state.noteColor`
        // (defaulting to interface teal `NOTE_INK.color`, §4.7).
        color: resolved === 'note' ? state.noteColor : state.color,
        opacity: 1,
        text,
        author,
        quads,
      };
      dispatch({ type: 'doc/markup/add', pageId, markup });
      return markup;
    },
    [dispatch, state.color, state.noteColor],
  );

  const addBurn = useCallback(
    (layer: BurnLayer): BurnLayer => {
      dispatch({ type: 'doc/burn/add', layer });
      return layer;
    },
    [dispatch],
  );

  const redactAllSearchHits = useCallback((): number => {
    const doc = activeDocument(state);
    if (!doc || state.search.matches.length === 0) return 0;
    const layers: BurnLayer[] = [];
    const seen = new Set<string>();
    const keyOf = (pageId: string, rect: Rect) =>
      `${pageId}:${Math.round(rect.x * 2)}:${Math.round(rect.y * 2)}:${Math.round(rect.width * 2)}:${Math.round(rect.height * 2)}`;

    for (const entry of doc.order) {
      for (const burn of entry.burns) {
        if (burn.kind === 'redaction') seen.add(keyOf(entry.id, burn.rect));
      }
    }

    for (const match of state.search.matches) {
      if (match.rect.width <= 0 || match.rect.height <= 0) continue;
      for (const entry of doc.order) {
        if (entry.deleted || entry.sourceIndex !== match.pageIndex) continue;
        const key = keyOf(entry.id, match.rect);
        if (seen.has(key)) continue;
        seen.add(key);
        layers.push({
          id: uid('burn'),
          pageId: entry.id,
          kind: 'redaction',
          rect: { ...match.rect },
          text: '',
          color: '#000000',
          fontSize: 12,
          angle: 0,
          opacity: 1,
          strokes: [],
          author: '',
        });
      }
    }

    if (layers.length > 0) {
      dispatch({ type: 'doc/burn/addBatch', layers });
    }
    return layers.length;
  }, [dispatch, state]);

  // The name of a new field stays clear of the names the document carries
  // already — the fields of the source and the fields the workbench authored.
  const addField = useCallback(
    (pageId: string, kind: FieldKind, rect: Rect): PlacedField => {
      const doc = activeDocument(state);
      const names = [
        ...(doc?.formFields ?? []).map((field) => field.name),
        ...(doc?.order ?? []).flatMap((entry) =>
          (entry.fields ?? []).map((field) => field.name),
        ),
      ];
      const baseName =
        kind === 'text'
          ? 'Text field'
          : kind === 'checkbox'
            ? 'Checkbox'
            : kind === 'dropdown'
              ? 'Dropdown'
              : kind === 'radio'
                ? 'Radio group'
                : 'Signature';
      const field: PlacedField = {
        id: uid('field'),
        kind,
        name: nextFieldName(names, baseName),
        options:
          kind === 'radio'
            ? [...RADIO_DEFAULT_OPTIONS]
            : kind === 'dropdown'
              ? ['Option A', 'Option B', 'Option C']
              : [],
        rect,
      };
      dispatch({ type: 'doc/field/add', pageId, field });
      return field;
    },
    [dispatch, state],
  );

  const updateField = useCallback(
    (id: string, patch: Partial<PlacedField>) => {
      dispatch({ type: 'doc/field/update', id, patch });
    },
    [dispatch],
  );

  const removeField = useCallback(
    (id: string) => {
      dispatch({ type: 'doc/field/remove', id });
    },
    [dispatch],
  );

  const addTextEdit = useCallback(
    (pageId: string, edit: TextEdit) => {
      dispatch({ type: 'doc/textEdit/add', pageId, edit });
    },
    [dispatch],
  );

  const updateTextEdit = useCallback(
    (id: string, patch: Partial<TextEdit>) => {
      dispatch({ type: 'doc/textEdit/update', id, patch });
    },
    [dispatch],
  );

  const removeTextEdit = useCallback(
    (id: string) => {
      dispatch({ type: 'doc/textEdit/remove', id });
    },
    [dispatch],
  );

  const addDrawing = useCallback(
    (
      pageId: string,
      kind: DrawingKind,
      start: Point,
      end: Point,
      strokes: Point[][] = [],
    ): DrawingMark => {
      const drawing: DrawingMark = {
        id: uid('draw'),
        kind,
        start,
        end,
        strokes,
        color: state.color,
        strokeWidth: state.drawStrokeWidth,
        opacity: 1,
      };
      dispatch({ type: 'doc/drawing/add', pageId, drawing });
      return drawing;
    },
    [dispatch, state.color, state.drawStrokeWidth],
  );

  const removeDrawing = useCallback(
    (id: string) => dispatch({ type: 'doc/drawing/remove', id }),
    [dispatch],
  );

  const addMeasurement = useCallback(
    (pageId: string, start: Point, end: Point): DistanceMeasurement => {
      const measurement: DistanceMeasurement = {
        id: uid('meas'),
        start,
        end,
        unit: state.measureUnit,
        scaleRatio: state.measureScaleRatio,
        color: state.burnColor,
      };
      dispatch({ type: 'doc/measure/add', pageId, measurement });
      return measurement;
    },
    [dispatch, state.burnColor, state.measureScaleRatio, state.measureUnit],
  );

  const removeMeasurement = useCallback(
    (id: string) => dispatch({ type: 'doc/measure/remove', id }),
    [dispatch],
  );

  const addBookmark = useCallback(
    (title?: string, afterId?: string | null) => {
      const doc = activeDocument(state);
      if (!doc) return null;
      const entry = doc.order[doc.active];
      const pageIndex = entry ? entry.sourceIndex : 0;
      const label = title?.trim() || `Page ${doc.active + 1}`;
      const result = addOutlineEntry(doc.outline, label, pageIndex, afterId);
      dispatch({ type: 'doc/outline/edit', outline: result.entries });
      return result.created;
    },
    [dispatch, state],
  );

  const renameBookmark = useCallback(
    (id: string, title: string) => {
      const doc = activeDocument(state);
      if (!doc) return;
      dispatch({ type: 'doc/outline/edit', outline: renameOutlineEntry(doc.outline, id, title) });
    },
    [dispatch, state],
  );

  const deleteBookmark = useCallback(
    (id: string) => {
      const doc = activeDocument(state);
      if (!doc) return;
      dispatch({ type: 'doc/outline/edit', outline: deleteOutlineEntry(doc.outline, id) });
    },
    [dispatch, state],
  );

  const moveBookmark = useCallback(
    (id: string, direction: 'up' | 'down') => {
      const doc = activeDocument(state);
      if (!doc) return;
      dispatch({ type: 'doc/outline/edit', outline: moveOutlineEntry(doc.outline, id, direction) });
    },
    [dispatch, state],
  );

  const indentBookmark = useCallback(
    (id: string) => {
      const doc = activeDocument(state);
      if (!doc) return;
      dispatch({ type: 'doc/outline/edit', outline: indentOutlineEntry(doc.outline, id) });
    },
    [dispatch, state],
  );

  const outdentBookmark = useCallback(
    (id: string) => {
      const doc = activeDocument(state);
      if (!doc) return;
      dispatch({ type: 'doc/outline/edit', outline: outdentOutlineEntry(doc.outline, id) });
    },
    [dispatch, state],
  );

  const selectOnly = useCallback(
    (position: number) => {
      dispatch({ type: 'doc/select', selection: selectOne([], position), anchor: position });
    },
    [dispatch],
  );

  const toggleAt = useCallback(
    (position: number) => {
      const doc = activeDocument(state);
      if (!doc) return;
      dispatch({ type: 'doc/select', selection: toggleSelection(doc.selection, position), anchor: position });
    },
    [dispatch, state],
  );

  const selectBetween = useCallback(
    (position: number) => {
      const doc = activeDocument(state);
      if (!doc) return;
      // The anchor stays where the last plain or toggling click put it: a
      // second ranged step widens or shrinks the range from the same page
      // instead of sliding a window of two pages along the document.
      const anchor = doc.anchor ?? doc.active;
      dispatch({ type: 'doc/select', selection: selectRange(doc.selection, anchor, position), anchor });
    },
    [dispatch, state],
  );

  const selectEverything = useCallback(() => {
    const doc = activeDocument(state);
    if (!doc) return;
    dispatch({ type: 'doc/select', selection: selectAll(doc.order.length), anchor: doc.active });
  }, [dispatch, state]);

  const invert = useCallback(() => {
    const doc = activeDocument(state);
    if (!doc) return;
    dispatch({
      type: 'doc/select',
      selection: invertSelection(doc.selection, doc.order.length),
      anchor: doc.active,
    });
  }, [dispatch, state]);

  const runSearch = useCallback(
    async (query: string) => {
      const doc = activeDocument(state);
      const trimmed = query.trim();
      if (!doc || trimmed.length === 0) {
        dispatch({ type: 'search/set', query: trimmed, matches: [] });
        return;
      }
      const text = await pageText(doc.viewer, doc.pageCount);
      const liveSourceIndexes = new Set(
        doc.order.filter((entry) => !entry.deleted).map((entry) => entry.sourceIndex),
      );
      const matches = searchDocument(text, trimmed).filter((match) =>
        liveSourceIndexes.has(match.pageIndex),
      );
      dispatch({ type: 'search/set', query: trimmed, matches });
    },
    [dispatch, state],
  );

  /**
   * Writes the session into one file (§2.17): the record of the unsaved work
   * and the file of every document of the record, the work that waits for its
   * password among them. Nothing is written while no document carries a
   * change and nothing waits.
   */
  const saveSession = useCallback(async () => {
    try {
      const saved = await buildSessionFile(state);
      if (!saved) return;
      downloadSessionFile(saved.bytes, saved.name);
    } catch (error) {
      dispatch({
        type: 'error/set',
        message: error instanceof Error ? error.message : 'The session could not be written.',
      });
    }
  }, [dispatch, state]);

  return {
    ...guarded,
    ...opening,
    ...organize,
    closeDocument,
    discardKept,
    setKeepingOff,
    clearAll,
    addMarkup,
    addBurn,
    redactAllSearchHits,
    addField,
    updateField,
    removeField,
    addTextEdit,
    updateTextEdit,
    removeTextEdit,
    addDrawing,
    removeDrawing,
    addMeasurement,
    removeMeasurement,
    addBookmark,
    renameBookmark,
    deleteBookmark,
    moveBookmark,
    indentBookmark,
    outdentBookmark,
    selectOnly,
    toggleAt,
    selectBetween,
    selectEverything,
    invert,
    runSearch,
    saveSession,
  };
}
