/**
 * The count of the information a PDF carries beside its page.
 *
 * §4 promises the user a word, not a stripping: an annotation can be marked
 * invisible, hidden or not-for-viewing in the file and still travel with the
 * export. The workbench does not remove it — the file says what the source
 * said — but the report of the export names how many such marks travelled,
 * so the user knows the file carries more than its pages show.
 */
import { PDFArray, PDFDict, PDFName, PDFNumber, PDFRef } from '@cantoo/pdf-lib';
import type { PDFContext, PDFDocument, PDFObject } from '@cantoo/pdf-lib';
import { HIDING_FLAGS } from './widgetVisibility';

const ANNOTS = PDFName.of('Annots');
const FIELDS = PDFName.of('Fields');
const FLAGS = PDFName.of('F');
const IRT = PDFName.of('IRT');
const KIDS = PDFName.of('Kids');
const PARENT = PDFName.of('Parent');
const POPUP = PDFName.of('Popup');
const RECT = PDFName.of('Rect');
const RT = PDFName.of('RT');
const SUBTYPE = PDFName.of('Subtype');

/** An annotation is the one dictionary that has a subtype and a rectangle. */
function isAnnotation(object: PDFObject | undefined): object is PDFDict {
  return object instanceof PDFDict && object.has(SUBTYPE) && object.has(RECT);
}

/** Every annotation the table of the document holds, with the number it is written under. */
function annotationsOf(context: PDFContext): [PDFRef, PDFDict][] {
  const found: [PDFRef, PDFDict][] = [];
  for (const [ref, object] of context.enumerateIndirectObjects()) {
    if (isAnnotation(object)) found.push([ref, object]);
  }
  return found;
}

function isHidden(annotation: PDFDict): boolean {
  const flags = annotation.get(FLAGS);
  return flags instanceof PDFNumber && (flags.asNumber() & HIDING_FLAGS) !== 0;
}

/** Whether an entry of a dictionary points at an annotation that was taken out. */
function names(object: PDFObject | undefined, taken: ReadonlySet<PDFRef>): boolean {
  return object instanceof PDFRef && taken.has(object);
}

/**
 * How many annotations the file carries under a flag that hides them from
 * view (Invisible, Hidden, NoView). The table of the file is counted and not
 * only its pages: an annotation is in the file when something in the file
 * leads to it — the note a popup names is in the file, whatever lists it.
 */
export function hiddenAnnotationsOf(output: PDFDocument): number {
  return annotationsOf(output.context).filter(([, annotation]) => isHidden(annotation)).length;
}

/**
 * Removes hidden annotations only at the caller's explicit request. The mark
 * goes out of the file and not only off the page: what showed it goes with
 * it, and what stays beside it loses the link to it. A field whose last
 * visible widget is removed goes with it, so a hidden signature value cannot
 * survive invisibly in the form tree.
 *
 * Returns how many annotations were taken out.
 */
export function stripHiddenAnnotations(output: PDFDocument): number {
  const { context } = output;
  const annotations = annotationsOf(context);
  const taken = new Set<PDFRef>();
  for (const [ref, annotation] of annotations) {
    if (isHidden(annotation)) taken.add(ref);
  }
  // A popup is only the window its note is read in: without the note it shows
  // nothing, so it goes with the note, hidden or not.
  for (const [ref, annotation] of annotations) {
    if (String(annotation.get(SUBTYPE)) === '/Popup' && names(annotation.get(PARENT), taken)) {
      taken.add(ref);
    }
  }

  for (const page of output.getPages()) {
    const annots = page.node.lookupMaybe(ANNOTS, PDFArray);
    if (annots) takeOffPage(context, annots, taken);
  }
  // A reply to a note that is gone stays — it says something of its own — but
  // it names the note no longer.
  for (const [ref, annotation] of annotations) {
    if (taken.has(ref)) continue;
    for (const key of [POPUP, IRT, RT]) {
      if (names(annotation.get(key), taken)) annotation.delete(key);
    }
  }

  const fields = output.getForm().acroForm.dict.lookupMaybe(FIELDS, PDFArray);
  if (fields) pruneHiddenFields(context, fields, taken);
  return annotations.filter(([ref]) => taken.has(ref)).length;
}

function takeOffPage(context: PDFContext, annots: PDFArray, taken: ReadonlySet<PDFRef>): void {
  for (let index = annots.size() - 1; index >= 0; index -= 1) {
    const raw = annots.get(index);
    const annotation = context.lookupMaybe(raw, PDFDict);
    // A dictionary written straight into the page has no number to be taken
    // under; its flag says of it what the number says of the others.
    if (!annotation) continue;
    if ((raw instanceof PDFRef && taken.has(raw)) || isHidden(annotation)) annots.remove(index);
  }
}

function pruneHiddenFields(context: PDFContext, array: PDFArray, taken: Set<PDFRef>): void {
  for (let index = array.size() - 1; index >= 0; index -= 1) {
    const raw = array.get(index);
    if (raw instanceof PDFRef && taken.has(raw)) {
      array.remove(index);
      continue;
    }
    const field = context.lookupMaybe(raw, PDFDict);
    const kids = field?.lookupMaybe(KIDS, PDFArray);
    if (!field || !kids) continue;
    pruneHiddenFields(context, kids, taken);
    if (kids.size() === 0) {
      array.remove(index);
      if (raw instanceof PDFRef) taken.add(raw);
    }
  }
}
