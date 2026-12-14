/**
 * Applies explicit AcroForm field and page widget tab order to exported PDFs (Wave 2).
 */
import { PDFArray, PDFDict, PDFDocument, PDFHexString, PDFName, PDFString } from '@cantoo/pdf-lib';

function readPdfText(obj: unknown): string {
  if (obj instanceof PDFString || obj instanceof PDFHexString) {
    return obj.decodeText();
  }
  return '';
}

function qualifiedFieldName(dict: PDFDict): string {
  const parts: string[] = [];
  let cursor: PDFDict | undefined = dict;
  const seen = new Set<PDFDict>();
  while (cursor && !seen.has(cursor)) {
    seen.add(cursor);
    const localName = readPdfText(cursor.lookup(PDFName.of('T')));
    if (localName) parts.unshift(localName);
    cursor = cursor.lookupMaybe(PDFName.of('Parent'), PDFDict);
  }
  return parts.join('.');
}

function isWidgetAnnot(dict: PDFDict): boolean {
  const subtype = dict.lookupMaybe(PDFName.of('Subtype'), PDFName);
  return subtype === PDFName.of('Widget');
}

function rankFor(rankMap: ReadonlyMap<string, number>, name: string): number {
  const direct = rankMap.get(name);
  if (direct !== undefined) return direct;
  return Number.POSITIVE_INFINITY;
}

/**
 * Reorders `AcroForm /Fields` and every page's `/Annots` widget annotations to
 * follow `tabOrder`, while preserving non-widget annotations in place.
 */
export function applyFormTabOrder(output: PDFDocument, tabOrder?: readonly string[]): void {
  if (!tabOrder || tabOrder.length === 0) return;

  const rankMap = new Map<string, number>();
  tabOrder.forEach((name, index) => {
    if (!rankMap.has(name)) rankMap.set(name, index);
  });

  const catalog = output.catalog;
  const acroForm = catalog.lookupMaybe(PDFName.of('AcroForm'), PDFDict);
  if (acroForm) {
    const fields = acroForm.lookupMaybe(PDFName.of('Fields'), PDFArray);
    if (fields && fields.size() > 1) {
      const items = Array.from({ length: fields.size() }, (_, idx) => {
        const ref = fields.get(idx);
        const dict = output.context.lookupMaybe(ref, PDFDict);
        const name = dict ? qualifiedFieldName(dict) : '';
        return { ref, rank: rankFor(rankMap, name), orig: idx };
      });
      items.sort((a, b) => (a.rank !== b.rank ? a.rank - b.rank : a.orig - b.orig));
      while (fields.size() > 0) fields.remove(fields.size() - 1);
      for (const item of items) fields.push(item.ref);
    }
  }

  for (const page of output.getPages()) {
    const annots = page.node.lookupMaybe(PDFName.of('Annots'), PDFArray);
    if (!annots || annots.size() === 0) continue;

    const widgetIndices: number[] = [];
    const widgets: { ref: ReturnType<PDFArray['get']>; rank: number; orig: number }[] = [];

    for (let i = 0; i < annots.size(); i += 1) {
      const ref = annots.get(i);
      const dict = output.context.lookupMaybe(ref, PDFDict);
      if (!dict || !isWidgetAnnot(dict)) continue;
      const name = qualifiedFieldName(dict);
      widgetIndices.push(i);
      widgets.push({ ref, rank: rankFor(rankMap, name), orig: i });
    }

    if (widgets.length > 0) {
      widgets.sort((a, b) => (a.rank !== b.rank ? a.rank - b.rank : a.orig - b.orig));
      widgetIndices.forEach((slotIndex, orderIndex) => {
        annots.set(slotIndex, widgets[orderIndex]!.ref);
      });
      page.node.set(PDFName.of('Tabs'), PDFName.of('A'));
    }
  }
}
