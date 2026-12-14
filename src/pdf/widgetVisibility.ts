/**
 * The flags that take a widget off the screen (§2.7).
 *
 * A file can keep a widget off its page in three ways: it can be **Invisible**,
 * **Hidden**, or marked **NoView** — the last keeps the box on paper and off
 * the screen. A reader shows nothing for any of the three, and the workbench
 * asks them together: a box the user cannot see is a box the page writes no
 * typed value into, and the export keeps the flag that hid it instead of
 * turning the box visible.
 *
 * The flags are read and written in the bits of the annotation, so the model
 * carries the number the file wrote and the export can hand it back unchanged.
 */
import { AnnotationFlags, PDFDict, PDFRef, PDFWidgetAnnotation } from '@cantoo/pdf-lib';
import type { PDFContext, PDFObject } from '@cantoo/pdf-lib';

/** The three flags that keep a widget off the screen, in the bits of the file. */
export const HIDING_FLAGS =
  AnnotationFlags.Invisible | AnnotationFlags.Hidden | AnnotationFlags.NoView;

/** The hiding flags a file wrote on a widget: Invisible (1), Hidden (2), NoView (32). */
export function hideFlagsOf(widget: PDFWidgetAnnotation): number {
  return widget.getFlags() & HIDING_FLAGS;
}

/** Whether the document keeps a widget off the screen. */
export function hidesWidget(widget: PDFWidgetAnnotation): boolean {
  return hideFlagsOf(widget) !== 0;
}

/**
 * Takes the hiding flags of a source widget onto the widget the export made.
 *
 * Every other flag the writer set stands — the Print flag it puts on each
 * widget — so the export keeps which flag hid the box and adds no hiding of
 * its own.
 */
export function setHideFlags(widget: PDFWidgetAnnotation, flags: number): void {
  widget.setFlags((widget.getFlags() & ~HIDING_FLAGS) | (flags & HIDING_FLAGS));
}

/**
 * The widget a field just placed, by the reference its kids just gained; null
 * when the reference names no widget.
 */
export function writtenWidget(
  context: PDFContext,
  ref: PDFObject | undefined,
): PDFWidgetAnnotation | null {
  if (!(ref instanceof PDFRef)) return null;
  const dict = context.lookup(ref);
  return dict instanceof PDFDict ? PDFWidgetAnnotation.fromDict(dict) : null;
}
