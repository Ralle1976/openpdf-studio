/**
 * The value the user typed, as the page shows it (§4.13).
 *
 * The page paints the look the source drew, and that look carries the value of
 * the file. A value the user types in the panel is held by the workbench and
 * written into the export — it never reaches the look. The page would keep
 * saying what the file said, and the user would type blind.
 *
 * This module names the values one page has to show, so the page can write them
 * into the boxes of their widgets. It is a plain rule: no engine, no geometry.
 */
import { ownFieldValue } from './acroform';
import type { FormField, FormFieldKind, FormValues, FormWidget } from './acroform';

/** The kinds of field whose typed value is written into the box of its widget. */
const WRITTEN_KINDS: readonly FormFieldKind[] = ['text', 'dropdown', 'optionlist', 'checkbox'];

/** A value the user typed, and the widget of the page it is written into. */
export interface TypedValue {
  field: FormField;
  widget: FormWidget;
  /** The value the user typed, which is not the value the document carries. */
  value: string;
}

/**
 * The values the user typed that one page has to show.
 *
 * Only a changed value is shown: an untouched field already stands on the page
 * the way the file drew it. A hidden widget shows nothing, and a signature
 * carries no value a user types.
 */
export function typedValues(
  fields: readonly FormField[],
  values: FormValues,
  pageIndex: number,
): TypedValue[] {
  const written: TypedValue[] = [];
  for (const field of fields) {
    const value = ownFieldValue(values, field.name);
    if (value === undefined || value === field.value) continue;
    if (field.kind === 'radio') {
      // A radio group writes no text into a box: every widget of the group
      // stands for one option, and the choice shows where the dot stands.
      // The widget names its own on value out of its /AP (§4.13).
      for (const widget of field.widgets) {
        if (widget.pageIndex !== pageIndex || widget.hidden) continue;
        const on = widget.onValue;
        if (on === undefined) continue;
        if (on === value) {
          written.push({ field, widget, value });
        } else if (on === field.value) {
          // The look of the source still paints the dot of the file in this
          // box; the paper under a typed value takes it out of the way.
          written.push({ field, widget, value: '' });
        }
      }
      continue;
    }
    if (!WRITTEN_KINDS.includes(field.kind)) continue;
    for (const widget of field.widgets) {
      if (widget.pageIndex !== pageIndex || widget.hidden) continue;
      written.push({ field, widget, value });
    }
  }
  return written;
}
