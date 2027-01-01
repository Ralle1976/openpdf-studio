/**
 * A PNG or JPEG whose header declares `width` x `height` pixels. The bytes
 * behind the header are those of a one-pixel image: a reader of the header
 * does not decode them, which is the point.
 */
import { decodeBase64ImageDataUrl } from '../../src/core/imageDataUrl';

const ONE_PIXEL_PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

export function pngDeclaring(width: number, height: number): string {
  const bytes = decodeBase64ImageDataUrl(ONE_PIXEL_PNG)!.bytes.slice();
  // The header chunk starts after the signature: its length and name, then the width and the height.
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  view.setUint32(16, width);
  view.setUint32(20, height);
  return `data:image/png;base64,${Buffer.from(bytes).toString('base64')}`;
}

export function jpegDeclaring(width: number, height: number): string {
  const high = (value: number) => (value >> 8) & 0xff;
  const low = (value: number) => value & 0xff;
  const bytes = new Uint8Array([
    0xff, 0xd8, // start of image
    // a frame header: its length, 8-bit samples, the height, the width, and one component of its own three bytes
    0xff, 0xc0, 0x00, 0x0b, 0x08, high(height), low(height), high(width), low(width), 0x01, 0x01, 0x11, 0x00,
    // a scan of one byte, and the end of image
    0xff, 0xda, 0x00, 0x08, 0x01, 0x01, 0x00, 0x00, 0x3f, 0x00, 0x00, 0xff, 0xd9,
  ]);
  return `data:image/jpeg;base64,${Buffer.from(bytes).toString('base64')}`;
}

/** A GIF whose header declares `width` x `height` pixels. */
export function gifDeclaring(width: number, height: number): string {
  const bytes = new Uint8Array(13);
  bytes.set([0x47, 0x49, 0x46, 0x38, 0x39, 0x61], 0); // "GIF89a"
  bytes[6] = width & 0xff;
  bytes[7] = (width >> 8) & 0xff;
  bytes[8] = height & 0xff;
  bytes[9] = (height >> 8) & 0xff;
  return `data:image/gif;base64,${Buffer.from(bytes).toString('base64')}`;
}

/** A BMP whose header declares `width` x `height` pixels. */
export function bmpDeclaring(width: number, height: number): string {
  const bytes = new Uint8Array(54);
  bytes.set([0x42, 0x4d], 0); // "BM"
  const view = new DataView(bytes.buffer);
  view.setUint32(14, 40, true); // the size of the info header
  view.setInt32(18, width, true);
  view.setInt32(22, height, true);
  return `data:image/bmp;base64,${Buffer.from(bytes).toString('base64')}`;
}

/** A WebP whose header declares `width` x `height` pixels. */
export function webpDeclaring(width: number, height: number): string {
  const bytes = new Uint8Array(30);
  bytes.set([0x52, 0x49, 0x46, 0x46], 0); // "RIFF"
  bytes.set([0x57, 0x45, 0x42, 0x50], 8); // "WEBP"
  bytes.set([0x56, 0x50, 0x38, 0x20], 12); // "VP8 "
  bytes.set([0x9d, 0x01, 0x2a], 23); // the start code of the frame
  bytes[26] = width & 0xff;
  bytes[27] = (width >> 8) & 0x3f;
  bytes[28] = height & 0xff;
  bytes[29] = (height >> 8) & 0x3f;
  return `data:image/webp;base64,${Buffer.from(bytes).toString('base64')}`;
}
