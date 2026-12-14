/**
 * Export Suite Pro batch rasterizer supporting 150 / 300 DPI, page selection,
 * cancellation via AbortSignal, and progress reporting (Wave P4).
 */
import type { PDFDocumentProxy } from 'pdfjs-dist';

import type { PageImage } from './pageImages';
import { rasterizePage } from './raster';

export interface BatchImageExportOptions {
  dpi?: 150 | 300;
  quality?: number;
  /** 1-based page numbers inside the exported document; omitted = all pages. */
  pages?: readonly number[];
  signal?: AbortSignal;
  onProgress?: (current: number, total: number) => void;
}

/**
 * Renders chosen (or all) pages from a written PDF into PNG/JPG images cleanly.
 */
export async function exportDocumentImagesBatch(
  viewer: PDFDocumentProxy,
  format: 'png' | 'jpeg',
  baseName: string,
  options: BatchImageExportOptions = {},
): Promise<PageImage[]> {
  const dpi = options.dpi ?? 150;
  const quality = options.quality ?? 0.92;
  const targets =
    options.pages && options.pages.length > 0
      ? options.pages.filter((n) => n >= 1 && n <= viewer.numPages)
      : Array.from({ length: viewer.numPages }, (_, index) => index + 1);

  const images: PageImage[] = [];
  for (let i = 0; i < targets.length; i += 1) {
    if (options.signal?.aborted) {
      throw new DOMException('The export was cancelled.', 'AbortError');
    }
    const pageNumber = targets[i]!;
    options.onProgress?.(i + 1, targets.length);
    const raster = await rasterizePage(viewer, pageNumber - 1, 0, [], {
      dpi,
      format,
      quality: format === 'jpeg' ? quality : undefined,
      signal: options.signal,
    });
    images.push({
      bytes: raster.bytes,
      type: format === 'jpeg' ? 'image/jpeg' : 'image/png',
      name: `${baseName}-${String(pageNumber).padStart(3, '0')}-${dpi}dpi.${format === 'jpeg' ? 'jpg' : 'png'}`,
    });
  }
  return images;
}
