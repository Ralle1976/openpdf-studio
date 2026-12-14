/**
 * Taking out of a file what nothing in it points at.
 *
 * pdf-lib writes every object of its table into the file, whether or not
 * anything leads to it. What the export copied and did not use - the widget
 * of a field that was taken off the page, a page it copied without exporting
 * it - is still in the file then, and the text of such a page can be read out
 * of it. What the trailer of the file points at is what the file is.
 */
import { PDFDict, PDFName, PDFRawStream } from '@cantoo/pdf-lib';
import type { PDFContext, PDFDocument, PDFPageLeaf, PDFObject } from '@cantoo/pdf-lib';

import { walk } from './walk';

const FRAME_KINDS = new Set(['/ObjStm', '/XRef']);

/**
 * Whether an object is the frame of the file: the streams the engine packs
 * the objects and the cross-reference table into. They are written when the
 * file is saved and read back as objects when the file is loaded again —
 * nothing in the file points at them, and they are not content: the sweep
 * spares them.
 */
function isFrame(object: PDFObject): boolean {
  return object instanceof PDFRawStream && FRAME_KINDS.has(String(object.dict.get(PDFName.of('Type'))));
}

const PAGE = PDFName.of('P');
const RECT = PDFName.of('Rect');
const SUBTYPE = PDFName.of('Subtype');

/**
 * Takes the page off the annotations a page brought along from its document.
 *
 * An annotation names the page it lies on. A page copied by pdf-lib brings
 * that entry along, and behind it a copy of the page it names: the widget of
 * a field that lies on several pages keeps a page that was not exported in
 * the file, with its text. Nothing reads the entry - the page of an
 * annotation is the page that lists it - so it goes before the sweep.
 *
 * Only the annotations the page came with are looked at. The annotations the
 * export made itself are not in the list of the page yet.
 */
export function dropPagePointers(context: PDFContext, page: PDFPageLeaf): void {
  walk(context, page.Annots(), (object) => {
    // An annotation is the one dictionary that has a subtype and a rectangle.
    if (object instanceof PDFDict && object.has(SUBTYPE) && object.has(RECT)) object.delete(PAGE);
  });
}

/**
 * Deletes every object of the document that nothing leads to, starting from
 * the trailer, and returns how many were deleted. The objects that stay keep
 * their numbers and are not changed.
 *
 * Called when the document is finished, right before it is saved: an object
 * that was created but not linked yet goes too.
 */
export function sweepUnreachable(doc: PDFDocument): number {
  const { context } = doc;
  const { Root, Info, Encrypt, ID } = context.trailerInfo;
  const reached = new Set<PDFObject>();
  // The four entries pdf-lib writes into the trailer.
  for (const start of [Root, Info, Encrypt, ID]) {
    walk(context, start, (object) => reached.add(object));
  }

  let deleted = 0;
  for (const [ref, object] of context.enumerateIndirectObjects()) {
    if (!reached.has(object) && !isFrame(object)) {
      context.delete(ref);
      deleted += 1;
    }
  }
  return deleted;
}
