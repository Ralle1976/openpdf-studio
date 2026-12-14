import { PDFDocument, PDFObjectCopier, PDFPage } from '@cantoo/pdf-lib';

/**
 * One copier per source document, used for every slot of the rail — the
 * objects several pages name — a picture two pages draw, a face they share,
 * a page the rail holds twice — are carried once in the written file
 * (AT-P2-A06). The copier hands a fresh page leaf out per copy (it clones
 * the source leaf before it walks it), so two slots of one source page are
 * two independent sheets: the ink of one stands on its own, and no burn of
 * the first reaches the twin.
 */
export function pageCopier(output: PDFDocument) {
  const copiers = new Map<PDFDocument, PDFObjectCopier>();
  return async (from: PDFDocument, at: number): Promise<PDFPage> => {
    let copier = copiers.get(from);
    if (!copier) {
      copier = PDFObjectCopier.for(from.context, output.context);
      copiers.set(from, copier);
    }
    const node = copier.copy(from.getPages()[at]!.node);
    return PDFPage.of(node, output.context.register(node), output);
  };
}
