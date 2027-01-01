/**
 * The hidden marks of a written file, and the refusal when one is left.
 *
 * §4 promises the user a word, not a stripping: an annotation can be marked
 * invisible, hidden or not-for-viewing in the file and still travel with the
 * export. The report of the export names how many such marks travelled — and
 * where the strip was asked for, a mark that stayed behind refuses the file,
 * because the promise of §4 is the file, not the attempt.
 */
import type { PDFDocument } from '@cantoo/pdf-lib';

import { PdfError } from './document';
import { hiddenAnnotationsOf } from './hiddenFlags';
import type { HiddenLayers } from './optionalContent';

/**
 * How many hidden marks the written file carries, and the refusal where the
 * strip was asked for and one of them stayed.
 */
export function hiddenMarksOf(
  output: PDFDocument,
  hiddenLayers: HiddenLayers,
  askedForStrip: boolean,
): number {
  // A hidden mark that a layer of the source hid is a hidden mark still.
  const hidden = hiddenAnnotationsOf(output, hiddenLayers.names);
  // A hidden mark that is still in the table after the sweep is in the file,
  // behind a link the strip does not know.
  if (askedForStrip && hidden > 0) {
    throw new PdfError(
      'unsupported',
      'The export could not take every hidden annotation out of the file, so no file was written.',
    );
  }
  return hidden;
}
