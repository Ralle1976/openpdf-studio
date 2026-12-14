/**
 * Writing a radio group of the source into an exported document.
 *
 * Split from `formWrite.ts` so the writer of one kind stays readable: the
 * group is the one field whose widgets each carry a value of their own.
 */
import type { PDFDocument, PDFPage } from '@cantoo/pdf-lib';

import type { FormField } from '../core/acroform';
import { setHideFlags, writtenWidget } from './widgetVisibility';

/**
 * Writes one radio group into the form of the exported document.
 *
 * Every widget stands again at the place of its source, on every page of the
 * export that came from it, and carries as its on state the word the look of
 * the source spoke for it (`src/pdf/formRead.ts`); the value of the field —
 * the choice of the file, or the one the user made in the panel — is the word
 * the file names as its chosen one. A widget whose look named no state stands
 * under a word of the writer's own, so the group stays one the reader can
 * click.
 *
 * Returns whether every widget could be placed.
 */
export function writeRadioField(
  form: ReturnType<PDFDocument['getForm']>,
  field: FormField,
  value: string,
  resolvePages: (sourceIndex: number) => PDFPage[],
): boolean {
  const group = form.createRadioGroup(field.name);
  const spoken = new Set<string>();
  let unnamed = 0;
  let drawn = true;

  // A word of the writer's own that no placed widget holds yet: a source
  // whose looks carry `Option 1` as a state of their own must not share it
  // with a widget that named no state, or one word would switch two widgets.
  const invented = (): string => {
    let word = '';
    do {
      word = `Option ${++unnamed}`;
    } while (spoken.has(word));
    return word;
  };

  for (const widget of field.widgets) {
    const word = widget.onValue ?? invented();
    for (const page of resolvePages(widget.pageIndex)) {
      try {
        const before = group.acroField.Kids()?.size() ?? 0;
        group.addOptionToPage(word, page, {
          x: widget.rect.x,
          y: widget.rect.y,
          width: widget.rect.width,
          height: widget.rect.height,
          // A widget the document kept off the screen stays hidden: the
          // reader shows nothing for it.
          hidden: widget.hidden,
        });
        // The flag that hid the widget travels with it: a box the document
        // kept off the screen alone keeps its place on paper.
        if (widget.hideFlags !== undefined) {
          const kids = group.acroField.Kids();
          const ref = kids && kids.size() > before ? kids.get(before) : undefined;
          const placed = writtenWidget(group.acroField.dict.context, ref);
          if (placed) setHideFlags(placed, widget.hideFlags);
        }
        spoken.add(word);
      } catch {
        drawn = false;
      }
    }
  }

  // A choice the group does not speak would be refused by the writer; the
  // words it knows are the ones its widgets were placed under.
  if (value.length > 0 && spoken.has(value)) group.select(value);
  return drawn;
}
