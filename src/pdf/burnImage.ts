/**
 * Embedding PNG and JPEG signature images into exported PDF pages, including
 * optional black-ink-only luminance conversion and deterministic SHA-256
 * signature audit metadata footers.
 */
import { degrees, rgb } from '@cantoo/pdf-lib';
import type { PDFDocument, PDFImage, PDFPage } from '@cantoo/pdf-lib';

import { displayedToUser } from '../core/frame';
import type { PageBox } from '../core/frame';
import { decodeBase64ImageDataUrl } from '../core/imageDataUrl';
import { EMBEDDABLE_IMAGE_DATA_URL, RASTER_IMAGE_DATA_URL } from '../core/keptParse';
import type { BurnLayer, ExportPage } from '../core/types';
import type { BurnSpace } from './burn';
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

/**
 * The least alpha a pixel shows at. The black ink leaves a pixel below it as
 * it is — the picture barely shows it — and the read-back of the bake does not
 * ask about it either.
 */
export const BLACK_INK_ALPHA_FLOOR = 4;

/**
 * Draws a raster into a canvas of its own size and hands the PNG of it back.
 *
 * Returns `null` when the browser cannot draw the raster: no canvas, no
 * image, or a type the browser does not know. A canvas that refuses to give
 * its bytes back is no reason to hold the whole export up — the image is not
 * written, and the export names it.
 */
async function drawnAsPng(
  dataUrl: string,
  paint: (context: CanvasRenderingContext2D, width: number, height: number) => void,
): Promise<string | null> {
  if (typeof document === 'undefined' || typeof Image === 'undefined') {
    return null;
  }

  // A browser that cannot draw on a canvas cannot draw the raster either.
  const canvas = document.createElement('canvas');
  if (typeof canvas.getContext !== 'function') return null;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  // The image is decoded on demand: a browser that cannot say when the raster
  // is ready would keep the export waiting for it.
  const img = new Image();
  if (typeof img.decode !== 'function') return null;
  img.src = dataUrl;
  try {
    await img.decode();
  } catch {
    return null;
  }

  const w = img.naturalWidth || img.width || 0;
  const h = img.naturalHeight || img.height || 0;
  if (w <= 0 || h <= 0) return null;
  if (typeof ctx.getImageData !== 'function' || typeof canvas.toDataURL !== 'function') {
    return null;
  }

  try {
    canvas.width = w;
    canvas.height = h;
    ctx.clearRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);
    paint(ctx, w, h);
    return canvas.toDataURL('image/png');
  } catch {
    return null;
  }
}

/**
 * Writes a raster the export cannot embed as it is again as a PNG.
 *
 * Returns `null` when the browser cannot draw it; the export names the image
 * then, and the layer stands without it.
 */
export async function convertImageToPng(dataUrl: string): Promise<string | null> {
  return drawnAsPng(dataUrl, () => {});
}

/**
 * Converts a PNG/JPEG signature image data URL into pure `#000000` black ink
 * while preserving alpha transparency (used when `blackInkOnly` export is active).
 *
 * Returns `null` when the picture could not be turned black. The caller
 * leaves it out and names it then: a picture is never written in its colours
 * where the black ink was asked for (#159).
 */
export async function convertImageToBlackInk(dataUrl: string): Promise<string | null> {
  return drawnAsPng(dataUrl, (ctx, w, h) => {
    const imageData = ctx.getImageData(0, 0, w, h);
    const { data } = imageData;

    for (let i = 0; i < data.length; i += 4) {
      const a = data[i + 3] ?? 0;
      if (a <= BLACK_INK_ALPHA_FLOOR) continue;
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
 * loss. Under the black ink a picture that could not be turned black is left
 * out the same way: it is never written in its colours (#159).
 */
export async function embedBurnImages(
  output: PDFDocument,
  burns: readonly BurnLayer[],
  options: {
    blackInkOnly?: boolean;
    cache?: Map<string, PDFImage>;
    lost?: Set<string>;
    /** The data URL the file carries of each image, by the data URL of the layer. */
    written?: Map<string, string>;
    signal?: AbortSignal;
  } = {},
): Promise<Map<string, PDFImage>> {
  const map = options.cache ?? new Map<string, PDFImage>();

  for (const burn of burns) {
    if (burn.kind !== 'signature' || !burn.imageDataUrl) continue;
    if (map.has(burn.imageDataUrl)) continue;
    // An image that could not be embedded once will not be embedded on the
    // next page either: it is not tried again.
    if (options.lost?.has(burn.imageDataUrl)) continue;
    if (options.signal?.aborted) throw new DOMException('The export was cancelled.', 'AbortError');

    let sourceUrl = burn.imageDataUrl;
    if (options.blackInkOnly) {
      const black = await convertImageToBlackInk(sourceUrl);
      if (!black) {
        options.lost?.add(burn.imageDataUrl);
        continue;
      }
      sourceUrl = black;
    }
    let parsed = parseImageDataUrl(sourceUrl);
    if (!parsed && isConvertibleRaster(sourceUrl)) {
      // The vault keeps a signature of any raster type; the file knows PNG and
      // JPEG. The browser draws the others, so they are written again as a PNG.
      const png = await convertImageToPng(sourceUrl);
      if (png) {
        parsed = parseImageDataUrl(png);
        if (parsed) sourceUrl = png;
      }
    }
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
      options.written?.set(burn.imageDataUrl, sourceUrl);
    } catch {
      options.lost?.add(burn.imageDataUrl);
      continue;
    }
  }

  return map;
}

/** The signature images of an export: those in the file, those lost, and what the file carries of each. */
export interface SignatureImages {
  images: Map<string, PDFImage>;
  lost: Set<string>;
  written: Map<string, string>;
}

/**
 * Writes the images of every signature of the export into `output` before a
 * page is written.
 *
 * The drawing falls through to the words of a signature whose image is not in
 * the file, so the gate of the ink has to know the images before it asks about
 * the words (#158). The bake hands the proof the pictures the file carries,
 * and under the black ink a picture that could not be turned black is among
 * the lost ones (#159).
 */
export async function embedSignatureImages(
  output: PDFDocument,
  pages: readonly ExportPage[],
  options: { blackInkOnly?: boolean; signal?: AbortSignal } = {},
): Promise<SignatureImages> {
  const signatures: SignatureImages = { images: new Map(), lost: new Set(), written: new Map() };
  await embedBurnImages(output, pages.flatMap((entry) => entry.burns), {
    blackInkOnly: options.blackInkOnly,
    cache: signatures.images,
    lost: signatures.lost,
    written: signatures.written,
    signal: options.signal,
  });
  return signatures;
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
