/**
 * The outline of a document (§4.15, v0.3).
 *
 * A PDF can carry a tree of bookmarks. The workbench shows that tree and lets
 * the user jump to the page a bookmark points at.
 *
 * The tree lives in this module without a PDF engine: the entries carry the
 * title and the page they point at, and the module knows how to walk them.
 */

/** Maximum nesting depth of bookmark trees (0 = root level). */
export const MAX_OUTLINE_DEPTH = 32;

/** The title of a bookmark that carries none of its own. */
export const UNTITLED_BOOKMARK = 'Untitled';

/** One bookmark of the outline. */
export interface OutlineEntry {
  /** A stable handle of the entry, used by the user interface. */
  id: string;
  title: string;
  /**
   * The index of the source page the bookmark points at; null when the
   * destination cannot be resolved.
   */
  pageIndex: number | null;
  /** The bookmarks below this one. */
  children: OutlineEntry[];
}

/**
 * The entries of the tree, depth first.
 *
 * The order is the order a reader walks the bookmarks in, so the panel can
 * show them as a flat list of rows.
 */
export function flattenOutline(entries: readonly OutlineEntry[]): OutlineEntry[] {
  const flat: OutlineEntry[] = [];
  const walk = (list: readonly OutlineEntry[]): void => {
    for (const entry of list) {
      flat.push(entry);
      walk(entry.children);
    }
  };
  walk(entries);
  return flat;
}

/**
 * The number of bookmarks in the tree.
 */
export function countOutline(entries: readonly OutlineEntry[]): number {
  return flattenOutline(entries).length;
}

/**
 * The entry with the given handle.
 */
export function findOutline(
  entries: readonly OutlineEntry[],
  id: string,
): OutlineEntry | null {
  for (const entry of flattenOutline(entries)) {
    if (entry.id === id) return entry;
  }
  return null;
}

/**
 * The bookmarks that point at a page.
 */
export function outlineForPage(
  entries: readonly OutlineEntry[],
  pageIndex: number,
): OutlineEntry[] {
  return flattenOutline(entries).filter((entry) => entry.pageIndex === pageIndex);
}
