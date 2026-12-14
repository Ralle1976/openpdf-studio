/**
 * The crop a written page keeps (§4.24).
 *
 * A page copied out of its source carries the crop box of the source, so the
 * rectangle the user drew is narrowed by the free edge of that sheet again
 * before it is written. A page that was written as the picture of its source
 * carries no user space of its own: the picture is the sheet as a reader sees
 * it, so the rectangle travels through the rotation of the page and is
 * clamped to the picture before it is written.
 */
import type { PDFPage } from '@cantoo/pdf-lib';

import { clampCrop } from '../core/crop';
import { displayedRect } from '../core/frame';
import type { PageBox } from '../core/frame';
import type { Rect } from '../core/types';

/**
 * Writes the crop of a page into the written file.
 *
 * `displayed` names the frame of the written page: a copied page keeps the
 * user space of its source, and a page made from a picture carries the sheet
 * as a reader sees it. A crop that is no crop of the written sheet is left
 * out rather than written as a sliver.
 */
export function writeCrop(
  page: PDFPage,
  crop: Rect | undefined,
  box: PageBox,
  rotation: number,
  displayed: boolean,
): void {
  if (!crop) return;

  let kept: Rect | null;
  if (displayed) {
    const size = page.getSize();
    const seen = displayedRect(box, rotation, crop);
    kept = clampCrop(seen, { x: 0, y: 0, width: size.width, height: size.height });
  } else {
    kept = clampCrop(crop, box);
  }
  if (kept) page.setCropBox(kept.x, kept.y, kept.width, kept.height);
}
