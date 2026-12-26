/**
 * Reading the text of a document the way the workbench shows it.
 *
 * The pages are written first — turned, marked up, in the order of the rail,
 * without the pages the user deleted and without the words under a redaction
 * — and the reader sees the written file, never the source. The searchable
 * file is built on the same bytes, so it carries what an export carries and
 * nothing the user took out of the document.
 */
import { recognizeDocumentPages } from '../pdf/ocr/recognizePage';
import type { OcrPageResult } from '../pdf/ocr/recognizePage';
import { openViewer } from '../pdf/render';
import { exportPages } from './delivery';
import type { DocumentState, ExportSettings } from './types';

/** What a scan read: the pages it saw and the file it saw them in. */
export interface PageScan {
  bytes: Uint8Array;
  pages: OcrPageResult[];
}

export interface ScanOptions {
  /** The export settings: the written pages carry what an export carries. */
  settings?: ExportSettings;
  onProgress?: (done: number, total: number) => void;
}

/**
 * The active page in the written file: the pages before it in the rail that
 * the user did not delete.
 */
function writtenActivePage(doc: DocumentState, lastPage: number): number {
  const shown = doc.order.slice(0, doc.active).filter((entry) => !entry.deleted).length;
  return Math.max(0, Math.min(shown, lastPage));
}

export async function scanPages(
  doc: DocumentState,
  scope: 'all' | 'active',
  options: ScanOptions = {},
): Promise<PageScan> {
  // The reader opens the written file itself, and it opens no sealed file:
  // the password of an export stays out of the pages it reads.
  const settings = options.settings ? { ...options.settings, password: null } : undefined;
  const written = await exportPages(doc, undefined, settings);
  // A document without a page left has nothing to read.
  if (!written.bytes.length) return { bytes: written.bytes, pages: [] };

  const viewer = await openViewer(written.bytes);
  try {
    const count = viewer.numPages;
    const pageIndexes =
      scope === 'active'
        ? [writtenActivePage(doc, count - 1)]
        : Array.from({ length: count }, (_, index) => index);
    const pages = await recognizeDocumentPages(viewer, pageIndexes, {
      signal: settings?.signal,
      onProgress: options.onProgress,
    });
    return { bytes: written.bytes, pages };
  } finally {
    await (viewer as { destroy?: () => Promise<void> }).destroy?.();
  }
}
