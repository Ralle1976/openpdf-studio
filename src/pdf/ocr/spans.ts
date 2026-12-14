import { displayedRectToUser, displayedSize } from '../../core/frame';
import type { PageBox } from '../../core/frame';
import type { PixelRect, TextSpan } from '../../core/types';
import type { OcrWord } from './engine';

/**
 * Converts OCR pixels into the PDF user space the existing search consumes.
 * A trailing space keeps words searchable as phrases; no search UI consumes
 * this seam in V1.
 */
export function spansOfWords(
  words: readonly OcrWord[],
  scale: number,
  box: PageBox,
  rotation = 0,
  crop: Pick<PixelRect, 'x' | 'y'> = { x: 0, y: 0 },
): TextSpan[] {
  if (scale <= 0) return [];
  const displayedHeight = displayedSize(box, rotation).height;
  return words.map((word, index) => {
    const displayed = {
      x: (crop.x + word.left) / scale,
      y: displayedHeight - (crop.y + word.top + word.height) / scale,
      width: word.width / scale,
      height: word.height / scale,
    };
    const rect = displayedRectToUser(box, rotation, displayed);
    return {
      str: index === words.length - 1 ? word.text : `${word.text} `,
      ...rect,
    };
  });
}
