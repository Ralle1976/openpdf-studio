/**
 * A page whose text was cut out of it.
 *
 * The cut works on the bytes of a page, so it cannot work on the page the
 * user has open: the document in the workbench keeps its words, and a redaction
 * that is taken away leaves them standing. The cut therefore works on a copy,
 * in a document of its own, and the export writes the copy.
 *
 * A page the walker cannot follow is not cut: the copy is dropped, and the
 * caller falls back to the picture of the page, which removes every pixel
 * under the boxes at once. A page that is dropped leaves nothing behind in
 * the file - the copy never stood in it.
 */
import { PDFDocument } from '@cantoo/pdf-lib';

import type { PageRaster, Rect } from '../core/types';
import { cutRedactedText } from './redact';

/** A page whose text under the boxes was cut out of it. */
export interface CutPage {
  /** The document that holds the cut page. */
  document: PDFDocument;
  /** The place of the cut page in that document. */
  index: number;
}

/**
 * Cuts the text under the boxes out of a copy of a page.
 *
 * Null when the page cannot be cut: the caller falls back to the picture of
 * the page, which hides the words under the boxes in every case.
 */
export async function cutPageText(
  source: PDFDocument,
  index: number,
  redactions: readonly Rect[],
): Promise<CutPage | null> {
  if (redactions.length === 0) return null;

  const scratch = await PDFDocument.create({ updateMetadata: false });
  const [copy] = await scratch.copyPages(source, [index]);
  if (!copy) return null;
  // A copied page stands outside the document until it is added to it.
  scratch.addPage(copy);
  if (!cutRedactedText(copy, redactions)) return null;

  return { document: scratch, index: 0 };
}

/** What a page that carries a redaction is written as. */
export interface RedactedPage {
  /** The page whose words were cut out; null when the page stays as it is. */
  cut: CutPage | null;
  /** The picture of the page; null when the page keeps its own content. */
  picture: PageRaster | null;
}

/**
 * Takes the words under the boxes out of a page.
 *
 * The page is cut when the walker can follow it. A page the walker cannot
 * follow is written as the picture of the page, which hides the words under
 * the boxes in every case. A page that can be neither cut nor pictured is
 * written by nobody: the caller refuses the export rather than write the
 * words the user asked to have gone.
 */
export async function redactPage(
  source: PDFDocument,
  index: number,
  redactions: readonly Rect[],
  pictureOfPage: () => Promise<PageRaster | null>,
): Promise<RedactedPage> {
  if (redactions.length === 0) return { cut: null, picture: null };

  const cut = await cutPageText(source, index, redactions);
  if (cut) return { cut, picture: null };

  return { cut: null, picture: await pictureOfPage() };
}
