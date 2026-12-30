import { uid } from '../core/ids';
import { reversePageOrder } from '../core/pageOps';
import { duplicatePages, movePages, movePagesTo } from '../core/selection';
import { renameField, withFieldValue, withoutFieldValue } from '../core/acroform';
import { cloneFormValues, emptyFormValues } from '../core/formValues';
import type { BurnLayer, PageEntry, PlacedField } from '../core/types';
import { nearestLivePosition } from './selectors';
import type { Action, DocumentState, Snapshot } from './types';

/** A page slot that can be changed without touching the one it came from. */
export function copyEntry(entry: PageEntry): PageEntry {
  return {
    ...entry,
    markups: entry.markups.map((markup) => ({
      ...markup,
      quads: markup.quads.map((quad) => ({ ...quad })),
    })),
    burns: entry.burns.map((burn) => ({
      ...burn,
      strokes: burn.strokes.map((stroke) => stroke.map((point) => ({ ...point }))),
    })),
    fields: entry.fields?.map((field) => ({
      ...field,
      rect: { ...field.rect },
      options: [...field.options],
    })),
    textEdits: entry.textEdits?.map((edit) => ({
      ...edit,
      rect: { ...edit.rect },
      sourceRect: { ...edit.sourceRect },
      anchor: { ...edit.anchor },
    })),
    drawings: entry.drawings?.map((drawing) => ({
      ...drawing,
      start: { ...drawing.start },
      end: { ...drawing.end },
      strokes: drawing.strokes.map((stroke) => stroke.map((pt) => ({ ...pt }))),
    })),
    measurements: entry.measurements?.map((measurement) => ({
      ...measurement,
      start: { ...measurement.start },
      end: { ...measurement.end },
    })),
    crop: entry.crop ? { ...entry.crop } : undefined,
  };
}

/** The part of a document that undo and redo restore. */
export function snapshot(
  doc: Pick<
    DocumentState,
    'order' | 'selection' | 'formValues' | 'formTabOrder' | 'metadata' | 'stripMetadata' | 'outline'
  >,
): Snapshot {
  return {
    order: doc.order.map(copyEntry),
    selection: [...doc.selection],
    formValues: cloneFormValues(doc.formValues),
    formTabOrder: doc.formTabOrder ? [...doc.formTabOrder] : undefined,
    metadata: { ...doc.metadata },
    stripMetadata: doc.stripMetadata,
    outline: doc.outline ? doc.outline.map((entry) => ({ ...entry, children: [...entry.children] })) : undefined,
  };
}

/** The pages an operation works on: the selection, or the active page. */
export function targets(doc: DocumentState): number[] {
  return doc.selection.length ? doc.selection : [doc.active];
}

/**
 * The actions that change the content of a document.
 *
 * Every one of them is undoable, so the session reducer records a snapshot
 * before and after.
 */
export function applyDocument(doc: DocumentState, action: Action): DocumentState | null {
  switch (action.type) {
    case 'doc/select':
      return { ...doc, selection: [...action.selection], anchor: action.anchor };

    case 'doc/active':
      return { ...doc, active: action.position };

    case 'doc/crop': {
      const crops = new Map(action.crops.map((crop) => [crop.pageId, crop.rect]));
      return {
        ...doc,
        order: doc.order.map((entry) => {
          if (!crops.has(entry.id)) return entry;
          const rect = crops.get(entry.id) ?? null;
          if (rect) return { ...entry, crop: { ...rect } };
          const cleared = { ...entry };
          delete cleared.crop;
          return cleared;
        }),
      };
    }

    case 'doc/rotate': {
      const hit = new Set(targets(doc));
      return {
        ...doc,
        order: doc.order.map((entry, position) =>
          hit.has(position) ? { ...entry, rotation: (entry.rotation + action.delta + 360) % 360 } : entry,
        ),
      };
    }

    case 'doc/delete': {
      const hit = new Set(targets(doc));
      const order = doc.order.map((entry, position) => (hit.has(position) ? { ...entry, deleted: true } : entry));
      const active = order[doc.active]?.deleted ? nearestLivePosition(order, doc.active) : doc.active;
      return {
        ...doc,
        order,
        active,
        selection: [],
      };
    }

    case 'doc/restore':
      return { ...doc, order: doc.order.map((entry) => ({ ...entry, deleted: false })) };

    case 'doc/move': {
      const selection = doc.selection.length ? doc.selection : [doc.active];
      const order = movePages(doc.order, selection, action.direction);
      // Positions shift when pages move, so the selection follows the pages.
      const moved = new Set(doc.order.filter((_entry, index) => selection.includes(index)));
      const nextSelection: number[] = [];
      order.forEach((entry, position) => {
        if (moved.has(entry)) nextSelection.push(position);
      });
      return { ...doc, order, selection: nextSelection };
    }

    case 'doc/reorder': {
      const positions =
        action.positions && action.positions.length > 0 ? action.positions : [action.from];
      const order = movePagesTo(doc.order, positions, action.to);
      const selectedEntries = new Set(
        doc.selection
          .map((position) => doc.order[position])
          .filter((entry): entry is PageEntry => Boolean(entry)),
      );
      if (positions.some((position) => doc.selection.includes(position))) {
        for (const position of positions) {
          const entry = doc.order[position];
          if (entry) selectedEntries.add(entry);
        }
      }
      const nextSelection: number[] = [];
      order.forEach((entry, position) => {
        if (selectedEntries.has(entry)) nextSelection.push(position);
      });
      const activeEntry = doc.order[doc.active];
      const active = activeEntry ? Math.max(0, order.indexOf(activeEntry)) : doc.active;
      return { ...doc, order, selection: nextSelection, active };
    }

    case 'doc/duplicate': {
      const positions = doc.selection.length ? doc.selection : [doc.active];
      const result = duplicatePages(doc.order, positions, (entry) => {
        const pageId = uid('page');
        return {
          ...copyEntry(entry),
          id: pageId,
          markups: entry.markups.map((markup) => ({ ...markup, id: uid('mk') })),
          burns: entry.burns.map((burn) => ({ ...burn, id: uid('burn'), pageId })),
          fields: entry.fields?.map((field) => ({ ...field, id: uid('field') })),
          textEdits: entry.textEdits?.map((edit) => ({ ...edit, id: uid('textedit'), pageId })),
          drawings: entry.drawings?.map((drawing) => ({ ...drawing, id: uid('draw') })),
          measurements: entry.measurements?.map((m) => ({ ...m, id: uid('meas') })),
        };
      });
      return { ...doc, order: result.order, selection: result.selection };
    }

    case 'doc/reverse': {
      const reversed = reversePageOrder(doc.order, doc.active);
      return {
        ...doc,
        order: reversed.order,
        active: reversed.active,
        selection: reversed.selection,
      };
    }

    case 'doc/pages/insertAppended': {
      const at = Math.min(Math.max(0, action.atPosition), doc.order.length);
      const order = [...doc.order];
      order.splice(at, 0, ...action.inserted);
      return {
        ...doc,
        pdf: action.pdf,
        viewer: action.viewer,
        source: action.source,
        sizeBytes: action.sizeBytes,
        pageCount: action.pageCount,
        pageSizes: action.pageSizes,
        order,
        active: at,
        selection: [at],
      };
    }

    case 'doc/pages/replaceWithAppended': {
      const target = doc.order[action.position];
      if (!target) return doc;
      const order = doc.order.map((entry, idx) =>
        idx === action.position
          ? {
              ...entry,
              sourceIndex: action.appendedSourceIndex,
              rotation: 0,
              deleted: false,
              markups: [],
              burns: [],
              fields: undefined,
              textEdits: undefined,
              drawings: undefined,
              measurements: undefined,
              crop: undefined,
            }
          : entry,
      );
      return {
        ...doc,
        pdf: action.pdf,
        viewer: action.viewer,
        source: action.source,
        sizeBytes: action.sizeBytes,
        pageCount: action.pageCount,
        pageSizes: action.pageSizes,
        order,
        active: action.position,
        selection: [action.position],
      };
    }

    case 'doc/drawing/add':
      return {
        ...doc,
        order: doc.order.map((entry) =>
          entry.id === action.pageId
            ? { ...entry, drawings: [...(entry.drawings ?? []), action.drawing] }
            : entry,
        ),
      };

    case 'doc/drawing/remove':
      return {
        ...doc,
        order: doc.order.map((entry) => ({
          ...entry,
          drawings: entry.drawings?.filter((drawing) => drawing.id !== action.id),
        })),
      };

    case 'doc/measure/add':
      return {
        ...doc,
        order: doc.order.map((entry) =>
          entry.id === action.pageId
            ? { ...entry, measurements: [...(entry.measurements ?? []), action.measurement] }
            : entry,
        ),
      };

    case 'doc/measure/remove':
      return {
        ...doc,
        order: doc.order.map((entry) => ({
          ...entry,
          measurements: entry.measurements?.filter((m) => m.id !== action.id),
        })),
      };

    case 'doc/outline/edit':
      return { ...doc, outline: action.outline };

    case 'doc/markup/add':
      return {
        ...doc,
        order: doc.order.map((entry) =>
          entry.id === action.pageId ? { ...entry, markups: [...entry.markups, action.markup] } : entry,
        ),
      };

    case 'doc/markup/update':
      return {
        ...doc,
        order: doc.order.map((entry) => ({
          ...entry,
          markups: entry.markups.map((markup) =>
            markup.id === action.id ? { ...markup, ...action.patch } : markup,
          ),
        })),
      };

    case 'doc/markup/remove':
      return {
        ...doc,
        order: doc.order.map((entry) => ({
          ...entry,
          markups: entry.markups.filter((markup) => markup.id !== action.id),
        })),
      };

    case 'doc/burn/add':
      return {
        ...doc,
        order: doc.order.map((entry) =>
          entry.id === action.layer.pageId ? { ...entry, burns: [...entry.burns, action.layer] } : entry,
        ),
      };

    case 'doc/burn/addBatch': {
      if (action.layers.length === 0) return doc;
      const byPage = new Map<string, BurnLayer[]>();
      for (const layer of action.layers) {
        const list = byPage.get(layer.pageId) ?? [];
        list.push(layer);
        byPage.set(layer.pageId, list);
      }
      return {
        ...doc,
        order: doc.order.map((entry) => {
          const added = byPage.get(entry.id);
          return added ? { ...entry, burns: [...entry.burns, ...added] } : entry;
        }),
      };
    }

    case 'doc/burn/update':
      return {
        ...doc,
        order: doc.order.map((entry) => ({
          ...entry,
          burns: entry.burns.map((burn) =>
            burn.id === action.id ? { ...burn, ...action.patch } : burn,
          ),
        })),
      };

    case 'doc/burn/remove':
      return {
        ...doc,
        order: doc.order.map((entry) => ({
          ...entry,
          burns: entry.burns.filter((burn) => burn.id !== action.id),
        })),
      };

    case 'doc/field/add':
      return {
        ...doc,
        order: doc.order.map((entry) =>
          entry.id === action.pageId ? { ...entry, fields: [...(entry.fields ?? []), action.field] } : entry,
        ),
      };

    case 'doc/field/update': {
      const field = findField(doc, action.id);
      const renamed = field
        ? renameField(field.name, action.patch.name, takenNames(doc, action.id), doc.formValues)
        : null;
      return {
        ...doc,
        order: doc.order.map((entry) => ({
          ...entry,
          fields: entry.fields?.map((candidate) =>
            candidate.id === action.id
              ? { ...candidate, ...action.patch, name: renamed?.name ?? candidate.name }
              : candidate,
          ),
        })),
        formValues: renamed?.values ?? doc.formValues,
        formTabOrder:
          field && renamed && renamed.name !== field.name && doc.formTabOrder
            ? doc.formTabOrder.map((name) => (name === field.name ? renamed.name : name))
            : doc.formTabOrder,
      };
    }

    case 'doc/field/remove': {
      const removed = findField(doc, action.id);
      return {
        ...doc,
        order: doc.order.map((entry) => ({
          ...entry,
          fields: entry.fields?.filter((field) => field.id !== action.id),
        })),
        formTabOrder:
          removed && doc.formTabOrder
            ? doc.formTabOrder.filter((name) => name !== removed.name)
            : doc.formTabOrder,
      };
    }

    case 'doc/textEdit/add':
      return {
        ...doc,
        order: doc.order.map((entry) =>
          entry.id === action.pageId
            ? { ...entry, textEdits: [...(entry.textEdits ?? []), action.edit] }
            : entry,
        ),
      };

    case 'doc/textEdit/update':
      return {
        ...doc,
        order: doc.order.map((entry) => ({
          ...entry,
          textEdits: entry.textEdits?.map((edit) =>
            edit.id === action.id ? { ...edit, ...action.patch } : edit,
          ),
        })),
      };

    case 'doc/textEdit/remove':
      return {
        ...doc,
        order: doc.order.map((entry) => ({
          ...entry,
          textEdits: entry.textEdits?.filter((edit) => edit.id !== action.id),
        })),
      };

    case 'doc/form/set':
      return { ...doc, formValues: withFieldValue(doc.formValues, action.name, action.value) };

    case 'doc/form/reset':
      return { ...doc, formValues: withoutFieldValue(doc.formValues, action.name) };

    case 'doc/form/resetAll':
      return { ...doc, formValues: emptyFormValues() };

    case 'doc/form/tabOrder':
      return { ...doc, formTabOrder: [...action.order] };

    case 'doc/metadata/set':
      // Typing a property lifts the strip: the user asked for that value in
      // the file, so the export must not throw it away again.
      return {
        ...doc,
        metadata: { ...doc.metadata, ...action.patch },
        stripMetadata: false,
      };

    default:
      return null;
  }
}

/** The field the workbench authored with an id, over all the pages. */
function findField(doc: DocumentState, id: string): PlacedField | undefined {
  for (const entry of doc.order) {
    const field = (entry.fields ?? []).find((candidate) => candidate.id === id);
    if (field) return field;
  }
  return undefined;
}

/** The names the other fields of the document carry, source and authored. */
function takenNames(doc: DocumentState, id: string): string[] {
  return [
    ...doc.formFields.map((field) => field.name),
    ...doc.order.flatMap((entry) =>
      (entry.fields ?? []).filter((field) => field.id !== id).map((field) => field.name),
    ),
  ];
}
