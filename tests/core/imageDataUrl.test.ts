import { describe, expect, it } from 'vitest';

import {
  decodeBase64ImageDataUrl,
  declaredPixels,
  isKeepableRaster,
  isValidJpegBytes,
  isValidPngBytes,
  isValidRasterImageDataUrl,
  MAX_IMAGE_PIXELS,
} from '../../src/core/imageDataUrl';
import { bmpDeclaring, gifDeclaring, jpegDeclaring, pngDeclaring, webpDeclaring } from './declaredRaster';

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

describe('the pixels an image declares (AT-T67)', () => {
  it('a PNG or JPEG that declares more pixels than a canvas takes is no image of a record', () => {
    const side = Math.floor(Math.sqrt(MAX_IMAGE_PIXELS));
    for (const declaring of [pngDeclaring, jpegDeclaring]) {
      expect(isValidRasterImageDataUrl(declaring(side, side)), declaring.name).toBe(true);
      expect(isValidRasterImageDataUrl(declaring(16_000, 16_000)), declaring.name).toBe(false);
      // Under the cap on each side, and over it in the product.
      expect(isValidRasterImageDataUrl(declaring(65_535, 1_024)), declaring.name).toBe(false);
    }
  });

  it('is read out of the header, and is nothing where the header says nothing', () => {
    expect(declaredPixels(pngDeclaring(16_000, 16_000))).toBe(256_000_000);
    expect(declaredPixels(jpegDeclaring(4_096, 4_096))).toBe(16_777_216);
    for (const silent of ['data:image/png;base64,iVBORw0KGgo=', 'data:image/png;base64,AAAA', 'data:image/jpeg;base64,AAAA']) {
      expect(declaredPixels(silent), silent).toBeNull();
    }
  });
});

describe('the pixels every raster declares (AT-T67)', () => {
  it('reads the header of a GIF, a BMP and a WebP as well', () => {
    expect(declaredPixels(gifDeclaring(640, 480))).toBe(640 * 480);
    expect(declaredPixels(bmpDeclaring(800, 600))).toBe(800 * 600);
    expect(declaredPixels(webpDeclaring(1024, 768))).toBe(1024 * 768);
  });

  it('reads nothing where the header of the type says nothing', () => {
    // An AVIF names its size in a box the studio does not read.
    expect(declaredPixels('data:image/avif;base64,AAAAIGZ0eXBpc29tAAACAGlzb21pc28ybW9yYgAA')).toBeNull();
  });

  it('is keepable where its header names a size inside the budget, and nowhere else', () => {
    expect(isKeepableRaster(gifDeclaring(640, 480))).toBe(true);
    expect(isKeepableRaster(bmpDeclaring(800, 600))).toBe(true);
    expect(isKeepableRaster(webpDeclaring(1024, 768))).toBe(true);
    expect(isKeepableRaster(gifDeclaring(16_000, 16_000))).toBe(false);
    expect(isKeepableRaster(bmpDeclaring(16_000, 16_000))).toBe(false);
    expect(isKeepableRaster(webpDeclaring(16_000, 16_000))).toBe(false);
    // A type whose header the studio cannot read names no size at all.
    expect(isKeepableRaster('data:image/avif;base64,AAAAIGZ0eXBpc29tAAACAGlzb21pc28ybW9yYgAA')).toBe(false);
    // A file whose header says nothing is kept by its type alone.
    expect(isKeepableRaster('data:image/png;base64,iVBORw0KGgo=')).toBe(true);
  });
});
