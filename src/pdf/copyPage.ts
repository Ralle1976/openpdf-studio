import { PDFDocument, PDFObjectCopier, PDFPage, PDFRef } from '@cantoo/pdf-lib';
import type { PDFObject } from '@cantoo/pdf-lib';

/** Copies a page of a document into the file, and knows the copies a link made. */
export interface PageCopier {
  (from: PDFDocument, at: number): Promise<PDFPage>;
  /**
   * The second copy of a page, made because a copied page names it.
   *
   * A link names the page it leads to, and the copier copies what a page
   * names: behind the destination of a jump stands a copy of that page with
   * everything it carried in its document, outside the pages of the file.
   * The export leads the jump to the page it wrote and lets the sweep take
   * this copy (`leadToPagesOfFile`). Undefined when no copied page named it.
   */
  standIn(from: PDFDocument, at: number): PDFRef | undefined;
}

/**
 * One copier per source document, used for every slot of the rail — the
 * objects several pages name — a picture two pages draw, a face they share,
 * a page the rail holds twice — are carried once in the written file
 * (AT-P2-A06). The copier hands a fresh page leaf out per copy (it clones
 * the source leaf before it walks it), so two slots of one source page are
 * two independent sheets: the ink of one stands on its own, and no burn of
 * the first reaches the twin.
 */
export function pageCopier(output: PDFDocument): PageCopier {
  const copiers = new Map<PDFDocument, PDFObjectCopier>();
  const copy = async (from: PDFDocument, at: number): Promise<PDFPage> => {
    let copier = copiers.get(from);
    if (!copier) {
      copier = PDFObjectCopier.for(from.context, output.context);
      copiers.set(from, copier);
    }
    const node = copier.copy(from.getPages()[at]!.node);
    return PDFPage.of(node, output.context.register(node), output);
  };
  const standIn = (from: PDFDocument, at: number): PDFRef | undefined => {
    const page = from.getPages()[at];
    // shortcut: reads the map the copier of the engine keeps to itself, upgrade when the engine hands it out.
    const made = (copiers.get(from) as unknown as { traversedObjects?: Map<PDFObject, PDFObject> } | undefined)
      ?.traversedObjects;
    const ref = page && made?.get(page.ref);
    return ref instanceof PDFRef ? ref : undefined;
  };
  return Object.assign(copy, { standIn });
}
