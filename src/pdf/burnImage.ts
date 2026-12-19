/**
 * Embedding PNG and JPEG signature images into exported PDF pages, including
 * optional black-ink-only luminance conversion and deterministic SHA-256
 * signature audit metadata footers.
 */
import { degrees, rgb } from '@cantoo/pdf-lib';
import type { PDFDocument, PDFImage, PDFPage } from '@cantoo/pdf-lib';

import { displayedToUser } from '../core/frame';
import type { PageBox } from '../core/frame';
import type { BurnLayer } from '../core/types';
import type { BurnSpace } from './burn';
import type { BurnFonts } from './faces';

export interface ParsedImageDataUrl {
  format: 'png' | 'jpeg';
  bytes: Uint8Array;
}

const DATA_URL_RE = /^data:image\/(png|jpe?g);base64,([A-Za-z0-9+/=]+)$/i;

/**
 * Decodes a base64 PNG or JPEG data URL into raw image bytes without network
 * or `fetch` calls so export stays strictly offline and synchronous-safe.
 */
export function parseImageDataUrl(dataUrl: string): ParsedImageDataUrl | null {
  const match = DATA_URL_RE.exec(dataUrl.trim());
  if (!match) return null;

  const rawFormat = match[1]!.toLowerCase();
  const format: 'png' | 'jpeg' = rawFormat === 'png' ? 'png' : 'jpeg';
  const base64 = match[2]!;

  try {
    if (typeof atob === 'function') {
      const binary = atob(base64);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i += 1) {
        bytes[i] = binary.charCodeAt(i);
      }
      return { format, bytes };
    }
    return { format, bytes: decodeBase64(base64) };
  } catch {
    return null;
  }
}

const B64_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

function decodeBase64(input: string): Uint8Array {
  const clean = input.replace(/=+$/, '');
  const out = new Uint8Array(Math.floor((clean.length * 3) / 4));
  let ptr = 0;
  for (let i = 0; i < clean.length; i += 4) {
    const a = B64_ALPHABET.indexOf(clean[i] ?? '');
    const b = B64_ALPHABET.indexOf(clean[i + 1] ?? '');
    const c = B64_ALPHABET.indexOf(clean[i + 2] ?? '');
    const d = B64_ALPHABET.indexOf(clean[i + 3] ?? '');
    if (a < 0 || b < 0) throw new Error('Invalid base64');
    out[ptr++] = (a << 2) | (b >> 4);
    if (c >= 0) out[ptr++] = ((b & 15) << 4) | (c >> 2);
    if (d >= 0) out[ptr++] = ((c & 3) << 6) | d;
  }
  return out.subarray(0, ptr);
}

/**
 * Converts a PNG/JPEG signature image data URL into pure `#000000` black ink
 * while preserving alpha transparency (used when `blackInkOnly` export is active).
 * Falls back to the original data URL when DOM 2D canvas is unavailable.
 */
export async function convertImageToBlackInk(dataUrl: string): Promise<string> {
  if (typeof document === 'undefined' || typeof Image === 'undefined') {
    return dataUrl;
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

      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx || typeof ctx.getImageData !== 'function' || typeof canvas.toDataURL !== 'function') {
        resolve(dataUrl);
        return;
      }

      ctx.clearRect(0, 0, w, h);
      ctx.drawImage(img, 0, 0, w, h);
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

    const embedded =
      parsed.format === 'png'
        ? await output.embedPng(parsed.bytes)
        : await output.embedJpg(parsed.bytes);
    map.set(burn.imageDataUrl, embedded);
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
