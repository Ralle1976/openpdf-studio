/**
 * The black-ink conversion draws a signature image on a canvas inside the
 * budget of a canvas (§4, Issue #152): an image of thousands of megapixels
 * costs the canvas of the budget and nothing more.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';

import { MAX_IMAGE_PIXELS } from '../../src/core/imageDataUrl';
import { convertImageToBlackInk } from '../../src/pdf/burnImage';
import { pngDeclaring } from '../core/declaredRaster';

const INK = 'data:image/png;base64,INK';
const SOURCE = 'data:image/png;base64,SOURCE';

/** A canvas that notes the size it was given, what was drawn on it and what was read out of it. */
function fakeCanvas() {
  const canvas = {
    width: 0,
    height: 0,
    drawn: null as null | [number, number, number, number],
    read: null as null | [number, number, number, number],
    getContext: () => ({
      clearRect: () => undefined,
      drawImage: (_image: unknown, x: number, y: number, width: number, height: number) => {
        canvas.drawn = [x, y, width, height];
      },
      getImageData: (x: number, y: number, width: number, height: number) => {
        canvas.read = [x, y, width, height];
        return { data: new Uint8ClampedArray(0) };
      },
      putImageData: () => undefined,
    }),
    toDataURL: () => INK,
  };
  return canvas;
}

/** An image the browser hands on decoded to `width` x `height` pixels. */
function imageDecodingTo(width: number, height: number) {
  return class {
    naturalWidth = 0;
    naturalHeight = 0;
    width = 0;
    height = 0;
    onload: null | (() => void) = null;
    onerror: null | (() => void) = null;
    set src(_dataUrl: string) {
      this.naturalWidth = width;
      this.naturalHeight = height;
      this.onload?.();
    }
  };
}

async function blackInkOf(width: number, height: number): Promise<ReturnType<typeof fakeCanvas>> {
  const canvas = fakeCanvas();
  vi.stubGlobal('document', { createElement: () => canvas });
  vi.stubGlobal('Image', imageDecodingTo(width, height));
  expect(await convertImageToBlackInk(SOURCE)).toBe(INK);
  return canvas;
}

describe('the canvas of the black-ink conversion (AT-L05)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('takes an image inside the budget at its own size', async () => {
    const canvas = await blackInkOf(1200, 600);

    expect(canvas).toMatchObject({ width: 1200, height: 600, drawn: [0, 0, 1200, 600], read: [0, 0, 1200, 600] });
  });

  it('takes an image of 256 megapixels inside the budget, and keeps its proportions', async () => {
    const canvas = await blackInkOf(16_000, 16_000);

    expect(canvas.width * canvas.height).toBeLessThanOrEqual(MAX_IMAGE_PIXELS);
    expect(canvas.width / canvas.height).toBeCloseTo(1, 2);
    // What is drawn is what is read: the pixel loop walks the canvas and nothing else.
    expect(canvas.read).toEqual(canvas.drawn);
    expect(canvas.read![2]).toBe(canvas.width);
  });

  it('scales a long strip of an image down by the same factor on both sides', async () => {
    const canvas = await blackInkOf(32_000, 1_000);

    expect(canvas.width * canvas.height).toBeLessThanOrEqual(MAX_IMAGE_PIXELS);
    expect(canvas.width / canvas.height).toBeCloseTo(32, 1);
  });

  it('refuses an image whose header declares more pixels than a canvas takes, before it is decoded', async () => {
    let decoded = false;
    vi.stubGlobal('document', { createElement: fakeCanvas });
    vi.stubGlobal(
      'Image',
      class {
        naturalWidth = 0;
        naturalHeight = 0;
        onload: null | (() => void) = null;
        onerror: null | (() => void) = null;
        set src(_dataUrl: string) {
          decoded = true;
          this.onload?.();
        }
      },
    );

    // The header names the size: the browser would decode the whole picture
    // before the canvas is drawn, and the export refuses it by name instead.
    await expect(convertImageToBlackInk(pngDeclaring(16_000, 16_000))).rejects.toThrow(
      /more pixels than a canvas takes/,
    );
    expect(decoded).toBe(false);
  });

  it('leaves an image that does not decode as it is', async () => {
    vi.stubGlobal('document', { createElement: fakeCanvas });
    vi.stubGlobal(
      'Image',
      class {
        onload: null | (() => void) = null;
        onerror: null | (() => void) = null;
        set src(_dataUrl: string) {
          this.onerror?.();
        }
      },
    );

    expect(await convertImageToBlackInk(SOURCE)).toBe(SOURCE);
  });
});
