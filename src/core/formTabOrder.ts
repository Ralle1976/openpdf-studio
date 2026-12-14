/**
 * Form field tab-order helpers (Wave 2).
 *
 * Keeps a clean ordered list of fillable field names across both source AcroForm
 * fields and workbench-authored fields, supporting list-move, numeric index jump,
 * and reading-order normalization.
 */
import type { FormField } from './acroform';
import { editableFields } from './acroform';
import { pageFormWidgets } from './formLayout';
import type { PageBox } from './frame';
import type { PageEntry, PlacedField } from './types';

export interface TabOrderItem {
  name: string;
  kind: string;
  pageNumber: number;
  source: 'form' | 'placed';
  position: number;
}

export type TabOrderPageSize = Pick<PageBox, 'width' | 'height'> & Partial<Pick<PageBox, 'x' | 'y'>>;

/** Computes natural reading order for all interactive source and authored fields. */
export function defaultTabOrder(
  formFields: readonly FormField[],
  order: readonly PageEntry[],
  pageSizes: readonly TabOrderPageSize[],
): string[] {
  const names: string[] = [];
  const seen = new Set<string>();
  const editable = editableFields(formFields);

  order.forEach((entry) => {
    if (entry.deleted) return;
    const raw = pageSizes[entry.sourceIndex];
    if (raw) {
      const box: PageBox = { x: raw.x ?? 0, y: raw.y ?? 0, width: raw.width, height: raw.height };
      for (const widget of pageFormWidgets(editable, entry.sourceIndex, box, entry.rotation, entry.crop)) {
        if (!seen.has(widget.field.name)) {
          seen.add(widget.field.name);
          names.push(widget.field.name);
        }
      }
    }
    const authored = [...(entry.fields ?? [])].sort((a, b) => {
      const topDiff = (b.rect.y + b.rect.height) - (a.rect.y + a.rect.height);
      if (Math.abs(topDiff) > 4) return topDiff;
      return a.rect.x - b.rect.x;
    });
    for (const field of authored) {
      if (!seen.has(field.name)) {
        seen.add(field.name);
        names.push(field.name);
      }
    }
  });

  // Include any remaining editable source fields without visible widgets.
  for (const field of editable) {
    if (!seen.has(field.name)) {
      seen.add(field.name);
      names.push(field.name);
    }
  }
  return names;
}

/** Merges a custom tab order with current fields, preserving valid entries and appending new ones. */
export function resolveTabOrder(
  custom: readonly string[] | undefined,
  formFields: readonly FormField[],
  order: readonly PageEntry[],
  pageSizes: readonly TabOrderPageSize[],
): string[] {
  const fallback = defaultTabOrder(formFields, order, pageSizes);
  if (!custom || custom.length === 0) return fallback;
  const known = new Set(fallback);
  const result: string[] = [];
  const seen = new Set<string>();
  for (const name of custom) {
    if (known.has(name) && !seen.has(name)) {
      seen.add(name);
      result.push(name);
    }
  }
  for (const name of fallback) {
    if (!seen.has(name)) {
      seen.add(name);
      result.push(name);
    }
  }
  return result;
}

/** Builds display metadata for each ordered tab-order entry. */
export function buildTabOrderItems(
  tabOrder: readonly string[],
  formFields: readonly FormField[],
  order: readonly PageEntry[],
): TabOrderItem[] {
  const sourceByName = new Map<string, FormField>();
  for (const field of editableFields(formFields)) sourceByName.set(field.name, field);

  const pageNumberBySource = new Map<number, number>();
  const placedByName = new Map<string, { field: PlacedField; pageNumber: number }>();
  order.forEach((entry, position) => {
    if (!entry.deleted && !pageNumberBySource.has(entry.sourceIndex)) {
      pageNumberBySource.set(entry.sourceIndex, position + 1);
    }
    if (!entry.deleted) {
      for (const field of entry.fields ?? []) {
        if (!placedByName.has(field.name)) {
          placedByName.set(field.name, { field, pageNumber: position + 1 });
        }
      }
    }
  });

  return tabOrder.map((name, index) => {
    const src = sourceByName.get(name);
    if (src) {
      const firstWidget = src.widgets[0];
      const pageNumber = firstWidget ? (pageNumberBySource.get(firstWidget.pageIndex) ?? firstWidget.pageIndex + 1) : 1;
      return { name, kind: src.kind, pageNumber, source: 'form', position: index + 1 };
    }
    const placed = placedByName.get(name);
    if (placed) {
      return {
        name,
        kind: placed.field.kind,
        pageNumber: placed.pageNumber,
        source: 'placed',
        position: index + 1,
      };
    }
    return { name, kind: 'text', pageNumber: 1, source: 'form', position: index + 1 };
  });
}

/** Moves a field one slot earlier or later inside the tab order. */
export function moveFieldTabOrder(
  current: readonly string[],
  name: string,
  direction: 'up' | 'down',
): string[] {
  const index = current.indexOf(name);
  if (index === -1) return [...current];
  const target = direction === 'up' ? index - 1 : index + 1;
  if (target < 0 || target >= current.length) return [...current];
  const next = [...current];
  [next[index], next[target]] = [next[target]!, next[index]!];
  return next;
}

/** Moves a field directly to a 1-based tab position. */
export function setFieldTabPosition(
  current: readonly string[],
  name: string,
  oneBasedPosition: number,
): string[] {
  const from = current.indexOf(name);
  if (from === -1) return [...current];
  const to = Math.max(0, Math.min(current.length - 1, Math.round(oneBasedPosition) - 1));
  if (from === to) return [...current];
  const next = [...current];
  const [item] = next.splice(from, 1);
  if (!item) return [...current];
  next.splice(to, 0, item);
  return next;
}
