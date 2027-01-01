/**
 * What an object of a document leads to.
 *
 * The objects of a document point at each other in every direction - in
 * dictionaries, in arrays, in the dictionaries of streams - and back at
 * themselves. Whatever is done to all of them is done through one walk.
 */
import { PDFArray, PDFDict, PDFRef, PDFStream } from '@cantoo/pdf-lib';
import type { PDFContext, PDFObject } from '@cantoo/pdf-lib';

/**
 * Hands `visit` every object that `start` leads to, each of them once,
 * `start` included. An object is visited before what it holds is walked, so
 * an entry taken out in `visit` is not walked into. A reference to nothing in
 * the document leads nowhere.
 */
export function walk(
  context: PDFContext,
  start: PDFObject | undefined,
  visit: (object: PDFObject) => void,
): void {
  const seen = new Set<PDFObject>();
  const pending: (PDFObject | undefined)[] = [start];
  while (pending.length > 0) {
    const object = pending.pop();
    if (object instanceof PDFRef) {
      const target = context.lookup(object);
      if (target) pending.push(target);
      continue;
    }
    if (!object || seen.has(object)) continue;
    seen.add(object);
    visit(object);

    if (object instanceof PDFStream) {
      pending.push(object.dict);
    } else if (object instanceof PDFDict) {
      // One by one: a spread of a dictionary with very many entries is more
      // arguments than a script engine takes, and the walk would throw.
      for (const value of object.values()) pending.push(value);
    } else if (object instanceof PDFArray) {
      for (let index = 0; index < object.size(); index += 1) pending.push(object.get(index));
    }
  }
}
