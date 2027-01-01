import { describe, expect, it } from 'vitest';

import type { BakeRegion } from '../../src/pdf/bakePlan';
import { sampleBakePicture, sampleBakeRegion } from '../../src/pdf/inkVerify';

function pixels() {
  const data = new Uint8ClampedArray(100 * 100 * 4);
  for (let index = 0; index < data.length; index += 4) {
    data[index] = 255;
    data[index + 1] = 255;
    data[index + 2] = 255;
    data[index + 3] = 255;
  }
  return { data, width: 100, height: 100 };
}

function paint(
  image: ReturnType<typeof pixels>,
  x: number,
  y: number,
  rgb: [number, number, number],
) {
  const at = (y * image.width + x) * 4;
  image.data.set(rgb, at);
}

function region(overrides: Partial<BakeRegion> = {}): BakeRegion {
  return {
    page: 0,
    rects: [{ x: 10, y: 10, width: 60, height: 60 }],
    strokes: [],
    tolerant: false,
    ...overrides,
  };
}

const identity = (point: { x: number; y: number }) => point;

describe('the second-render black-ink verification', () => {
  it('AT-L01 accepts black interiors and rejects one off-black written pixel', () => {
    const image = pixels();
    for (let y = 10; y < 70; y += 1) {
      for (let x = 10; x < 70; x += 1) paint(image, x, y, [0, 0, 0]);
    }

    expect(() => sampleBakeRegion(image, region(), identity)).not.toThrow();
    paint(image, 31, 31, [9, 0, 0]);
    expect(() => sampleBakeRegion(image, region(), identity)).toThrow(/page 1.*9, 0, 0/i);
  });

  it('AT-L03 applies the named JPEG tolerance only to a JPEG interior', () => {
    const image = pixels();
    for (let y = 10; y < 70; y += 1) {
      for (let x = 10; x < 70; x += 1) paint(image, x, y, [35, 38, 40]);
    }

    expect(() => sampleBakeRegion(image, region({ tolerant: true }), identity)).not.toThrow();
    expect(() => sampleBakeRegion(image, region({ tolerant: false }), identity)).toThrow(/not black/i);
    paint(image, 31, 31, [41, 38, 40]);
    expect(() => sampleBakeRegion(image, region({ tolerant: true }), identity)).toThrow(/not black/i);
  });

  it('AT-L01 samples opaque pen strokes and AT-L04 refuses an unmeasurable region', () => {
    const image = pixels();
    const strokes = [[{ x: 20, y: 20 }, { x: 30, y: 30 }, { x: 40, y: 40 }, { x: 50, y: 50 }]];
    for (const point of strokes[0]!) paint(image, point.x, point.y, [0, 0, 0]);
    expect(() => sampleBakeRegion(image, region({ rects: [], strokes }), identity)).not.toThrow();

    paint(image, 50, 50, [150, 0, 0]);
    expect(() => sampleBakeRegion(image, region({ rects: [], strokes }), identity)).toThrow(/stroke/i);
    expect(() =>
      sampleBakeRegion(image, region({ unverifiable: ['burn-small'] }), identity),
    ).toThrow(/cannot be verified|unmeasurable/i);
  });

  it('AT-L05 reads a signature picture back and refuses one coloured pixel it shows', () => {
    // Black ink, opaque and translucent; the paper the conversion made
    // transparent; a pixel the picture barely shows, left as it was.
    const picture = {
      data: new Uint8ClampedArray([0, 0, 0, 255, 255, 255, 255, 0, 200, 30, 30, 4, 0, 0, 0, 120]),
      width: 2,
      height: 2,
    };
    expect(() => sampleBakePicture(picture, 0)).not.toThrow();

    picture.data.set([0, 0, 200, 255], 8);
    expect(() => sampleBakePicture(picture, 0)).toThrow(
      /picture of a signature.*page 1 is not black: rgb\(0, 0, 200\) at pixel \(0, 1\)/i,
    );
  });
});
