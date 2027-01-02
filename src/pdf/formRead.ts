/**
 * Reading the interactive form of a document.
 *
 * pdf-lib owns the format; this module turns the fields of a document into the
 * plain model the workbench works with. A document without an AcroForm has no
 * form, and `readForm` says so instead of inventing an empty one.
 */
import { PDFArray, PDFName, PDFRef } from '@cantoo/pdf-lib';
import type { PDFAcroForm, PDFDocument, PDFField, PDFPage } from '@cantoo/pdf-lib';

import type { ExportPage } from '../core/types';
import type { FormField } from '../core/acroform';
import { fieldNameOf } from './formNames';
import { readOneField } from './formFieldRead';
import { calculationOrderOf } from './formScripts';
import { redactionRects, rectsIntersect } from './redactBoxes';

/** How many fields of a form are read. A form of more fields is read to this many; the rest is said by its count. */
export const MAX_FORM_FIELDS = 2_000;

/** What the workbench knows about the form of a document. */
export interface FormSource {
  /** The fields of the document, at most `MAX_FORM_FIELDS`, each under a name that read. */
  fields: FormField[];
  /**
   * The fields the reader did not read: beyond the count, under a name too long to read, or handed over in a shape
   * that does not read. Their widgets stay on their pages the way the file drew them.
   */
  unread: number;
}

/**
 * Reads the form of a document.
 *
 * Returns null when the document has no interactive form, so a file without
 * fields never grows an empty one. A form is read to a count of fields, and a
 * field that does not read is left out and counted; the reader never ends on
 * one field of a third party.
 */
export function readForm(doc: PDFDocument): FormSource | null {
  const acroForm = doc.catalog.getAcroForm();
  if (!acroForm) return null;

  const walk = { doc, pages: doc.getPages(), acroForm, order: calculationOrderOf(acroForm) };
  const fields: FormField[] = [];
  let unread = 0;

  let listed: PDFField[];
  try {
    listed = doc.getForm().getFields();
  } catch {
    // The walk of pdf-lib climbs the chain of the parents of every field
    // without an end: a file that names a field as its own ancestor ends the
    // walk in a stack overflow. The form is not read then; its fields are said
    // by their count, and their widgets stay on their pages the way the file
    // drew them.
    return { fields: [], unread: listedFieldCount(acroForm) };
  }

  for (const [place, field] of listed.entries()) {
    // A field beyond the count the form may hold, or under a name too long to
    // read, is not read: no value, no script and no widget of it is asked for.
    const name = place < MAX_FORM_FIELDS ? fieldNameOf(field.acroField) : null;
    if (name === null) {
      unread += 1;
      continue;
    }
    try {
      fields.push(readOneField(field, name, walk));
    } catch {
      // A field pdf-lib cannot hand over - a value in a shape it does not
      // decode, an entry of another sort under a name - is not read either,
      // and said by its count.
      unread += 1;
    }
  }

  return { fields, unread };
}

/** How many fields the form lists, without walking one of them. */
function listedFieldCount(acroForm: PDFAcroForm): number {
  const named = acroForm.dict.get(PDFName.of('Fields'));
  const listed = named instanceof PDFRef ? acroForm.dict.context.lookup(named) : named;
  return listed instanceof PDFArray ? listed.size() : 0;
}

/**
 * Drops the given annotations from a copied page.
 *
 * The export calls this for the widgets of the source, so the new widgets do
 * not lie on top of the old ones.
 */
export function stripAnnots(page: PDFPage, indexes: readonly number[]): void {
  if (indexes.length === 0) return;
  const annots = page.node.lookupMaybe(PDFName.of('Annots'), PDFArray);
  if (!annots) return;
  for (const index of [...indexes].sort((a, b) => b - a)) {
    if (index < 0 || index >= annots.size()) continue;
    annots.remove(index);
  }
}

/**
 * The fields whose widgets lie under a box, by the document they belong to.
 *
 * The value of such a field is not written into the file: what the box hides
 * cannot be read from the file, and the value of a field is written into it
 * twice - in the form and in the look of the widget.
 */
export function hiddenFieldNames(
  forms: ReadonlyMap<string, FormSource>,
  pages: readonly ExportPage[],
): Map<string, Set<string>> {
  const hidden = new Map<string, Set<string>>();
  for (const page of pages) {
    const boxes = redactionRects(page);
    if (boxes.length === 0) continue;
    const form = forms.get(page.sourceDocId);
    if (!form) continue;
    for (const field of form.fields) {
      const under = field.widgets.some(
        (widget) =>
          widget.pageIndex === page.sourceIndex &&
          boxes.some((box) => rectsIntersect(box, widget.rect)),
      );
      if (!under) continue;
      const names = hidden.get(page.sourceDocId) ?? new Set<string>();
      names.add(field.name);
      hidden.set(page.sourceDocId, names);
    }
  }
  return hidden;
}

/**
 * The annotations of a source page that belong to a field the export writes
 * again.
 */
export function widgetAnnotsOf(form: FormSource, sourceIndex: number): number[] {
  const indexes: number[] = [];
  for (const field of form.fields) {
    // A button and a signature field are not written again, so their widgets
    // of the source stay on the copied page; every written kind loses them.
    if (field.kind === 'button' || field.kind === 'signature') continue;
    for (const widget of field.widgets) {
      if (widget.pageIndex === sourceIndex && widget.annotIndex >= 0) indexes.push(widget.annotIndex);
    }
  }
  return indexes;
}
