/**
 * Pure PNG and JPEG data URL decoding and structural validation.
 *
 * Used both at the kept-record boundary (`keptRecord.ts`) and inside the PDF
 * image embedder (`burnImage.ts`) so malformed or truncated image payloads are
 * refused consistently without network calls or external dependencies.
 */

export interface DecodedRasterImage {
  format: 'png' | 'jpeg';
  bytes: Uint8Array;
}

/**
 * The longest side a raster of a signature is drawn at, in pixels. The upload
 * of an image scales down to it, and so does the export when it writes a
 * raster again as a PNG: a small file can carry many pixels, and every one of
 * them costs four bytes on a canvas — or in the engine, which decodes a PNG
 * of the file on its own.
 */
export const MAX_SIGNATURE_RASTER_DIM = 1200;

const DATA_URL_RE = /^data:image\/(png|jpe?g);base64,([A-Za-z0-9+/]+={0,2})$/i;
const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] as const;
const PNG_BIT_DEPTHS = new Set([1, 2, 4, 8, 16]);
const PNG_COLOR_TYPES = new Set([0, 2, 3, 4, 6]);
const MAX_IMAGE_DIMENSION = 1_000_000;
const B64_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

/**
 * Decodes a base64 PNG or JPEG data URL into raw bytes without verifying the
 * internal image container structure.
 */
export function decodeBase64ImageDataUrl(dataUrl: string): DecodedRasterImage | null {
  const match = DATA_URL_RE.exec(dataUrl.trim());
  if (!match) return null;

  const rawFormat = match[1]!.toLowerCase();
  const format: 'png' | 'jpeg' = rawFormat === 'png' ? 'png' : 'jpeg';
  const base64 = match[2]!;
  if (base64.length === 0 || base64.length % 4 !== 0) return null;

  try {
    if (typeof atob === 'function') {
      const binary = atob(base64);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i += 1) {
        bytes[i] = binary.charCodeAt(i);
      }
      return { format, bytes };
    }
    return { format, bytes: decodeBase64Fallback(base64) };
  } catch {
    return null;
  }
}

/**
 * The size a PNG names in its header, or null where the bytes do not start as
 * a PNG. Read before a pixel is: the engine decodes a PNG on its own, so a
 * size past the budget is known in time to write the image again.
 */
export function pngSizeOf(bytes: Uint8Array): { width: number; height: number } | null {
  if (bytes.length < 24) return null;
  for (let i = 0; i < PNG_SIGNATURE.length; i += 1) {
    if (bytes[i] !== PNG_SIGNATURE[i]) return null;
  }
  const isIhdr =
    readUint32BE(bytes, 8) === 13 &&
    bytes[12] === 0x49 &&
    bytes[13] === 0x48 &&
    bytes[14] === 0x44 &&
    bytes[15] === 0x52;
  if (!isIhdr) return null;
  const width = readUint32BE(bytes, 16);
  const height = readUint32BE(bytes, 20);
  if (width === 0 || height === 0) return null;
  return { width, height };
}

/**
 * Returns true when `dataUrl` is a well-formed base64 PNG or JPEG data URL
 * whose decoded bytes carry a structurally valid PNG or JPEG container.
 */
export function isValidRasterImageDataUrl(dataUrl: string): boolean {
  const decoded = decodeBase64ImageDataUrl(dataUrl);
  if (!decoded) return false;
  return decoded.format === 'png' ? isValidPngBytes(decoded.bytes) : isValidJpegBytes(decoded.bytes);
}

/**
 * Verifies PNG signature, IHDR dimensions/fields, chunk framing, a valid zlib
 * header at the start of IDAT, and a terminating IEND chunk.
 */
export function isValidPngBytes(bytes: Uint8Array): boolean {
  if (bytes.length < 33) return false;
  for (let i = 0; i < PNG_SIGNATURE.length; i += 1) {
    if (bytes[i] !== PNG_SIGNATURE[i]) return false;
  }

  let offset = 8;
  let seenIhdr = false;
  let idatTotal = 0;
  let zlibByte0 = -1;
  let zlibByte1 = -1;

  while (offset + 12 <= bytes.length) {
    const chunkLen = readUint32BE(bytes, offset);
    const dataStart = offset + 8;
    const nextOffset = dataStart + chunkLen + 4;
    if (nextOffset > bytes.length) return false;

    const t0 = bytes[offset + 4]!;
    const t1 = bytes[offset + 5]!;
    const t2 = bytes[offset + 6]!;
    const t3 = bytes[offset + 7]!;

    // IHDR must be the first chunk and exactly 13 bytes.
    if (offset === 8) {
      if (chunkLen !== 13 || t0 !== 0x49 || t1 !== 0x48 || t2 !== 0x44 || t3 !== 0x52) {
        return false;
      }
      const width = readUint32BE(bytes, dataStart);
      const height = readUint32BE(bytes, dataStart + 4);
      const bitDepth = bytes[dataStart + 8]!;
      const colorType = bytes[dataStart + 9]!;
      const compression = bytes[dataStart + 10]!;
      const filter = bytes[dataStart + 11]!;
      const interlace = bytes[dataStart + 12]!;
      if (
        width === 0 ||
        height === 0 ||
        width > MAX_IMAGE_DIMENSION ||
        height > MAX_IMAGE_DIMENSION ||
        !PNG_BIT_DEPTHS.has(bitDepth) ||
        !PNG_COLOR_TYPES.has(colorType) ||
        compression !== 0 ||
        filter !== 0 ||
        (interlace !== 0 && interlace !== 1)
      ) {
        return false;
      }
      seenIhdr = true;
    } else if (t0 === 0x49 && t1 === 0x44 && t2 === 0x41 && t3 === 0x54) {
      // IDAT: record the first two bytes of the zlib stream to check CMF/FLG.
      if (chunkLen > 0) {
        if (zlibByte0 < 0) {
          zlibByte0 = bytes[dataStart]!;
          if (chunkLen > 1) zlibByte1 = bytes[dataStart + 1]!;
        } else if (zlibByte1 < 0) {
          zlibByte1 = bytes[dataStart]!;
        }
        idatTotal += chunkLen;
      }
    } else if (t0 === 0x49 && t1 === 0x45 && t2 === 0x4e && t3 === 0x44) {
      // IEND must be empty and preceded by IHDR and valid zlib-framed IDAT.
      if (chunkLen !== 0 || !seenIhdr || idatTotal < 6 || zlibByte0 < 0 || zlibByte1 < 0) {
        return false;
      }
      const compressionMethod = zlibByte0 & 0x0f;
      const checkOk = ((zlibByte0 << 8) | zlibByte1) % 31 === 0;
      return compressionMethod === 8 && checkOk;
    }

    offset = nextOffset;
  }

  return false;
}

/**
 * Verifies JPEG SOI marker, framed header markers, at least one non-empty SOF
 * frame header with positive dimensions, and an SOS scan segment.
 */
export function isValidJpegBytes(bytes: Uint8Array): boolean {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return false;

  let offset = 2;
  let seenSof = false;

  while (offset < bytes.length) {
    if (bytes[offset] !== 0xff) return false;
    while (offset < bytes.length && bytes[offset] === 0xff) offset += 1;
    if (offset >= bytes.length) return false;

    const marker = bytes[offset++]!;
    if (marker === 0x00 || marker === 0xd8) return false;
    if (marker === 0xd9) return false; // EOI before any scan data.
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;

    if (offset + 2 > bytes.length) return false;
    const segLen = (bytes[offset]! << 8) | bytes[offset + 1]!;
    if (segLen < 2 || offset + segLen > bytes.length) return false;

    if (isSofMarker(marker)) {
      if (segLen < 8) return false;
      const precision = bytes[offset + 2]!;
      const height = (bytes[offset + 3]! << 8) | bytes[offset + 4]!;
      const width = (bytes[offset + 5]! << 8) | bytes[offset + 6]!;
      const components = bytes[offset + 7]!;
      if (
        precision === 0 ||
        width === 0 ||
        height === 0 ||
        width > MAX_IMAGE_DIMENSION ||
        height > MAX_IMAGE_DIMENSION ||
        components === 0
      ) {
        return false;
      }
      seenSof = true;
    } else if (marker === 0xda) {
      // Start of Scan: require an earlier valid SOF and non-empty scan payload.
      return seenSof && offset + segLen < bytes.length;
    }

    offset += segLen;
  }

  return false;
}

function isSofMarker(marker: number): boolean {
  return (
    (marker >= 0xc0 && marker <= 0xc3) ||
    (marker >= 0xc5 && marker <= 0xc7) ||
    (marker >= 0xc9 && marker <= 0xcb) ||
    (marker >= 0xcd && marker <= 0xcf)
  );
}

function readUint32BE(bytes: Uint8Array, offset: number): number {
  return (
    ((bytes[offset]! << 24) |
      (bytes[offset + 1]! << 16) |
      (bytes[offset + 2]! << 8) |
      bytes[offset + 3]!) >>>
    0
  );
}

function decodeBase64Fallback(input: string): Uint8Array {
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
