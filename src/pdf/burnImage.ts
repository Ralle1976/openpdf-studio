/**
 * Embedding PNG and JPEG signature images into exported PDF pages, including
 * optional black-ink-only luminance conversion and deterministic SHA-256
 * signature audit metadata footers.
 */
import { degrees, rgb } from '@cantoo/pdf-lib';
import type { PDFDocument, PDFImage, PDFPage } from '@cantoo/pdf-lib';

import { displayedToUser } from '../core/frame';
import type { PageBox } from '../core/frame';
import { decodeBase64ImageDataUrl, declaredPixels, MAX_IMAGE_PIXELS } from '../core/imageDataUrl';
import type { BurnLayer } from '../core/types';
import type { BurnSpace } from './burn';
import { fitCanvas } from './canvasBudget';
import { PdfError } from './document';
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
 * Converts a PNG/JPEG signature image data URL into pure `#000000` black ink
 * while preserving alpha transparency (used when `blackInkOnly` export is active).
 * Falls back to the original data URL when DOM 2D canvas is unavailable.
 *
 * The image is drawn on a canvas inside the budget of a canvas, whatever its
 * size: a record can carry an image of thousands of megapixels in a few
 * hundred kilobytes, and the pixel loop walks the canvas and nothing else.
 *
 * The size is read out of the header before the picture is decoded: the
 * browser decodes the whole of it before the canvas is drawn, and a picture
 * of thousands of megapixels costs the tab a gigabyte before anything can
 * refuse it. Such an image refuses the export by name.
 */
export async function convertImageToBlackInk(dataUrl: string): Promise<string> {
  if (typeof document === 'undefined' || typeof Image === 'undefined') {
    return dataUrl;
  }
  // Only a PNG or a JPEG is embedded; another type is left to the embedder.
  if (!/^data:image\/(png|jpe?g);/i.test(dataUrl.trim())) return dataUrl;
  const pixels = declaredPixels(dataUrl);
  if (pixels !== null && pixels > MAX_IMAGE_PIXELS) {
    throw new PdfError(
      'unsupported',
      'A signature image of the export declares more pixels than a canvas takes, so no file was written.',
    );
  }

  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const w = img.naturalWidth || img.width || 0;
      const h = img.naturalHeight || img.height || 0;
      if (w <= 0 || h <= 0) {
        resolve(dataUrl);
        return;
      }

      const { width, height } = fitCanvas(w, h, 1);
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx || typeof ctx.getImageData !== 'function' || typeof canvas.toDataURL !== 'function') {
        resolve(dataUrl);
        return;
      }

      ctx.clearRect(0, 0, width, height);
      ctx.drawImage(img, 0, 0, width, height);
      const imageData = ctx.getImageData(0, 0, width, height);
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
      resolve(canvas.toDataURL('image/png'));
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });
}

/**
 * Embeds all unique image-based BurnLayer signatures into `output` once and
 * returns a lookup map keyed by `burn.imageDataUrl`.
 */
export async function embedBurnImages(
  output: PDFDocument,
  burns: readonly BurnLayer[],
  options: { blackInkOnly?: boolean; cache?: Map<string, PDFImage> } = {},
): Promise<Map<string, PDFImage>> {
  const map = options.cache ?? new Map<string, PDFImage>();

  for (const burn of burns) {
    if (burn.kind !== 'signature' || !burn.imageDataUrl) continue;
    if (map.has(burn.imageDataUrl)) continue;

    const sourceUrl = options.blackInkOnly
      ? await convertImageToBlackInk(burn.imageDataUrl)
      : burn.imageDataUrl;
    const parsed = parseImageDataUrl(sourceUrl);
    if (!parsed) continue;

    // A corrupt or truncated raster payload must never abort the export of the
    // whole document: skip the broken image and let the layer degrade cleanly.
    try {
      const embedded =
        parsed.format === 'png'
          ? await output.embedPng(parsed.bytes)
          : await output.embedJpg(parsed.bytes);
      map.set(burn.imageDataUrl, embedded);
    } catch {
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
