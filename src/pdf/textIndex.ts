/**
 * The text layer of a document.
 *
 * The index is built once per document and kept alive as long as the document
 * is, because reading the text of a long document is slow and the search asks
 * for it again and again.
 */
import type { PDFDocumentProxy } from 'pdfjs-dist';

import type { TextSpan } from '../core/types';
import { readTextSpans } from './render';

const cache = new WeakMap<PDFDocumentProxy, Promise<TextSpan[][]>>();

/**
 * The text of every page of a document, in page order.
 */
export function pageText(viewer: PDFDocumentProxy, pageCount: number): Promise<TextSpan[][]> {
  const cached = cache.get(viewer);
  if (cached) return cached;

  const pending = (async () => {
    const pages: TextSpan[][] = [];
    for (let index = 0; index < pageCount; index += 1) {
      const page = await viewer.getPage(index + 1);
      pages.push(await readTextSpans(page));
    }
    return pages;
  })();

  cache.set(viewer, pending);
  return pending;
}
