/**
 * A canvas of the browser, and the PNG of it that the vault can keep.
 *
 * The vault keeps a data URL only up to a cap (`MAX_IMAGE_DATA_URL_LENGTH`), so
 * the PNG the workbench makes for a signature is held to the same cap where it
 * is made: the upload does it, and so does the export when it writes a raster
 * again. Every step draws the canvas a quarter smaller; a PNG that stays over
 * the cap after four of them is not handed out at all, because the caller knows
 * what an image without a PNG of its own is worth.
 */
import { MAX_IMAGE_DATA_URL_LENGTH } from '../core/keptParse';

/** A canvas of `width` x `height` pixels, or null where there is no document. */
export function createCanvas(width: number, height: number): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  return canvas;
}

/**
 * The PNG of a canvas as a data URL up to the cap of the vault, or null when
 * four steps of shrinking do not bring it there.
 */
export function boundedPngDataUrl(canvas: HTMLCanvasElement): string | null {
  if (typeof canvas.toDataURL !== 'function') return null;
  let current = canvas;
  let dataUrl = current.toDataURL('image/png');
  for (let step = 0; step < 4 && dataUrl.length > MAX_IMAGE_DATA_URL_LENGTH; step += 1) {
    const nextW = Math.max(1, Math.round(current.width * 0.75));
    const nextH = Math.max(1, Math.round(current.height * 0.75));
    if (nextW === current.width && nextH === current.height) break;
    const scaled = createCanvas(nextW, nextH);
    const sctx = scaled?.getContext('2d');
    if (!scaled || !sctx || typeof sctx.drawImage !== 'function') break;
    sctx.drawImage(current, 0, 0, nextW, nextH);
    current = scaled;
    dataUrl = current.toDataURL('image/png');
  }
  return dataUrl.length <= MAX_IMAGE_DATA_URL_LENGTH ? dataUrl : null;
}
