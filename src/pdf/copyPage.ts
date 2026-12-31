import { PDFDocument, PDFObjectCopier, PDFPage } from '@cantoo/pdf-lib';
import type { PDFObject } from '@cantoo/pdf-lib';

export interface PageCopier {
  (from: PDFDocument, at: number): Promise<PDFPage>;
  /**
   * Maps a source object from `from` to its copied counterpart in `output`.
   * Returns `null` when `from` was copied directly but `obj` was not referenced,
   * or `undefined` when `from` was not copied directly (e.g. cut via scratch doc).
   */
  mappedObject(from: PDFDocument, obj: PDFObject): PDFObject | null | undefined;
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
  const copy = (async (from: PDFDocument, at: number): Promise<PDFPage> => {
    let copier = copiers.get(from);
    if (!copier) {
      copier = PDFObjectCopier.for(from.context, output.context);
      copiers.set(from, copier);
    }
    const node = copier.copy(from.getPages()[at]!.node);
    return PDFPage.of(node, output.context.register(node), output);
  }) as PageCopier;

  copy.mappedObject = (from: PDFDocument, obj: PDFObject): PDFObject | null | undefined => {
    const copier = copiers.get(from);
    if (!copier) return undefined;
    const map = (copier as unknown as { traversedObjects?: Map<PDFObject, PDFObject> }).traversedObjects;
    return map?.get(obj) ?? null;
  };

  return copy;
}
