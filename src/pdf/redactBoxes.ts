/**
 * The boxes of a redaction, and the annotations that lie under them.
 *
 * A redaction box is drawn in user space, the same space the walk measures
 * the text in. An annotation whose place lies under a box hides nothing
 * behind the box - what it opens or shows is not ink on the page - so the cut
 * removes it from the page instead of trusting the box to cover it.
 */
import { PDFArray, PDFDict, PDFName, PDFNumber } from '@cantoo/pdf-lib';
import type { PDFObject, PDFPage } from '@cantoo/pdf-lib';

import type { ExportPage, Rect } from '../core/types';

/**
 * The redaction boxes that are places a walk can use: a box without its
 * numbers is left out, like any layer without its numbers.
 */
export function finiteRects(rects: readonly Rect[]): Rect[] {
  return rects.filter(
    (rect) =>
      [rect.x, rect.y, rect.width, rect.height].every(Number.isFinite) &&
      Number.isFinite(rect.x + rect.width) &&
      Number.isFinite(rect.y + rect.height),
  );
}

/**
 * Two boxes that share at least a line of their edge.
 *
 * Boxes that only touch each other count as sharing: a band that just
 * reaches the edge of a box still finds it, because generous over-removal is
 * safe and an overlooked glyph is not.
 */
export function rectsIntersect(a: Rect, b: Rect): boolean {
  return (
    a.x <= b.x + b.width &&
    b.x <= a.x + a.width &&
    a.y <= b.y + b.height &&
    b.y <= a.y + a.height
  );
}

/** What the annotation strip of a redacted page took out, counted by kind. */
export interface AnnotationStrip {
  /** Notes whose own place lay under a box, and notes that cannot be measured. */
  under: number;
  /** Popups and replies that went with the note they answered. */
  orphan: number;
}

/**
 * Removes the annotations of a page whose place lies under one of the
 * boxes, and says how many went.
 *
 * With the note go the annotations that only point at it: a popup stands
 * outside the box and carries its words through /Parent, a reply carries
 * them through /IRT (C6). A note whose rectangle cannot be measured goes
 * with them as well — a note the walk cannot place is not a note the file
 * keeps (AT-P2-B15).
 */
export function removeAnnotationsUnderRedactions(page: PDFPage, redactions: readonly Rect[]): AnnotationStrip {
  const annots = page.node.lookupMaybe(PDFName.of('Annots'), PDFArray);
  if (!annots) return { under: 0, orphan: 0 };
  const context = page.node.context;
  const kept: PDFObject[] = [];
  const removedRefs = new Set<PDFObject>();
  let under = 0;
  for (let index = 0; index < annots.size(); index += 1) {
    const entry = annots.get(index);
    const dict = entry instanceof PDFDict ? entry : context.lookupMaybe(entry, PDFDict);
    const rect = dict ? annotationRect(dict) : null;
    if (dict && (rect === null || redactions.some((box) => rectsIntersect(box, rect)))) {
      // A note under a box goes, and so does a note whose rectangle is not
      // four numbers: a note the walk cannot place is not kept unmeasured.
      under += 1;
      removedRefs.add(entry);
      continue;
    }
    kept.push(entry);
  }
  // A popup or a reply that is still in the array points at an annotation
  // the file no longer carries, and carries the words of it through the
  // pointer: it goes with the note it answered (C6, AT-P2-B10).
  const orphan = (entry: PDFObject): boolean => {
    const dict = entry instanceof PDFDict ? entry : context.lookupMaybe(entry, PDFDict);
    if (!dict) return false;
    return (['Parent', 'IRT'] as const).some((key) => {
      const pointer = dict.get(PDFName.of(key));
      if (!pointer) return false;
      return removedRefs.has(pointer) || removedRefs.has(context.lookupMaybe(pointer, PDFDict) ?? pointer);
    });
  };
  const rest = kept.filter((entry) => !orphan(entry));
  const orphans = kept.length - rest.length;
  if (under + orphans > 0) page.node.set(PDFName.of('Annots'), context.obj(rest));
  return { under, orphan: orphans };
}

/** The place of an annotation, as the two corners of its /Rect. */
export function annotationRect(dict: PDFDict): Rect | null {
  const rect = dict.lookupMaybe(PDFName.of('Rect'), PDFArray);
  if (!rect || rect.size() !== 4) return null;
  const x1 = rect.lookupMaybe(0, PDFNumber)?.asNumber();
  const y1 = rect.lookupMaybe(1, PDFNumber)?.asNumber();
  const x2 = rect.lookupMaybe(2, PDFNumber)?.asNumber();
  const y2 = rect.lookupMaybe(3, PDFNumber)?.asNumber();
  if ([x1, y1, x2, y2].some((value) => value === undefined || !Number.isFinite(value))) return null;
  return {
    x: Math.min(x1!, x2!),
    y: Math.min(y1!, y2!),
    width: Math.abs(x2! - x1!),
    height: Math.abs(y2! - y1!),
  };
}

/**
 * The boxes of the redactions of a page, in user space.
 *
 * A box without its numbers is left out: it cannot be measured, and a box
 * that cannot be measured hides nothing.
 */
export function redactionRects(entry: ExportPage): Rect[] {
  return finiteRects(entry.burns.filter((burn) => burn.kind === 'redaction').map((burn) => burn.rect));
}

/**
 * Whether a place lies under one of the boxes.
 */
export function underRedaction(rect: Rect, redactions: readonly Rect[]): boolean {
  return redactions.some((box) => rectsIntersect(box, rect));
}
