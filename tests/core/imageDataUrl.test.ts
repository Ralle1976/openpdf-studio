import { describe, expect, it } from 'vitest';

import {
  decodeBase64ImageDataUrl,
  isValidJpegBytes,
  isValidPngBytes,
  isValidRasterImageDataUrl,
} from '../../src/core/imageDataUrl';

const VALID_PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

const VALID_JPEG =
  'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxAA/9k=';

describe('raster image data URL validation (Issue #89)', () => {
  it('accepts structurally valid PNG and JPEG data URLs', () => {
    expect(isValidRasterImageDataUrl(VALID_PNG)).toBe(true);
    expect(isValidRasterImageDataUrl(VALID_JPEG)).toBe(true);
    expect(decodeBase64ImageDataUrl(VALID_PNG)?.format).toBe('png');
    expect(decodeBase64ImageDataUrl(VALID_JPEG)?.format).toBe('jpeg');
  });

  it('refuses truncated, non-base64, or structurally broken PNG and JPEG payloads', () => {
    const bad = [
      'data:image/png;base64,iVBORw0KGgo=',
      'data:image/jpeg;base64,AAAA',
      'data:image/png;base64,####',
      'data:image/jpeg;base64,/9j/4AAQSkZJRg==',
      'data:image/png;base64,',
      'data:image/webp;base64,UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQ//73v/+BiOh/AAA=',
      'https://example.com/sig.png',
    ];
    for (const url of bad) {
      expect(isValidRasterImageDataUrl(url), url).toBe(false);
    }
  });

  it('guards against truncated chunk lengths, bad zlib headers, and JPEG SOF without scan data', () => {
    const pngBytes = decodeBase64ImageDataUrl(VALID_PNG)!.bytes;
    // Corrupt the zlib CMF byte inside IDAT so (CMF*256 + FLG) % 31 !== 0.
    const badZlib = new Uint8Array(pngBytes);
    const idatOffset = 8 + 25; // signature (8) + IHDR chunk (25)
    badZlib[idatOffset + 8] = 0x78;
    badZlib[idatOffset + 9] = 0x00; // 0x7800 % 31 !== 0
    expect(isValidPngBytes(badZlib)).toBe(false);

    // Truncate IEND.
    expect(isValidPngBytes(pngBytes.subarray(0, pngBytes.length - 4))).toBe(false);

    // JPEG with SOI + SOF + EOI but no SOS scan payload.
    const jpegNoSos = new Uint8Array([
      0xff, 0xd8, // SOI
      0xff, 0xc0, 0x00, 0x0b, 0x08, 0x00, 0x01, 0x00, 0x01, 0x01, 0x01, 0x11, 0x00, // SOF0 1x1
      0xff, 0xd9, // EOI
    ]);
    expect(isValidJpegBytes(jpegNoSos)).toBe(false);

    // JPEG with zero width in SOF0.
    const jpegZeroWidth = new Uint8Array([
      0xff, 0xd8,
      0xff, 0xc0, 0x00, 0x0b, 0x08, 0x00, 0x01, 0x00, 0x00, 0x01, 0x01, 0x11, 0x00,
      0xff, 0xda, 0x00, 0x08, 0x01, 0x01, 0x00, 0x00, 0x3f, 0x00,
      0x00, 0xff, 0xd9,
    ]);
    expect(isValidJpegBytes(jpegZeroWidth)).toBe(false);
  });
});
