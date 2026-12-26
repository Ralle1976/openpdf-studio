/**
 * Writes an authored outline / bookmark tree into a PDFDocument's `/Outlines` catalog (Wave P4).
 */
import { PDFDict, PDFDocument, PDFHexString, PDFName, PDFNumber, PDFPage, PDFRef } from '@cantoo/pdf-lib';

import type { OutlineEntry } from '../core/outline';
import type { ExportOptions } from './exportTypes';

interface BuiltItem {
  ref: PDFRef;
  dict: PDFDict;
  descendants: number;
}

function resolvePageRef(
  entry: OutlineEntry,
  output: PDFDocument,
  resolvePage?: (sourceIndex: number) => PDFPage | undefined,
): PDFRef | undefined {
  if (entry.pageIndex === null || entry.pageIndex < 0) return undefined;
  const page = resolvePage ? resolvePage(entry.pageIndex) : output.getPages()[entry.pageIndex];
  return page?.ref;
}

function buildBranch(
  output: PDFDocument,
  entries: readonly OutlineEntry[],
  parentRef: PDFRef,
  resolvePage?: (sourceIndex: number) => PDFPage | undefined,
): BuiltItem[] {
  const { context } = output;
  const built: BuiltItem[] = entries.map((entry) => {
    const dict = PDFDict.withContext(context);
    dict.set(PDFName.of('Title'), PDFHexString.fromText(entry.title || 'Untitled'));
    dict.set(PDFName.of('Parent'), parentRef);
    const pageRef = resolvePageRef(entry, output, resolvePage);
    if (pageRef) {
      dict.set(PDFName.of('Dest'), context.obj([pageRef, PDFName.of('Fit')]));
    }
    const ref = context.register(dict);
    return { ref, dict, descendants: 0 };
  });

  for (let i = 0; i < entries.length; i += 1) {
    const node = built[i]!;
    if (i > 0) node.dict.set(PDFName.of('Prev'), built[i - 1]!.ref);
    if (i + 1 < entries.length) node.dict.set(PDFName.of('Next'), built[i + 1]!.ref);

    const children = entries[i]!.children;
    if (children.length > 0) {
      const childNodes = buildBranch(output, children, node.ref, resolvePage);
      const count = childNodes.reduce((sum, item) => sum + 1 + item.descendants, 0);
      node.dict.set(PDFName.of('First'), childNodes[0]!.ref);
      node.dict.set(PDFName.of('Last'), childNodes[childNodes.length - 1]!.ref);
      node.dict.set(PDFName.of('Count'), PDFNumber.of(count));
      node.descendants = count;
    }
  }
  return built;
}

/**
 * Writes the outline an export names into the file it wrote.
 *
 * The outline of one document names pages of the source that comes first,
 * and the file finds them through the pages it copied from it. The outline
 * of a merge names pages of the file itself. A sanitized file carries none.
 */
export function writeFileOutline(
  output: PDFDocument,
  options: Pick<ExportOptions, 'outlines' | 'fileOutlines' | 'sanitize'>,
  sources: readonly { docId: string }[],
  outputPages: ReadonlyMap<string, PDFPage[]>,
): number {
  const outline = options.fileOutlines ?? options.outlines;
  if (!outline || outline.length === 0 || options.sanitize) return 0;
  const primaryDocId = sources[0]?.docId;
  const pageOf =
    options.fileOutlines
      ? (index: number) => output.getPages()[index]
      : (index: number) =>
          primaryDocId !== undefined
            ? outputPages.get(`${primaryDocId}:${index}`)?.[0]
            : output.getPages()[index];
  return writePdfOutlines(output, outline, pageOf);
}

/**
 * Serializes `entries` into the PDF Catalog `/Outlines` tree and returns the total written count.
 */
export function writePdfOutlines(
  output: PDFDocument,
  entries: readonly OutlineEntry[],
  resolvePage?: (sourceIndex: number) => PDFPage | undefined,
): number {
  if (entries.length === 0) {
    output.catalog.delete(PDFName.of('Outlines'));
    return 0;
  }

  const { context } = output;
  const rootDict = PDFDict.withContext(context);
  rootDict.set(PDFName.of('Type'), PDFName.of('Outlines'));
  const rootRef = context.register(rootDict);
  const topNodes = buildBranch(output, entries, rootRef, resolvePage);
  const totalCount = topNodes.reduce((sum, item) => sum + 1 + item.descendants, 0);

  rootDict.set(PDFName.of('First'), topNodes[0]!.ref);
  rootDict.set(PDFName.of('Last'), topNodes[topNodes.length - 1]!.ref);
  rootDict.set(PDFName.of('Count'), PDFNumber.of(totalCount));
  output.catalog.set(PDFName.of('Outlines'), rootRef);
  return totalCount;
}
