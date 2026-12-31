/**
 * Interactive form widget layout and reading-order traversal (§4.13).
 *
 * A PDF document carries widgets in arbitrary annotation order in user space.
 * The workbench orders visible, editable widgets in natural reading order on
 * the displayed page — top to bottom in horizontal row bands, then left to
 * right — so Tab navigation on the sheet matches how a human reads a form.
 */
import type { FormField, FormValues, FormWidget } from './acroform';
import { editableFields, isChecked } from './acroform';
import { ownFormValue } from './formValues';
import { intersectRect } from './crop';
import { displayedRect, type PageBox } from './frame';
import type { Rect } from './types';

/** Widgets whose displayed top edges differ by at most this many points share one row. */
const ROW_BAND_POINTS = 4;

/** One interactive widget ready to render on a page sheet. */
export interface PageFormWidget {
  field: FormField;
  widget: FormWidget;
  widgetIndex: number;
  /** Widget bounding box in displayed page coordinates (points, origin bottom-left). */
  displayed: Rect;
}

/**
 * Collects all visible, editable form widgets for `sourceIndex` and sorts them
 * in visual reading order on the displayed sheet.
 *
 * Read-only fields, hidden widgets (`Invisible`, `Hidden`, `NoView`), non-fillable
 * kinds (`button`, `signature`), radio widgets without an on-state word, and
 * widgets lying outside an active crop box are left out.
 */
export function pageFormWidgets(
  fields: readonly FormField[],
  sourceIndex: number,
  box: PageBox,
  rotation: number,
  crop?: Rect,
  tabOrder?: readonly string[],
): PageFormWidget[] {
  const collected: PageFormWidget[] = [];

  for (const field of editableFields(fields)) {
    field.widgets.forEach((widget, widgetIndex) => {
      if (widget.pageIndex !== sourceIndex || widget.hidden) return;
      if (widget.rect.width <= 0 || widget.rect.height <= 0) return;
      if (field.kind === 'radio' && widget.onValue === undefined) return;
      if (crop && !intersectRect(widget.rect, crop)) return;

      collected.push({
        field,
        widget,
        widgetIndex,
        displayed: displayedRect(box, rotation, widget.rect),
      });
    });
  }

  collected.sort(compareReadingOrder);
  if (!tabOrder || tabOrder.length === 0) return collected;

  const rank = new Map<string, number>();
  tabOrder.forEach((name, index) => {
    if (!rank.has(name)) rank.set(name, index);
  });

  return [...collected].sort((a, b) => {
    const rankA = rank.get(a.field.name);
    const rankB = rank.get(b.field.name);
    if (rankA !== undefined && rankB !== undefined && rankA !== rankB) return rankA - rankB;
    if (rankA !== undefined && rankB === undefined) return -1;
    if (rankA === undefined && rankB !== undefined) return 1;
    return compareReadingOrder(a, b);
  });
}

/**
 * Compares two widgets in displayed reading order: top-to-bottom within row
 * bands, left-to-right within each band.
 */
function compareReadingOrder(a: PageFormWidget, b: PageFormWidget): number {
  const topA = a.displayed.y + a.displayed.height;
  const topB = b.displayed.y + b.displayed.height;
  if (Math.abs(topA - topB) > ROW_BAND_POINTS) {
    return topB - topA;
  }
  if (Math.abs(a.displayed.x - b.displayed.x) > 0.5) {
    return a.displayed.x - b.displayed.x;
  }
  if (topA !== topB) return topB - topA;
  const byName = a.field.name.localeCompare(b.field.name);
  return byName !== 0 ? byName : a.widgetIndex - b.widgetIndex;
}

/**
 * Whether a source-checked checkbox was explicitly cleared by the user.
 *
 * The rendered PDF canvas still shows the original check mark; covering a
 * cleared checkbox with opaque paper lets the user see the unchecked state.
 */
export function widgetCleared(field: FormField, values: FormValues): boolean {
  if (field.kind !== 'checkbox') return false;
  const current = ownFormValue(values, field.name);
  if (current === undefined) return false;
  return isChecked(field.value) && !isChecked(current);
}

/**
 * The source page index of the first visible widget of a field, or null when
 * every widget is hidden or off-page.
 */
export function firstVisiblePageIndex(field: FormField): number | null {
  for (const widget of field.widgets) {
    if (!widget.hidden && widget.pageIndex >= 0 && widget.rect.width > 0 && widget.rect.height > 0) {
      return widget.pageIndex;
    }
  }
  return null;
}

/**
 * Deterministic HTML `name` for a radio group on one page slot, keeping
 * duplicated page slots independent in the DOM.
 */
export function radioInputGroupName(pageId: string, fieldName: string): string {
  return `sheet-radio-${pageId}-${fieldName}`;
}
