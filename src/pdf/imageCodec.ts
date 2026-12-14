/**
 * The writer of the pictures, on the canvas of the browser.
 *
 * The codec reads a picture the file carries — the bytes of a JPEG, or the
 * plain colours of a picture without a mask — and writes the same picture
 * smaller, at the size the sheet asked for and at the quality the preset
 * named. The browser reads and writes the pictures, so the codec is a part
 * of the workbench that runs where the workbench runs; the suite hands its
 * own writer in, the way it does for the pictures of the pages.
 */
import type { ShrunkPicture } from './compressImages';

/**
 * Writes the same picture smaller: the picture in, a JPEG of the target size
 * out — or null when the browser cannot read what the file carries.
 */
export async function shrinkImage(
  bytes: Uint8Array,
  mime: string,
  width: number,
  height: number,
  targetWidth: number,
  targetHeight: number,
  quality: number,
): Promise<ShrunkPicture | null> {
  const picture = await pictureOf(bytes, mime, width, height);
  if (!picture) return null;

  const canvas = document.createElement('canvas');
  canvas.width = targetWidth;
  canvas.height = targetHeight;
  const context = canvas.getContext('2d');
  if (!context) {
    picture.close();
    return null;
  }
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = 'high';
  context.drawImage(picture, 0, 0, targetWidth, targetHeight);
  picture.close();

  const blob = await new Promise<Blob | null>((resolve) => {
    canvas.toBlob(resolve, 'image/jpeg', quality);
  });
  if (!blob) return null;
  return { bytes: new Uint8Array(await blob.arrayBuffer()), width: targetWidth, height: targetHeight };
}

/**
 * The picture the browser read, or null when it could not: the bytes of a
 * JPEG are read as the picture they are, the plain colours of a picture
 * without a mask are read as the pixels they are.
 */
async function pictureOf(
  bytes: Uint8Array,
  mime: string,
  width: number,
  height: number,
): Promise<ImageBitmap | null> {
  if (typeof createImageBitmap !== 'function') return null;
  try {
    if (mime === 'image/raw') {
      // ImageData needs a buffer of its own, not one shared with the file.
      const pixels = new Uint8ClampedArray(bytes);
      return await createImageBitmap(new ImageData(pixels, width, height));
    }
    return await createImageBitmap(new Blob([bytes as unknown as BlobPart], { type: mime }));
  } catch {
    return null;
  }
}
