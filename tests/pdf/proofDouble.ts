/**
 * Doubles of the proof of a picture page, for the tests that prove an export
 * without a real engine.
 *
 * The proof reads every box alone and then the band beside it. The machine
 * here reads only what the picture holds: a box alone is solid ink and reads
 * nothing; the band or the page around it carries a control word in its
 * corner, beside the box. The first byte of a picture says which of the two
 * it is.
 */
import type { PixelRect } from '../../src/core/types';
import type { PixelProofOptions } from '../../src/pdf/bakePlan';
import type { OcrEngine, OcrImage } from '../../src/pdf/ocr/engine';

/** The picture of a crop of a page whose redactions are `boxes`. */
export function pictureOfCrop(rect: PixelRect, boxes: readonly PixelRect[]): OcrImage {
  const ink = boxes.some((box) => box.width === rect.width && box.height === rect.height);
  return { bytes: new Uint8Array([ink ? 0 : 1]), width: rect.width, height: rect.height };
}

export function engineReading(): OcrEngine {
  return {
    recognize: (image) =>
      Promise.resolve(
        image.bytes[0] === 0
          ? []
          : [{ text: 'control', confidence: 95, left: 0, top: 0, width: 5, height: 5 }],
      ),
    terminate: () => Promise.resolve(),
  };
}

/** The proof of the picture pages over that machine. `boxes` are the redactions its picture carries painted. */
export function pixelProofOf(...boxes: PixelRect[]): PixelProofOptions {
  return {
    factory: () => Promise.resolve(engineReading()),
    readPicture: () => (rect) => Promise.resolve(pictureOfCrop(rect, boxes)),
  };
}
