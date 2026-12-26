/**
 * Writing files to the disk.
 *
 * The workbench never touches the file system directly: it hands the bytes to
 * the browser, which writes them wherever the user wants them.
 */
import { parseRange } from '../core/range';
import type { OutlineEntry } from '../core/outline';
import type { ExportPage, PageRaster } from '../core/types';
import { shrinksImages } from '../core/compression';
import { watermarkPages } from '../core/watermark';
import { exportPdf } from '../pdf/export';
import type { ExportOptions, ExportResult, PdfSource, PictureRequest } from '../pdf/export';
import type { CompressImages } from '../pdf/compressImages';
import { flattenPages } from '../pdf/flatten';
import { extractDocumentText } from '../pdf/extractText';
import type { TextExportFormat } from '../pdf/extractText';
import { documentImages } from '../pdf/pageImages';
import { rasterizePage } from '../pdf/raster';
import { openViewer } from '../pdf/render';
import { shrinkImage } from '../pdf/imageCodec';
import { verifyWrittenBake } from '../pdf/inkVerify';
import { verifyWrittenRestText } from '../pdf/restTextProof';
import { readPictureOf } from '../pdf/ocr/crop';
import { tesseractEngineFactory } from '../pdf/ocr/tesseract';
import type { PixelProofOptions } from '../pdf/bakePlan';
import { nextExportCount } from './exportCounter';
import { exportPlan } from './selectors';
import type { BatesScope, DocumentState, ExportSettings } from './types';

/**
 * How long an object URL outlives the click that hands it to the browser.
 *
 * An engine reads the blob after the click has returned, and one that takes its
 * time finds nothing when the URL is already revoked.
 */
const URL_LIFETIME_MS = 60_000;

/** Hands a blob to the browser as a file; the anchor needs no place in the page. */
function saveBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), URL_LIFETIME_MS);
}

export function downloadPdf(bytes: Uint8Array, fileName: string): void {
  saveBlob(new Blob([bytes as unknown as BlobPart], { type: 'application/pdf' }), fileName);
}

/** Hands a picture to the browser as a file. */
export function downloadImage(bytes: Uint8Array, type: string, fileName: string): void {
  saveBlob(new Blob([bytes as unknown as BlobPart], { type }), fileName);
}

export function downloadJson(payload: unknown, fileName: string): void {
  saveBlob(
    new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' }),
    fileName,
  );
}

/** Hands the bytes of a session file (§2.17) to the browser. */
export function downloadSessionFile(bytes: Uint8Array, fileName: string): void {
  saveBlob(new Blob([bytes as unknown as BlobPart], { type: 'application/octet-stream' }), fileName);
}

export function downloadZip(bytes: Uint8Array, fileName: string): void {
  saveBlob(new Blob([bytes as unknown as BlobPart], { type: 'application/zip' }), fileName);
}

export function downloadText(text: string, type: string, fileName: string): void {
  saveBlob(new Blob([text], { type }), fileName);
}

/**
 * The name of an export, derived from the name of the source document.
 */
export function exportName(name: string, suffix: string): string {
  return `${name.replace(/\.pdf$/i, '')}-${suffix}.pdf`;
}

/**
 * The name of the next export of the working document: `<name>-edited.pdf`,
 * then `<name>-edited-2.pdf`, `<name>-edited-3.pdf` …
 *
 * The browser numbers a second file of one name by its own rules, in brackets;
 * the workbench counts instead. The count is taken when the name is asked for,
 * so two exports that overlap never share a name, and it outlives the page:
 * the counter lives in the profile of the browser.
 */
export function nextEditedName(name: string): string {
  const count = nextExportCount(name);
  return count === 1 ? exportName(name, 'edited') : exportName(name, `edited-${count}`);
}

/**
 * Writes the pages of a document to a PDF.
 *
 * A page that carries a redaction loses the words under its box: they are cut
 * out of the page, and a page that cannot be cut is written as a picture with
 * the boxes painted into it, so the text underneath them is gone from the file
 * in every case. A compression preset writes every page as a picture, which
 * makes the file smaller and takes the words of the file with it.
 */
export async function exportPages(
  doc: DocumentState,
  positions?: readonly number[],
  settings?: ExportSettings,
): Promise<ExportResult> {
  const pages = exportPlan(doc, positions);

  // A file that would hold no page is not written at all. Every writer goes
  // through here, so the empty file cannot come out of one of them.
  if (pages.length === 0) return { bytes: new Uint8Array(), losses: [] };

  const prepared = await flattenPages(
    new Map([[doc.id, doc.viewer]]),
    pages,
    settings?.compression ?? null,
  );

  const exportOpts: ExportOptions = {
    ...optionsOf(doc, pages, settings),
    compressImages: compressImagesOf(settings),
    pictureOfPage: pictureOf(new Map([[doc.id, doc.viewer]])),
    blackInkOnly: settings?.blackInkOnly,
    pixelProof: proofOf(settings),
  };
  const result = await exportPdf([{ docId: doc.id, document: doc.pdf }], prepared, exportOpts);
  return keepSmallerInImagesMode(
    result,
    settings,
    prepared,
    () => exportPdf([{ docId: doc.id, document: doc.pdf }], prepared, { ...exportOpts, compressImages: undefined }),
  );
}

async function keepSmallerInImagesMode(
  result: ExportResult,
  settings: ExportSettings | undefined,
  prepared: readonly ExportPage[],
  fallbackExport: () => Promise<ExportResult>,
): Promise<ExportResult> {
  if (
    !shrinksImages(settings?.compression) ||
    result.compressionKeptOriginal ||
    result.bytes.byteLength === 0 ||
    prepared.some((p) => Boolean(p.raster) && p.burns.some((b) => b.kind === 'redaction'))
  ) {
    return result;
  }
  const baseline = await fallbackExport();
  if (baseline.bytes.byteLength <= result.bytes.byteLength) {
    return { ...baseline, compressionKeptOriginal: true };
  }
  return result;
}

/**
 * The job of the pictures, when the mode of the preset keeps the words: the
 * pictures are written again on the canvas of the browser, and the words of
 * the pages stay words.
 */
function compressImagesOf(settings?: ExportSettings): CompressImages | undefined {
  const preset = settings?.compression;
  if (!shrinksImages(preset)) return undefined;
  return {
    dpi: preset!.dpi,
    quality: preset!.quality,
    pictureOfImage: shrinkImage,
  };
}

/**
 * The proof the export carries: the engine that reads the pictures, the reader
 * of the boxes and — when the export burns the translucent ink to black alone
 * — the verify of the file that was written.
 */
function proofOf(settings?: ExportSettings): PixelProofOptions {
  return {
    factory: tesseractEngineFactory,
    readPicture: readPictureOf,
    verifyBake: settings?.blackInkOnly ? verifyWrittenBake : undefined,
    verifyRestText:
      typeof window !== 'undefined' && typeof Worker !== 'undefined' ? verifyWrittenRestText : undefined,
    signal: settings?.signal,
  };
}

/**
 * The picture of a page, asked for by the export when the words under a
 * redaction cannot be cut out of the page itself.
 *
 * The boxes are painted into the picture, so the words under them are gone
 * from the file even when the page could not be cut.
 */
function pictureOf(
  viewers: ReadonlyMap<string, DocumentState['viewer']>,
): (request: PictureRequest) => Promise<PageRaster | null> {
  return async (request) => {
    const viewer = viewers.get(request.sourceDocId);
    if (!viewer) return null;
    return rasterizePage(viewer, request.sourceIndex, request.rotation, request.redactions);
  };
}

/**
 * The marks every written file carries, whether one document wrote it or a
 * merge did: the stamps, the seal, the header and the footer, the date. A
 * writer that assembles them by hand drops one.
 */
function fileOptionsOf(settings?: ExportSettings): ExportOptions {
  return {
    formTabOrder: settings?.formTabOrder,
    flattenForms: settings?.flattenForms,
    pdfa: settings?.pdfa,
    bates: settings?.bates ?? null,
    watermark: settings?.watermark ?? null,
    metadata: settings?.metadata ?? null,
    stripMetadata: settings?.stripMetadata ?? false,
    password: settings?.password || undefined,
    permissions: settings?.permissions,
    sanitize: settings?.sanitize
      ? {
          metadata: true,
          hiddenAnnotations: true,
          hiddenLayers: true,
          attachmentsAndScripts: true,
          privateData: true,
        }
      : undefined,
    optimizeResources: true,
    headerFooter: settings?.headerFooter ?? null,
    dateText: settings?.dateText,
    onProgress: settings?.onProgress,
  };
}

/**
 * The options an export of one document uses.
 */
function optionsOf(
  doc: DocumentState,
  pages: readonly { sourceIndex: number }[],
  settings?: ExportSettings,
): ExportOptions {
  return {
    ...fileOptionsOf(settings),
    formValues: settings?.formValues ? { [doc.id]: settings.formValues[doc.id] ?? {} } : undefined,
    batesPages: settings?.bates ? stampedPages(doc, pages, settings.batesScope) : [],
    watermarkPages: settings?.watermark
      ? watermarkPages(settings.watermark, pages.length).map((page) => page - 1)
      : [],
    metadata: settings?.metadata ?? doc.metadata,
    filename: settings?.filename ?? doc.name,
    outlines: settings?.outlines,
  };
}

/**
 * The pages of the export that carry a Bates stamp.
 *
 * The numbers run over the stamped pages alone, so a set of pages pulled out
 * of a file is numbered on its own.
 */
function stampedPages(
  doc: DocumentState,
  pages: readonly { sourceIndex: number }[],
  scope: BatesScope,
): number[] {
  if (scope === 'all') return pages.map((_page, index) => index);

  const selected = new Set(
    doc.selection
      .map((position) => doc.order[position]?.sourceIndex)
      .filter((sourceIndex): sourceIndex is number => sourceIndex !== undefined),
  );

  const stamped: number[] = [];
  pages.forEach((page, index) => {
    if (selected.has(page.sourceIndex)) stamped.push(index);
  });
  return stamped;
}

/**
 * The pages of the working document as pictures, one file per page.
 *
 * The document is written first, so the pictures carry the ink and the
 * markups of the workbench, and a redacted page is a picture with the boxes
 * painted into it.
 */
export async function exportImages(
  doc: DocumentState,
  format: 'png' | 'jpeg',
  settings?: ExportSettings,
): Promise<{ name: string; bytes: Uint8Array; type: string }[]> {
  const written = await exportPages(doc, undefined, settings ? { ...settings, password: null } : undefined);
  if (!written.bytes.length) return [];
  const viewer = await openViewer(written.bytes);
  try {
    return await documentImages(viewer, format, doc.name.replace(/\.pdf$/i, ''));
  } finally {
    await (viewer as { destroy?: () => Promise<void> }).destroy?.();
  }
}

/**
 * Extracts text or Markdown from the exported representation of the working
 * document so redactions are never leaked and inline text edits, form values,
 * reordering and deletions are reflected faithfully.
 */
export async function exportText(
  doc: DocumentState,
  format: TextExportFormat,
  settings?: ExportSettings,
): Promise<string | null> {
  const written = await exportPages(doc, undefined, settings ? { ...settings, password: null } : undefined);
  if (!written.bytes.length) return null;
  const viewer = await openViewer(written.bytes);
  try {
    const pages = Array.from({ length: viewer.numPages }, (_, index) => ({ sourceIndex: index }));
    return await extractDocumentText(viewer, pages, format, doc.name);
  } finally {
    await (viewer as { destroy?: () => Promise<void> }).destroy?.();
  }
}

/**
 * The pages a merge writes, in the order of the file.
 *
 * A range names the slots of the rail, the way extract and split count them:
 * a page the user deleted is in no file, a duplicated page is written as often
 * as the rail shows it, and the order of the rail is the order of the file.
 * `null` when a range cannot be read — half a merge is worse than none.
 */
export function mergePlan(
  docs: readonly DocumentState[],
  ranges: Record<string, string>,
): ExportPage[] | null {
  const pages: ExportPage[] = [];
  for (const doc of docs) {
    const parsed = parseRange(ranges[doc.id] ?? 'all', doc.order.length);
    if (parsed.error) return null;
    pages.push(...exportPlan(doc, parsed.pages.map((page) => page - 1)));
  }
  return pages;
}

/**
 * The bookmarks of the documents in the file a merge writes.
 *
 * A bookmark names a page of its document; in the file the page stands where
 * the merge put it. A bookmark of a page the range left out keeps its place
 * in the tree and loses its destination, the way it does in an export.
 */
function mergedOutlines(
  docs: readonly DocumentState[],
  pages: readonly ExportPage[],
): OutlineEntry[] {
  const entries: OutlineEntry[] = [];
  let offset = 0;
  for (const doc of docs) {
    const own = pages.filter((page) => page.sourceDocId === doc.id);
    const moved = (list: readonly OutlineEntry[]): OutlineEntry[] =>
      list.map((entry) => {
        const at =
          entry.pageIndex === null
            ? -1
            : own.findIndex((page) => page.sourceIndex === entry.pageIndex);
        return { ...entry, pageIndex: at < 0 ? null : offset + at, children: moved(entry.children) };
      });
    // A document the merge takes no page out of leaves no bookmark behind.
    if (own.length > 0) entries.push(...moved(doc.outline ?? []));
    offset += own.length;
  }
  return entries;
}

/**
 * The pages of several documents in one file.
 *
 * The bytes are empty when nothing would be written: a range that cannot be
 * read, or a queue whose pages are all deleted.
 */
export async function mergePages(
  docs: readonly DocumentState[],
  ranges: Record<string, string>,
  settings?: ExportSettings,
): Promise<ExportResult> {
  const pages = mergePlan(docs, ranges);
  // A range that cannot be read, and a queue whose pages are all deleted, write
  // no file at all: half a merge is worse than none.
  if (!pages || pages.length === 0) return { bytes: new Uint8Array(), losses: [] };

  const sources: PdfSource[] = docs.map((doc) => ({ docId: doc.id, document: doc.pdf }));
  const viewers = new Map(docs.map((doc) => [doc.id, doc.viewer]));

  // A page that carries a redaction loses the words under its box, the way an
  // export loses them: the text under the black box must not be readable.
  const prepared = await flattenPages(viewers, pages, settings?.compression ?? null);

  const exportOpts: ExportOptions = {
    ...fileOptionsOf(settings),
    formValues: settings?.formValues,
    batesPages: settings?.bates ? prepared.map((_page, index) => index) : [],
    watermarkPages: settings?.watermark
      ? watermarkPages(settings.watermark, prepared.length).map((page) => page - 1)
      : [],
    metadata: settings?.metadata ?? docs[0]?.metadata ?? null,
    // The header names the file the way the header of an export names it.
    filename: settings?.filename ?? 'openpdf-merged.pdf',
    fileOutlines: mergedOutlines(docs, pages),
    compressImages: compressImagesOf(settings),
    pictureOfPage: pictureOf(viewers),
    blackInkOnly: settings?.blackInkOnly,
    pixelProof: proofOf(settings),
  };
  const result = await exportPdf(sources, prepared, exportOpts);
  return keepSmallerInImagesMode(
    result,
    settings,
    prepared,
    () => exportPdf(sources, prepared, { ...exportOpts, compressImages: undefined }),
  );
}
