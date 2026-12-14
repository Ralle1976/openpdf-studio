/**
 * What a redacted page keeps of the page it was copied from.
 *
 * A page leaf is copied wholesale, and a page carries more than what draws
 * it: a thumbnail is a picture of the page as it was, the producer's
 * private data, the page's own metadata and its own attachments can each
 * hold the words a box was meant to hide (C6, AT-P2-B14). A redacted page
 * keeps only what draws and places it — its content, its resources, its
 * boxes and its rotation — and every other key of the source's page
 * dictionary is dropped and counted.
 */
import type { PDFPage } from '@cantoo/pdf-lib';

/** The keys that draw the page and place it. /Properties names the optional-content groups its content marks. */
const KEPT = new Set(['Type', 'Contents', 'Resources', 'MediaBox', 'CropBox', 'Rotate', 'Annots', 'Properties']);

/**
 * Drops every key of the page the rule does not keep, and says how many went.
 *
 * Called for a page a redaction box was written onto, on every path that
 * writes one, with the sanitize bundle on or off: the rule is the page's,
 * not the bundle's (AT-P2-B14).
 */
export function dropPrivatePageKeys(page: PDFPage): number {
  const node = page.node;
  const dropped = [...node.entries()].filter(([key]) => !KEPT.has(key.asString().replace(/^\//, '')));
  for (const [key] of dropped) node.delete(key);
  return dropped.length;
}
