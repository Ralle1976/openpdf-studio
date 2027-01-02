/**
 * Taking out of a file what nothing in it points at.
 *
 * pdf-lib writes every object of its table into the file, whether or not
 * anything leads to it. What the export copied and did not use - the widget
 * of a field that was taken off the page, a page it copied without exporting
 * it - is still in the file then, and the text of such a page can be read out
 * of it. What the trailer of the file points at is what the file is.
 */
import { PDFArray, PDFDict, PDFName, PDFNull, PDFPageLeaf, PDFRawStream, PDFRef } from '@cantoo/pdf-lib';
import type { PDFContext, PDFDocument, PDFObject } from '@cantoo/pdf-lib';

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

const FIELDS = PDFName.of('Fields');
const PARENT = PDFName.of('Parent');
const WIDGET = PDFName.of('Widget');

/**
 * Takes the chain of its field off the widgets a page brought along from its
 * document.
 *
 * A widget names the field it belongs to in `/Parent`, and the field names
 * its parent, up to a copy of the AcroForm of the source: with every field of
 * the source - on the pages that were not exported too - and every value. A
 * button or a signature widget stays on the page for its look alone, and
 * nothing on the page reads the chain, so it goes before the sweep.
 *
 * Only widgets lose the entry. A popup names its note in `/Parent`, and that
 * link is the note's own.
 */
export function dropFieldChains(context: PDFContext, page: PDFPageLeaf): void {
  walk(context, page.Annots(), (object) => {
    if (object instanceof PDFDict && object.get(SUBTYPE) === WIDGET) object.delete(PARENT);
  });
}

/**
 * How many forms the file carries beside the one its catalog names: every
 * dictionary with `/Fields` that the trailer leads to, the dictionary of a
 * stream included.
 *
 * Called after the sweep, before the file is written. The export takes the
 * chain off every widget it keeps; what still stands here came in behind
 * another link, and it is the form of the source - every field of it, with
 * every value.
 */
export function foreignForms(doc: PDFDocument): number {
  const { context } = doc;
  const own = doc.catalog.getAcroForm()?.dict;
  const { Root, Info, Encrypt, ID } = context.trailerInfo;
  let found = 0;
  // The four entries pdf-lib writes into the trailer.
  for (const start of [Root, Info, Encrypt, ID]) {
    walk(context, start, (object) => {
      if (object instanceof PDFDict && object !== own && object.has(FIELDS)) found += 1;
    });
  }
  return found;
}

/**
 * Leads every page the file names to a page the file carries.
 *
 * A jump names the page it leads to, and pdf-lib copies what a copied page
 * names: behind the destination of a link stands a second copy of that page,
 * outside the pages of the file, with the text the page had in its document
 * - the words a redaction took off the written page, or a page that was not
 * exported at all. `pageOf` names, for such a copy, the page the export
 * wrote of the same page: the reference is led there. A reference to a page
 * the file does not carry is taken out, so nothing leads to the copy and the
 * sweep takes it. Every reference is asked, wherever it stands - under a
 * link, behind a chain of jumps, under a trigger.
 *
 * Returns how many references led to no page of the file. Called when every
 * page is written, before the sweep.
 */
export function leadToPagesOfFile(doc: PDFDocument, pageOf: ReadonlyMap<PDFRef, PDFRef>): number {
  const { context } = doc;
  const pages = new Set<PDFObject>(doc.getPages().map((page) => page.node));
  let lost = 0;
  /** Where a value leads instead: itself when it names no page from outside, null when it names one the file lacks. */
  const led = (value: PDFObject): PDFObject | null => {
    if (!(value instanceof PDFRef)) return value;
    const target = context.lookup(value);
    if (!(target instanceof PDFPageLeaf) || pages.has(target)) return value;
    return pageOf.get(value) ?? null;
  };

  // An object is visited before what it holds is walked, so a copy that was taken out is not walked into.
  walk(context, context.trailerInfo.Root, (holder) => {
    if (holder instanceof PDFDict) {
      for (const [key, value] of holder.entries()) {
        const to = led(value);
        if (to === value) continue;
        if (to) holder.set(key, to);
        else holder.delete(key);
        if (!to) lost += 1;
      }
    } else if (holder instanceof PDFArray) {
      for (let index = 0; index < holder.size(); index += 1) {
        const value = holder.get(index);
        const to = led(value);
        if (to === value) continue;
        // The place in a destination stays, so what follows it keeps its meaning.
        holder.set(index, to ?? PDFNull);
        if (!to) lost += 1;
      }
    }
  });
  return lost;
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
