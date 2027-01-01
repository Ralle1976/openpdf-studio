/**
 * The budget of a raster the export writes again as a PNG (#155): a small file
 * can carry many pixels, and the export drew every one of them on a canvas of
 * the size of the raster and handed the PNG of it on, however long it was. A
 * PNG of the file past the budget is written again too: the engine decodes it
 * on its own, pixel by pixel.
 */
import { PDFDocument } from '@cantoo/pdf-lib';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { MAX_SIGNATURE_RASTER_DIM, pngSizeOf } from '../../src/core/imageDataUrl';
import { MAX_IMAGE_DATA_URL_LENGTH } from '../../src/core/keptRecord';
import { convertImageToBlackInk, convertImageToPng } from '../../src/pdf/burnImage';
import { exportPdf } from '../../src/pdf/export';
import { exportPage, makePng } from './support';

/** A PNG of one pixel — the file knows it. */
const PNG_1X1 =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
/** A WebP of one pixel — the file does not know it, the browser draws it. */
const WEBP_1X1 = 'data:image/webp;base64,UklGRiQAAABXRUJQVlA4IBgAAAAwAQCdASoBAAEAAUAmJaQAA3AA/v89WAAAAA==';

/** A data URL out of raw bytes. */
const dataUrlOf = (type: string, bytes: Uint8Array): string =>
  `data:image/${type};base64,${btoa(String.fromCharCode(...bytes))}`;

/** The PNG of one pixel, with a header that names another size — the size the engine would decode. */
function pngNaming(width: number, height: number): string {
  const bytes = Uint8Array.from(atob(PNG_1X1.slice(PNG_1X1.indexOf(',') + 1)), (char) => char.charCodeAt(0));
  const header = new DataView(bytes.buffer);
  header.setUint32(16, width);
  header.setUint32(20, height);
  return dataUrlOf('png', bytes);
}

/** A JPEG that names its size in its frame header: the engine copies it without a look into it. */
function jpegNaming(width: number, height: number): string {
  return dataUrlOf(
    'jpeg',
    Uint8Array.from([
      0xff, 0xd8, // start of image
      0xff, 0xc0, 0x00, 0x11, 8, height >> 8, height & 0xff, width >> 8, width & 0xff, 3, // the frame
      1, 0x11, 0, 2, 0x11, 0, 3, 0x11, 0,
      0xff, 0xda, 0x00, 0x08, 1, 1, 0x00, 0, 63, 0, // start of scan
      0x00, 0xff, 0xd9,
    ]),
  );
}

/** A canvas of the double: its size is the one the export gave it. */
interface CanvasDouble {
  width: number;
  height: number;
  getImageData: ReturnType<typeof vi.fn>;
}

/**
 * A browser that decodes a raster of the given size and answers every PNG it
 * is asked for out of `png`. Every canvas it makes is kept.
 */
function withABrowserThatDecodes(
  raster: { width: number; height: number },
  png: () => string,
): { canvases: CanvasDouble[]; restore: () => void } {
  const canvases: CanvasDouble[] = [];
  const document_ = {
    createElement: () => {
      const canvas: CanvasDouble = {
        width: 0,
        height: 0,
        getImageData: vi.fn(() => ({ data: new Uint8ClampedArray(4) })),
      };
      canvases.push(canvas);
      const context = {
        clearRect: () => undefined,
        drawImage: () => undefined,
        getImageData: canvas.getImageData,
        putImageData: () => undefined,
      };
      return Object.assign(canvas, {
        getContext: () => context,
        toDataURL: () => png(),
      });
    },
  };
  class ImageDouble {
    src = '';
    naturalWidth = raster.width;
    naturalHeight = raster.height;
    decode(): Promise<void> {
      return Promise.resolve();
    }
  }

  const before = {
    document: (globalThis as { document?: unknown }).document,
    Image: (globalThis as { Image?: unknown }).Image,
  };
  (globalThis as { document?: unknown }).document = document_;
  (globalThis as { Image?: unknown }).Image = ImageDouble;
  return {
    canvases,
    restore: () => {
      (globalThis as { document?: unknown }).document = before.document;
      (globalThis as { Image?: unknown }).Image = before.Image;
    },
  };
}

/** Exports one page with a signature image on it. */
async function exportedWith(imageDataUrl: string) {
  const source = await PDFDocument.create();
  source.addPage([595, 842]);
  return exportPdf(
    [{ docId: 'doc-1', document: source }],
    [
      exportPage('doc-1', 0, 0, [], [
        {
          id: 'sig-1',
          kind: 'signature',
          pageId: 'p0',
          rect: { x: 80, y: 120, width: 160, height: 50 },
          text: '',
          color: '#14171d',
          fontSize: 24,
          opacity: 1,
          angle: 0,
          strokes: [],
          author: 'Studio',
          imageDataUrl,
        },
      ]),
    ],
  );
}

afterEach(() => {
  (globalThis as { document?: unknown }).document = undefined;
  (globalThis as { Image?: unknown }).Image = undefined;
  vi.restoreAllMocks();
});

describe('AT-T70: a raster the export writes again as a PNG stays inside the budget (#155)', () => {
  it.each([
    ['a square raster of 16383 to a side', 16383, 16383, MAX_SIGNATURE_RASTER_DIM, MAX_SIGNATURE_RASTER_DIM],
    ['a banner of 4000 by 1000', 4000, 1000, MAX_SIGNATURE_RASTER_DIM, 300],
    ['a raster inside the budget', 800, 600, 800, 600],
  ])('draws %s on a canvas of %i by %i', async (_what, width, height, canvasWidth, canvasHeight) => {
    const browser = withABrowserThatDecodes({ width, height }, () => PNG_1X1);
    try {
      expect(await convertImageToPng(WEBP_1X1)).toBe(PNG_1X1);

      const [canvas] = browser.canvases;
      expect(canvas!.width).toBe(canvasWidth);
      expect(canvas!.height).toBe(canvasHeight);
    } finally {
      browser.restore();
    }
  });

  it('bounds the conversion to black ink the same way', async () => {
    const browser = withABrowserThatDecodes({ width: 16383, height: 16383 }, () => PNG_1X1);
    try {
      expect(await convertImageToBlackInk(WEBP_1X1)).toBe(PNG_1X1);

      const [canvas] = browser.canvases;
      expect(canvas!.width).toBe(MAX_SIGNATURE_RASTER_DIM);
      expect(canvas!.height).toBe(MAX_SIGNATURE_RASTER_DIM);
      expect(canvas!.getImageData).toHaveBeenCalledWith(0, 0, MAX_SIGNATURE_RASTER_DIM, MAX_SIGNATURE_RASTER_DIM);
    } finally {
      browser.restore();
    }
  });

  it('hands the original image back when its PNG stays over the cap, and the export names the image', async () => {
    const overTheCap = `data:image/png;base64,${'A'.repeat(MAX_IMAGE_DATA_URL_LENGTH)}`;
    const browser = withABrowserThatDecodes({ width: 16383, height: 16383 }, () => overTheCap);
    const embedPng = vi.spyOn(PDFDocument.prototype, 'embedPng');
    try {
      // Four times smaller is not enough for a PNG that stays over the cap.
      expect(await convertImageToPng(WEBP_1X1)).toBe(WEBP_1X1);
      expect(browser.canvases).toHaveLength(5);

      const result = await exportedWith(WEBP_1X1);

      // The engine is not asked for a PNG the vault could not have kept.
      expect(embedPng).not.toHaveBeenCalled();
      expect(result.losses).toContain('signature-images');
      expect((await PDFDocument.load(result.bytes)).getPageCount()).toBe(1);
    } finally {
      browser.restore();
    }
  });

  it('shrinks the PNG a quarter at a time until the vault could keep it, and no further', async () => {
    const overTheCap = `data:image/png;base64,${'A'.repeat(MAX_IMAGE_DATA_URL_LENGTH)}`;
    const asked: string[] = [];
    const browser = withABrowserThatDecodes({ width: 16383, height: 16383 }, () => {
      // The PNG of the first canvas is over the cap; every smaller one fits.
      asked.push('png');
      return asked.length === 1 ? overTheCap : PNG_1X1;
    });
    try {
      expect(await convertImageToPng(WEBP_1X1)).toBe(PNG_1X1);

      expect(browser.canvases).toHaveLength(2);
      expect(browser.canvases[1]!.width).toBe(Math.round(MAX_SIGNATURE_RASTER_DIM * 0.75));
      expect(browser.canvases[1]!.height).toBe(Math.round(MAX_SIGNATURE_RASTER_DIM * 0.75));
    } finally {
      browser.restore();
    }
  });

  it('writes a PNG past the budget again inside it before the engine decodes it', async () => {
    const browser = withABrowserThatDecodes({ width: 16383, height: 16383 }, () => PNG_1X1);
    const embedPng = vi.spyOn(PDFDocument.prototype, 'embedPng');
    try {
      const result = await exportedWith(pngNaming(16383, 16383));

      expect(embedPng).toHaveBeenCalledTimes(1);
      expect(pngSizeOf(embedPng.mock.calls[0]![0] as Uint8Array)).toEqual({ width: 1, height: 1 });
      expect(browser.canvases[0]!.width).toBe(MAX_SIGNATURE_RASTER_DIM);
      expect(result.losses).not.toContain('signature-images');
    } finally {
      browser.restore();
    }
  });

  it('a PNG past the budget the browser cannot draw stands as it is', async () => {
    const png = makePng(1300, 20);
    const embedPng = vi.spyOn(PDFDocument.prototype, 'embedPng');

    const result = await exportedWith(dataUrlOf('png', png));

    expect(embedPng).toHaveBeenCalledTimes(1);
    expect(embedPng.mock.calls[0]![0]).toEqual(new Uint8Array(png));
    expect(result.losses).not.toContain('signature-images');
  });

  it('a JPEG past the budget is copied as it is', async () => {
    const browser = withABrowserThatDecodes({ width: 16383, height: 16383 }, () => PNG_1X1);
    const embedJpg = vi.spyOn(PDFDocument.prototype, 'embedJpg');
    try {
      const result = await exportedWith(jpegNaming(16383, 16383));

      expect(embedJpg).toHaveBeenCalledTimes(1);
      expect(browser.canvases).toHaveLength(0);
      expect(result.losses).not.toContain('signature-images');
    } finally {
      browser.restore();
    }
  });
});
