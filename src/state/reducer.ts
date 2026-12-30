import { applyDocument, snapshot } from './document';
import { ownFieldValue } from '../core/acroform';
import { normalizeHeaderFooter } from '../core/headerFooter';
import { EMPTY_METADATA } from '../core/metadata';
import { normalizeWatermark } from '../core/watermark';
import type { PdfMetadata } from '../core/metadata';
import type { Action, DocumentState, SessionState } from './types';
import { keepCase } from './keepReducer';
import { initialState } from './initialState';

export { initialState } from './initialState';

/** Rewrites one document inside the state, leaving every other document alone. */
function withDoc(
  state: SessionState,
  id: string,
  update: (doc: DocumentState) => DocumentState,
): SessionState {
  const doc = state.docs[id];
  if (!doc) return state;
  return { ...state, docs: { ...state.docs, [id]: update(doc) } };
}

/** Applies a change to the active document and records it on the undo stack. */
function mutate(
  state: SessionState,
  update: (doc: DocumentState) => Omit<DocumentState, 'past' | 'future'>,
): SessionState {
  const id = state.activeDocId;
  if (!id) return state;
  return withDoc(state, id, (doc) => {
    const next = update(doc);
    const past = [...doc.past, snapshot(doc)].slice(-50);
    return { ...next, past, future: [] };
  });
}

export function reducer(state: SessionState, action: Action): SessionState {
  // The kept work and the work waiting for a password have their cases of their own.
  const kept = keepCase(state, action);
  if (kept) return kept;

  switch (action.type) {
    case 'doc/open': {
      const { doc } = action;
      // The state the document was opened in is the reference for the dirty check.
      const opened: DocumentState = { ...doc, initial: snapshot(doc) };
      return {
        ...state,
        docs: { ...state.docs, [doc.id]: opened },
        order: state.order.includes(doc.id) ? state.order : [...state.order, doc.id],
        activeDocId: doc.id,
        // The hits belong to the document they were found in; the document the
        // workbench turns to starts with a search of its own.
        search: initialState.search,
        error: null,
      };
    }

    case 'doc/close': {
      const docs = { ...state.docs };
      delete docs[action.id];
      const order = state.order.filter((id) => id !== action.id);
      const activeDocId = state.activeDocId === action.id ? (order[0] ?? null) : state.activeDocId;
      return {
        ...state,
        docs,
        order,
        activeDocId,
        // Only the change of the active document takes the search and export password
        // away; a document closed in the background leaves them standing.
        search: state.activeDocId === activeDocId ? state.search : initialState.search,
        mergeQueue: state.mergeQueue.filter((entry) => entry.docId !== action.id),
        exportPassword: state.activeDocId === action.id ? '' : state.exportPassword,
      };
    }

    case 'doc/activate':
      if (state.activeDocId === action.id) return state;
      // The hits belong to the document they were found in.
      return { ...state, activeDocId: action.id, search: initialState.search };

    case 'doc/saved':
      // An export is a save: the content that was written is the new reference.
      return withDoc(state, action.id, (doc) => ({ ...doc, initial: action.saved }));

    case 'exportWarning/set':
      // An export that carried everything takes the message away.
      return {
        ...state,
        exportWarning: action.losses && action.losses.length > 0 ? action.losses : null,
      };

    case 'exportBlackInk/set':
      return { ...state, exportBlackInkOnly: action.blackInkOnly };

    case 'exportRunning/set':
      return {
        ...state,
        exportRunning: action.running,
        exportProgress: action.running ? state.exportProgress : null,
      };

    case 'exportProgress/set':
      return { ...state, exportProgress: action.progress };

    case 'drawStrokeWidth/set':
      return { ...state, drawStrokeWidth: action.width };

    case 'measureConfig/set':
      return {
        ...state,
        measureUnit: action.unit ?? state.measureUnit,
        measureScaleRatio: action.scaleRatio ?? state.measureScaleRatio,
      };

    case 'insertPreset/set':
      return { ...state, insertPagePreset: action.preset };

    case 'headerFooter/set':
      return {
        ...state,
        headerFooter: normalizeHeaderFooter({
          ...state.headerFooter,
          ...action.config,
          slots: { ...state.headerFooter.slots, ...(action.config.slots ?? {}) },
        }),
      };

    case 'exportMetrics/set':
      return { ...state, exportMetrics: action.metrics };

    case 'doc/undo':
      return withDoc(state, state.activeDocId ?? '', (doc) => {
        const previous = doc.past[doc.past.length - 1];
        if (!previous) return doc;
        return {
          ...doc,
          ...previous,
          past: doc.past.slice(0, -1),
          future: [snapshot(doc), ...doc.future].slice(0, 50),
        };
      });

    case 'doc/redo':
      return withDoc(state, state.activeDocId ?? '', (doc) => {
        const next = doc.future[0];
        if (!next) return doc;
        return {
          ...doc,
          ...next,
          past: [...doc.past, snapshot(doc)].slice(-50),
          future: doc.future.slice(1),
        };
      });

    case 'tool/set':
      return { ...state, tool: action.tool };

    case 'color/set':
      return { ...state, color: action.color };

    case 'noteColor/set':
      return { ...state, noteColor: action.color };

    case 'size/set':
      return { ...state, fontSize: action.fontSize };

    case 'burn/text':
      return { ...state, burnText: action.text };

    case 'burn/subline':
      return { ...state, burnSubline: action.subline };

    case 'burn/color':
      return { ...state, burnColor: action.color };

    case 'zoom/set':
      return { ...state, zoom: action.zoom, zoomMode: action.mode };

    case 'layout/set':
      return { ...state, twoPages: action.twoPages, coverPage: action.coverPage };

    case 'panel/toggle':
      return action.panel === 'rail'
        ? { ...state, railOpen: !state.railOpen }
        : { ...state, inspectorOpen: !state.inspectorOpen };

    case 'merge/set':
      return { ...state, mergeQueue: action.entries };

    case 'search/set':
      return {
        ...state,
        search: {
          query: action.query,
          matches: action.matches,
          cursor: action.matches.length ? 0 : -1,
        },
      };

    case 'search/move': {
      const { matches, cursor } = state.search;
      if (matches.length === 0) return state;
      const next = (cursor + action.delta + matches.length) % matches.length;
      return { ...state, search: { ...state.search, cursor: next } };
    }

    case 'signature/set':
      return { ...state, pendingSignature: action.draft };

    case 'doc/outline/set':
      // The bookmarks are read from the opened file, so they belong in the initial baseline.
      return withDoc(state, action.id, (doc) => ({
        ...doc,
        outline: action.outline,
        initial: { ...doc.initial, outline: action.outline },
      }));

    case 'bates/set':
      return { ...state, bates: { ...state.bates, ...action.config } };

    case 'bates/toggle':
      return { ...state, batesEnabled: action.enabled };

    case 'bates/scope':
      return { ...state, batesScope: action.scope };

    case 'watermark/set':
      // The configuration is normalized, so the state can never hold a size
      // or an angle that the panel cannot show.
      return {
        ...state,
        watermark: normalizeWatermark({ ...state.watermark, ...action.config }),
      };

    case 'watermark/toggle':
      return { ...state, watermarkEnabled: action.enabled };

    case 'doc/metadata/strip':
      return mutate(state, (doc) => ({
        ...doc,
        metadata: { ...EMPTY_METADATA },
        stripMetadata: true,
      }));

    case 'doc/metadata/restore':
      return mutate(state, (doc) => ({
        ...doc,
        metadata: { ...doc.initial.metadata },
        stripMetadata: false,
      }));

    case 'form/flatten':
      return { ...state, flattenForms: action.flatten };

    case 'form/tabOrderOverlay':
      return { ...state, showFormTabOrder: action.show };

    case 'pdfa/set':
      return { ...state, pdfaMode: action.mode };

    case 'compression/set':
      return { ...state, compression: action.preset };

    case 'exportPassword/set':
      return { ...state, exportPassword: action.password };

    case 'exportPermissions/set':
      return { ...state, exportPermissions: { ...state.exportPermissions, ...action.permissions } };

    case 'exportSanitize/set':
      return { ...state, sanitizeOnExport: action.sanitize };

    case 'error/set':
      return { ...state, error: action.message };

    default: {
      const id = state.activeDocId;
      if (!id) return state;
      const doc = state.docs[id];
      if (!doc) return state;

      const next = applyDocument(doc, action);
      if (!next) return state;

      // Only a change of the content belongs on the undo stack; a selection
      // is navigation and must not push a snapshot.
      if (action.type === 'doc/select' || action.type === 'doc/active') {
        return withDoc(state, id, () => next);
      }

      // A field the user is still typing into is one change, not one per
      // keystroke: the undo of a name should take the whole name back.
      if (action.type === 'doc/form/set') {
        const before = ownFieldValue(doc.formValues, action.name);
        if (before === action.value) return state;
        const last = doc.past[doc.past.length - 1];
        if (last && ownFieldValue(last.formValues, action.name) !== before) {
          return { ...state, docs: { ...state.docs, [id]: { ...next, future: [] } } };
        }
      }

      // The same holds for a title that is typed letter by letter.
      if (action.type === 'doc/metadata/set') {
        const fields = Object.keys(action.patch) as (keyof PdfMetadata)[];
        const changed = fields.some((field) => doc.metadata[field] !== action.patch[field]);
        if (!changed) return state;

        const last = doc.past[doc.past.length - 1];
        const typing = fields.some(
          (field) => last && last.metadata[field] !== doc.metadata[field],
        );
        if (typing) {
          return { ...state, docs: { ...state.docs, [id]: { ...next, future: [] } } };
        }
      }

      return mutate(state, () => next);
    }
  }
}
