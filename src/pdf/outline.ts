/**
 * Reading the outline of a document.
 *
 * The outline — the bookmarks of a PDF — belongs to pdf.js, which knows how
 * to follow a destination into the page tree. This module turns what pdf.js
 * returns into the plain tree the workbench shows.
 */
import type { PDFDocumentProxy } from 'pdfjs-dist';

import { uid } from '../core/ids';
import { MAX_OUTLINE_DEPTH, UNTITLED_BOOKMARK } from '../core/outline';
import type { OutlineEntry } from '../core/outline';

/** A bookmark as pdf.js hands it over. */
interface RawNode {
  title: string;
  dest: string | unknown[] | null;
  items: RawNode[];
}

/**
 * Reads the outline of a document.
 *
 * A document without an outline gives an empty tree, not an error.
 */
export async function readOutline(viewer: PDFDocumentProxy): Promise<OutlineEntry[]> {
  const nodes = (await viewer.getOutline()) as unknown as RawNode[] | null;
  if (!nodes || nodes.length === 0) return [];
  return buildEntries(nodes, viewer);
}

async function buildEntries(
  nodes: readonly RawNode[],
  viewer: PDFDocumentProxy,
  depth = 0,
): Promise<OutlineEntry[]> {
  const entries: OutlineEntry[] = [];
  for (const node of nodes) {
    entries.push({
      id: uid('outline'),
      title: node.title?.trim() || UNTITLED_BOOKMARK,
      pageIndex: await resolvePage(viewer, node.dest),
      children:
        depth >= MAX_OUTLINE_DEPTH
          ? []
          : await buildEntries(node.items ?? [], viewer, depth + 1),
    });
  }
  return entries;
}

/**
 * The page a destination points at.
 *
 * A destination is either a name that has to be looked up or the array of a
 * page reference and a view. Both may fail; a bookmark without a page is
 * still worth showing.
 */
async function resolvePage(
  viewer: PDFDocumentProxy,
  dest: string | unknown[] | null,
): Promise<number | null> {
  let target: unknown[] | null = null;

  if (typeof dest === 'string') {
    target = await viewer.getDestination(dest);
  } else if (Array.isArray(dest)) {
    target = dest;
  }

  if (!target || target.length === 0) return null;

  const first = target[0];
  if (typeof first === 'number') return first;
  if (first && typeof first === 'object' && 'num' in first) {
    try {
      return await viewer.getPageIndex(first as { num: number; gen: number });
    } catch {
      return null;
    }
  }
  return null;
}
