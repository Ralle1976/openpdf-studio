/**
 * The pages of a document as pictures.
 *
 * The pages are rendered out of a written file rather than out of the working
 * document: the file carries the ink, the markups and the flattened redactions,
 * so a picture of it carries them too.
 */
import type { PDFDocumentProxy } from 'pdfjs-dist';

import { rasterizePage } from './raster';

/** One page as a picture. */
export interface PageImage {
  /** The encoded picture. */
  bytes: Uint8Array;
  /** The media type of the picture. */
  type: string;
  /** The name of the file the picture is written under. */
  name: string;
}

/** The resolution of a written page, in dots per inch. */
export const IMAGE_DPI = 150;

/** The quality of a written JPEG. */
const IMAGE_QUALITY = 0.92;

/**
 * Every page of a document as a picture, in the order of the pages.
 *
 * A PNG is written for a picture that has to stay sharp; a JPEG is written
 * for a picture that has to stay small.
 */
export async function documentImages(
  viewer: PDFDocumentProxy,
  format: 'png' | 'jpeg',
  name: string,
): Promise<PageImage[]> {
  const images: PageImage[] = [];

  for (let number = 1; number <= viewer.numPages; number += 1) {
    const raster = await rasterizePage(viewer, number - 1, 0, [], {
      dpi: IMAGE_DPI,
      format,
      quality: format === 'jpeg' ? IMAGE_QUALITY : undefined,
    });
    images.push({
      bytes: raster.bytes,
      type: format === 'jpeg' ? 'image/jpeg' : 'image/png',
      name: `${name}-${String(number).padStart(3, '0')}.${format === 'jpeg' ? 'jpg' : 'png'}`,
    });
  }

  return images;
}
