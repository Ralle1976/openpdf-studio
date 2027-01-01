/**
 * Embedding PNG and JPEG signature images into exported PDF pages, including
 * optional black-ink-only luminance conversion and deterministic SHA-256
 * signature audit metadata footers.
 */
import { degrees, rgb } from '@cantoo/pdf-lib';
import type { PDFDocument, PDFImage, PDFPage } from '@cantoo/pdf-lib';

import { displayedToUser } from '../core/frame';
import type { PageBox } from '../core/frame';
import { decodeBase64ImageDataUrl, MAX_SIGNATURE_RASTER_DIM, pngSizeOf } from '../core/imageDataUrl';
import { EMBEDDABLE_IMAGE_DATA_URL, RASTER_IMAGE_DATA_URL } from '../core/keptParse';
import type { BurnLayer } from '../core/types';
import type { BurnSpace } from './burn';
import { boundedPngDataUrl } from './canvasPng';
import type { BurnFonts } from './faces';

export interface ParsedImageDataUrl {
  format: 'png' | 'jpeg';
  bytes: Uint8Array;
}

/**
 * Decodes a base64 PNG or JPEG data URL into raw image bytes without network
 * or `fetch` calls so export stays strictly offline and synchronous-safe.
 */
export function parseImageDataUrl(dataUrl: string): ParsedImageDataUrl | null {
  return decodeBase64ImageDataUrl(dataUrl);
}

/**
 * Whether the data URL carries a raster type the export cannot embed as it is.
 *
 * The vault takes a signature image of any raster type; the PDF format knows
 * PNG and JPEG. The browser draws the other types, so they are written again
 * as a PNG — with the same pixels and the same transparency.
 */
export function isConvertibleRaster(dataUrl: string): boolean {
  return RASTER_IMAGE_DATA_URL.test(dataUrl) && !EMBEDDABLE_IMAGE_DATA_URL.test(dataUrl);
}

/** Whether a PNG is past the budget of a signature raster, read from its header alone. */
function pastTheBudget(bytes: Uint8Array): boolean {
  const size = pngSizeOf(bytes);
  return size !== null && Math.max(size.width, size.height) > MAX_SIGNATURE_RASTER_DIM;
}

/**
 * Draws a raster inside the budget of the upload and hands the PNG of it back.
 *
 * The data URL stands as it is when the browser cannot draw it: no canvas, no
 * image, or a type the browser does not know. A canvas that refuses to give
 * its bytes back is no reason to hold the whole export up: the image stands as
 * it is, and the export names it.
 */
async function drawnAsPng(
  dataUrl: string,
  paint: (context: CanvasRenderingContext2D, width: number, height: number) => void,
): Promise<string> {
  if (typeof document === 'undefined' || typeof Image === 'undefined') {
    return dataUrl;
  }

  // A browser that cannot draw on a canvas cannot draw the raster either.
  const canvas = document.createElement('canvas');
  if (typeof canvas.getContext !== 'function') return dataUrl;
  const ctx = canvas.getContext('2d');
  if (!ctx) return dataUrl;

  // The image is decoded on demand: a browser that cannot say when the raster
  // is ready would keep the export waiting for it.
  const img = new Image();
  if (typeof img.decode !== 'function') return dataUrl;
  img.src = dataUrl;
  try {
    await img.decode();
  } catch {
    return dataUrl;
  }

  const w = img.naturalWidth || img.width || 0;
  const h = img.naturalHeight || img.height || 0;
  if (w <= 0 || h <= 0) return dataUrl;
  if (typeof ctx.getImageData !== 'function' || typeof canvas.toDataURL !== 'function') {
    return dataUrl;
  }

  // A small file can carry many pixels, and a canvas costs four bytes a pixel:
  // the raster is drawn no larger than the upload would have kept it.
  const scale = Math.min(1, MAX_SIGNATURE_RASTER_DIM / Math.max(w, h));
  const width = Math.max(1, Math.round(w * scale));
  const height = Math.max(1, Math.round(h * scale));

  try {
    canvas.width = width;
    canvas.height = height;
    ctx.clearRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);
    paint(ctx, width, height);
    return boundedPngDataUrl(canvas) ?? dataUrl;
  } catch {
    return dataUrl;
  }
}

/**
 * Writes a raster the export does not embed as it is again as a PNG: a type
 * the file does not know, or a PNG past the budget of a signature raster.
 *
 * The data URL stands as it is when the browser cannot draw it; the export
 * names the image then, and the layer stands without it.
 */
export async function convertImageToPng(dataUrl: string): Promise<string> {
  return drawnAsPng(dataUrl, () => {});
}

/**
 * Converts a PNG/JPEG signature image data URL into pure `#000000` black ink
 * while preserving alpha transparency (used when `blackInkOnly` export is active).
 * Falls back to the original data URL when DOM 2D canvas is unavailable.
 */
export async function convertImageToBlackInk(dataUrl: string): Promise<string> {
  return drawnAsPng(dataUrl, (ctx, w, h) => {
    const imageData = ctx.getImageData(0, 0, w, h);
    const { data } = imageData;

    for (let i = 0; i < data.length; i += 4) {
      const a = data[i + 3] ?? 0;
      if (a <= 4) continue;
      const r = data[i] ?? 0;
      const g = data[i + 1] ?? 0;
      const b = data[i + 2] ?? 0;
      const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      // Convert opaque light paper to transparent if present, and force remaining ink to pure black.
      if (lum >= 245 && a >= 250) {
        data[i + 3] = 0;
      } else {
        data[i] = 0;
        data[i + 1] = 0;
        data[i + 2] = 0;
      }
    }

    ctx.putImageData(imageData, 0, 0);
  });
}

/**
 * Embeds all unique image-based BurnLayer signatures into `output` once and
 * returns a lookup map keyed by `burn.imageDataUrl`.
 *
 * An image the export cannot embed — a raster type the PDF format does not
 * know and the browser cannot draw, or a payload that does not decode — is
 * left out of the map: the layer stands without it, and the export names the
 * loss.
 */
export async function embedBurnImages(
  output: PDFDocument,
  burns: readonly BurnLayer[],
  options: { blackInkOnly?: boolean; cache?: Map<string, PDFImage>; lost?: Set<string> } = {},
): Promise<Map<string, PDFImage>> {
  const map = options.cache ?? new Map<string, PDFImage>();

  for (const burn of burns) {
    if (burn.kind !== 'signature' || !burn.imageDataUrl) continue;
    if (map.has(burn.imageDataUrl)) continue;
    // An image that could not be embedded once will not be embedded on the
    // next page either: it is not tried again.
    if (options.lost?.has(burn.imageDataUrl)) continue;

    const sourceUrl = options.blackInkOnly
      ? await convertImageToBlackInk(burn.imageDataUrl)
      : burn.imageDataUrl;
    const asIs = parseImageDataUrl(sourceUrl);
    // The vault keeps a signature of any raster type; the file knows PNG and
    // JPEG. The browser draws the others, so they are written again as a PNG.
    // So is a PNG past the budget: the engine decodes it on its own, pixel by
    // pixel. A JPEG it copies without a look into it: that stands as it is.
    const drawnAgain =
      isConvertibleRaster(sourceUrl) || (asIs?.format === 'png' && pastTheBudget(asIs.bytes));
    const parsed = drawnAgain ? parseImageDataUrl(await convertImageToPng(sourceUrl)) : asIs;
    if (!parsed) {
      options.lost?.add(burn.imageDataUrl);
      continue;
    }

    // A corrupt or truncated raster payload must never abort the export of the
    // whole document: skip the broken image and let the layer degrade cleanly.
    try {
      const embedded =
        parsed.format === 'png'
          ? await output.embedPng(parsed.bytes)
          : await output.embedJpg(parsed.bytes);
      map.set(burn.imageDataUrl, embedded);
    } catch {
      options.lost?.add(burn.imageDataUrl);
      continue;
    }
  }

  return map;
}

export interface DocumentDigestPreview {
  sha256: string;
  preview: string;
}

/**
 * Computes a deterministic SHA-256 digest and 16-char hex preview over PDF bytes
 * using WebCrypto without external dependencies.
 */
export async function computeDocumentDigestPreview(
  bytes: Uint8Array,
): Promise<DocumentDigestPreview> {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const digest = await globalThis.crypto.subtle.digest('SHA-256', copy.buffer);
  const sha256 = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
  return { sha256, preview: sha256.slice(0, 16) };
}

export interface SignatureAuditFooterOptions {
  signer?: string;
  signedAt?: string;
  digestHex: string;
}

/**
 * Formats a deterministic single-line flattened audit metadata footer string.
 */
export function formatSignatureAuditFooter(options: SignatureAuditFooterOptions): string {
  const parts = ['Flattened Signature Audit'];
  if (options.signer?.trim()) parts.push(`Signer: ${options.signer.trim()}`);
  if (options.signedAt?.trim()) parts.push(`Date: ${options.signedAt.trim()}`);
  parts.push(`SHA-256: ${options.digestHex.slice(0, 16)}`);
  return parts.join(' | ');
}

/**
 * Draws the flattened signature audit metadata footer onto a page margin,
 * respecting user vs displayed coordinate spaces and page rotation.
 */
export function drawSignatureAuditFooter(
  page: PDFPage,
  footerText: string,
  box: PageBox,
  rotation: number,
  fonts: BurnFonts,
  space: BurnSpace,
  blackInkOnly = false,
): void {
  const anchor =
    space === 'displayed'
      ? { x: 24, y: 12 }
      : displayedToUser(box, rotation, { x: 24, y: 12 });
  const angle = space === 'displayed' ? 0 : rotation;
  const color = blackInkOnly ? rgb(0, 0, 0) : rgb(0.29, 0.33, 0.41);

  page.drawText(footerText, {
    x: anchor.x,
    y: anchor.y,
    size: 7,
    font: fonts.regular,
    color,
    rotate: degrees(angle),
    opacity: 1,
  });
}
