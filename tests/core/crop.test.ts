/**
 * The sheet a page keeps after a crop (§4.24).
 *
 * A crop is a view of the page, not a cut: the box is narrowed to the sheet
 * the source carries, and a box that is no crop of that sheet is no crop at
 * all.
 */
import { describe, expect, it } from 'vitest';

import { MIN_CROP_POINTS, clampCrop, intersectRect } from '../../src/core/crop';

/** The crop box of an A4 page, in user space. */
const SHEET = { x: 0, y: 0, width: 595, height: 842 };

describe('the crop of a page', () => {
  it('AT-X103 keeps the box a hand drew inside the sheet', () => {
    const box = { x: 72, y: 120, width: 300, height: 400 };

    expect(clampCrop(box, SHEET)).toEqual(box);
  });

  it('AT-X103 narrows a box that reaches past the edge of the sheet', () => {
    // A drag that leaves the canvas on the right and at the top keeps the
    // part of the sheet that is really there.
    expect(clampCrop({ x: 400, y: 700, width: 400, height: 400 }, SHEET)).toEqual({
      x: 400,
      y: 700,
      width: 195,
      height: 142,
    });
  });

  it('AT-X103 refuses a box that is smaller than the smallest crop', () => {
    expect(clampCrop({ x: 0, y: 0, width: MIN_CROP_POINTS - 1, height: 400 }, SHEET)).toBeNull();
    expect(clampCrop({ x: 0, y: 0, width: 400, height: MIN_CROP_POINTS - 1 }, SHEET)).toBeNull();
    expect(clampCrop({ x: 590, y: 0, width: 40, height: 40 }, SHEET)).toBeNull();
  });

  it('AT-X103 treats a box of the whole sheet as no crop', () => {
    expect(clampCrop(SHEET, SHEET)).toBeNull();
    // A drag that ends a fraction of a point inside every edge changes
    // nothing a reader would see.
    expect(clampCrop({ x: 0.5, y: 0.5, width: 594, height: 841 }, SHEET)).toBeNull();
  });

  it('AT-X103 refuses a box that is no box', () => {
    expect(clampCrop({ x: Number.NaN, y: 0, width: 100, height: 100 }, SHEET)).toBeNull();
    expect(clampCrop({ x: 0, y: 0, width: Number.POSITIVE_INFINITY, height: 100 }, SHEET)).toBeNull();
    expect(clampCrop({ x: 0, y: 0, width: 0, height: 100 }, SHEET)).toBeNull();
    expect(clampCrop({ x: -200, y: 0, width: 100, height: 100 }, SHEET)).toBeNull();
  });

  it('AT-X103 keeps the part of two boxes that meet', () => {
    expect(intersectRect({ x: 10, y: 20, width: 100, height: 100 }, SHEET)).toEqual({
      x: 10,
      y: 20,
      width: 100,
      height: 100,
    });
    expect(intersectRect({ x: 550, y: 0, width: 100, height: 100 }, SHEET)).toEqual({
      x: 550,
      y: 0,
      width: 45,
      height: 100,
    });
    expect(intersectRect({ x: 700, y: 0, width: 100, height: 100 }, SHEET)).toBeNull();
  });
});
