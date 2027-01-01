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

const DATA_URL_RE = /^data:image\/(png|jpe?g);base64,([A-Za-z0-9+/]+={0,2})$/i;
/** The rasters whose header names their size. A type outside of it names none. */
const RASTER_DATA_URL_RE = /^data:image\/(png|jpe?g|webp|gif|bmp);base64,([A-Za-z0-9+/]+={0,2})$/i;
const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] as const;
const PNG_BIT_DEPTHS = new Set([1, 2, 4, 8, 16]);
const PNG_COLOR_TYPES = new Set([0, 2, 3, 4, 6]);
const MAX_IMAGE_DIMENSION = 1_000_000;
/**
 * 4096 x 4096 pixels is 64 MiB, and a canvas of that size is drawn by every
 * browser in use. No image of a layer may declare more: a PNG of a few
 * hundred kilobytes can declare thousands of megapixels, and the export would
 * decode every one of them. The canvas of a page is held to the same number.
 */
export const MAX_IMAGE_PIXELS = 4096 * 4096;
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

  const bytes = decodeBase64Payload(base64);
  return bytes ? { format, bytes } : null;
}

/**
 * Returns true when `dataUrl` is a well-formed base64 PNG or JPEG data URL
 * whose decoded bytes carry a structurally valid PNG or JPEG container of at
 * most `MAX_IMAGE_PIXELS` pixels.
 */
export function isValidRasterImageDataUrl(dataUrl: string): boolean {
  const decoded = decodeBase64ImageDataUrl(dataUrl);
  if (!decoded) return false;
  return decoded.format === 'png' ? isValidPngBytes(decoded.bytes) : isValidJpegBytes(decoded.bytes);
}

/**
 * The pixels a raster declares in its header, and null where its header says
 * nothing. Read where an image is taken by its type alone: the header costs a
 * few bytes, the decode it stands for does not.
 *
 * A type whose header the studio cannot read names no size, and an image of
 * such a type is not taken — the export would decode it whole.
 */
export function declaredPixels(dataUrl: string): number | null {
  const match = RASTER_DATA_URL_RE.exec(dataUrl.trim());
  if (!match) return null;
  const bytes = decodeBase64Payload(match[2]!);
  if (!bytes) return null;
  return headerPixels(match[1]!.toLowerCase(), bytes);
}

/**
 * The rasters whose header the studio can read. A type outside of it names no
 * size at all, and a size the studio cannot read is a size it cannot vouch
 * for: the browser would decode the whole of it before anything could refuse.
 */
const READABLE_HEADER = new Set(['png', 'jpeg', 'jpg', 'gif', 'bmp', 'webp']);

/**
 * Whether the studio can keep the image whole: its header names its size,
 * and that size is inside the budget of a canvas.
 *
 * A file whose header says nothing is kept by its type alone — a browser
 * refuses such a file, and the studio does not read it either.
 */
export function isKeepableRaster(dataUrl: string): boolean {
  const match = RASTER_DATA_URL_RE.exec(dataUrl.trim());
  if (!match) return false;
  if (!READABLE_HEADER.has(match[1]!.toLowerCase())) return false;
  const pixels = declaredPixels(dataUrl);
  return pixels === null || pixels <= MAX_IMAGE_PIXELS;
}

function headerPixels(format: string, bytes: Uint8Array): number | null {
  if (format === 'png') return pngPixels(bytes);
  if (format === 'jpeg' || format === 'jpg') return jpegPixels(bytes);
  if (format === 'gif') return gifPixels(bytes);
  if (format === 'bmp') return bmpPixels(bytes);
  if (format === 'webp') return webpPixels(bytes);
  return null;
}

function pngPixels(bytes: Uint8Array): number | null {
  // The header is the first chunk of a PNG: its name and length say so.
  if (
    bytes.length < 24 ||
    readUint32BE(bytes, 8) !== 13 ||
    bytes[12] !== 0x49 || bytes[13] !== 0x48 || bytes[14] !== 0x44 || bytes[15] !== 0x52
  ) {
    return null;
  }
  return readUint32BE(bytes, 16) * readUint32BE(bytes, 20);
}

function jpegPixels(bytes: Uint8Array): number | null {
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;
  let offset = 2;
  while (offset + 4 <= bytes.length) {
    if (bytes[offset] !== 0xff) return null;
    const marker = bytes[offset + 1]!;
    offset += 2;
    // Padding, and a number without a segment of its own.
    if (marker === 0xff || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;
    if (marker === 0xd8 || marker === 0xd9 || marker === 0x00 || marker === 0xda) return null;
    if (offset + 2 > bytes.length) return null;
    const segLen = (bytes[offset]! << 8) | bytes[offset + 1]!;
    if (isSofMarker(marker)) {
      if (segLen < 8) return null;
      return ((bytes[offset + 3]! << 8) | bytes[offset + 4]!) * ((bytes[offset + 5]! << 8) | bytes[offset + 6]!);
    }
    offset += segLen;
  }
  return null;
}

function gifPixels(bytes: Uint8Array): number | null {
  // The header of a GIF is its name and the screen it names.
  if (bytes.length < 10) return null;
  if (bytes[0] !== 0x47 || bytes[1] !== 0x49 || bytes[2] !== 0x46) return null;
  return (bytes[6]! | (bytes[7]! << 8)) * (bytes[8]! | (bytes[9]! << 8));
}

function bmpPixels(bytes: Uint8Array): number | null {
  // The header of a BMP names the size of the picture in its info header.
  if (bytes.length < 26) return null;
  if (bytes[0] !== 0x42 || bytes[1] !== 0x4d) return null;
  const headerSize = readUint32LE(bytes, 14);
  if (headerSize < 40) return null;
  const width = readInt32LE(bytes, 18);
  const height = readInt32LE(bytes, 22);
  return Math.abs(width) * Math.abs(height);
}

function webpPixels(bytes: Uint8Array): number | null {
  // The header of a WebP names the shape of the picture in the chunk that
  // carries it: the lossy one, the lossless one or the extended one.
  if (bytes.length < 30) return null;
  if (bytes[0] !== 0x52 || bytes[1] !== 0x49 || bytes[2] !== 0x46 || bytes[3] !== 0x46) return null;
  if (bytes[8] !== 0x57 || bytes[9] !== 0x45 || bytes[10] !== 0x42 || bytes[11] !== 0x50) return null;
  const chunk = String.fromCharCode(bytes[12]!, bytes[13]!, bytes[14]!, bytes[15]!);
  if (chunk === 'VP8X') {
    const width = (bytes[24]! | (bytes[25]! << 8) | (bytes[26]! << 16)) + 1;
    const height = (bytes[27]! | (bytes[28]! << 8) | (bytes[29]! << 16)) + 1;
    return width * height;
  }
  if (chunk === 'VP8L') {
    if (bytes[20] !== 0x2f) return null;
    const bits = bytes[21]! | (bytes[22]! << 8) | (bytes[23]! << 16) | (bytes[24]! << 24);
    return ((bits & 0x3fff) + 1) * (((bits >>> 14) & 0x3fff) + 1);
  }
  if (chunk === 'VP8 ') {
    // The frame of the lossy picture names its size behind the start code.
    if (bytes[23] !== 0x9d || bytes[24] !== 0x01 || bytes[25] !== 0x2a) return null;
    const width = (bytes[26]! | (bytes[27]! << 8)) & 0x3fff;
    const height = (bytes[28]! | (bytes[29]! << 8)) & 0x3fff;
    return width * height;
  }
  return null;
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
        width * height > MAX_IMAGE_PIXELS ||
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
        width * height > MAX_IMAGE_PIXELS ||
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

function readUint32LE(bytes: Uint8Array, offset: number): number {
  return (
    bytes[offset]! |
    (bytes[offset + 1]! << 8) |
    (bytes[offset + 2]! << 16) |
    (bytes[offset + 3]! << 24)
  ) >>> 0;
}

function readInt32LE(bytes: Uint8Array, offset: number): number {
  return readUint32LE(bytes, offset) | 0;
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

/** The bytes of a base64 payload, or null where the payload is not one. */
function decodeBase64Payload(payload: string): Uint8Array | null {
  if (payload.length === 0 || payload.length % 4 !== 0) return null;
  try {
    if (typeof atob === 'function') {
      const binary = atob(payload);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
      return bytes;
    }
    return decodeBase64Fallback(payload);
  } catch {
    return null;
  }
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
