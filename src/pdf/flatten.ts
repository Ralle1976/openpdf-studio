/**
 * The pages that are written as pictures instead of as pages.
 *
 * A compression preset turns every page into a picture, because a picture of
 * a page at a lower resolution weighs less than the words it carries. A
 * redaction does not: the words under its box are cut out of the page, and
 * the page keeps the rest of its words. A page the cut cannot follow falls
 * back to the picture of the page, and that picture is asked for by the
 * export, which is the one that writes the page.
 *
 * The boxes of a redaction are painted into a picture that is written for a
 * compression: the pixels under a box are gone with the words.
 */
import type { PDFDocumentProxy } from 'pdfjs-dist';

import type { CompressionPreset } from '../core/compression';
import { writesPictures } from '../core/compression';
import type { ExportPage } from '../core/types';
import { rasterizePage } from './raster';

/**
 * The pages of an export, with the pages a preset of the mode of pictures
 * rendered as pictures.
 *
 * A preset of the mode of images leaves the pages as they are: the pictures
 * they carry are written again further down, smaller, and the words of the
 * pages stay words (AT-X81).
 *
 * The viewers are the documents of the export, by their id: a merge writes the
 * pages of several documents into one file.
 */
export async function flattenPages(
  viewers: ReadonlyMap<string, PDFDocumentProxy>,
  pages: readonly ExportPage[],
  compression: CompressionPreset | null,
): Promise<ExportPage[]> {
  const shrink = writesPictures(compression);
  const prepared: ExportPage[] = [];

  for (const page of pages) {
    const viewer = viewers.get(page.sourceDocId);
    if (!viewer || !shrink) {
      prepared.push(page);
      continue;
    }

    const redactions = page.burns.filter((burn) => burn.kind === 'redaction').map((burn) => burn.rect);
    const raster = await rasterizePage(viewer, page.sourceIndex, page.rotation, redactions, {
      dpi: compression!.dpi,
      format: 'jpeg',
      quality: compression!.quality,
    });
    prepared.push({ ...page, raster });
  }

  return prepared;
}
