import { describe, expect, it } from 'vitest';

import {
  displayedRect,
  displayedSize,
  displayedToUser,
  foldAngle,
  rotateVector,
  topLeftCorner,
  userToDisplayed,
} from '../../src/core/frame';
import type { PageBox } from '../../src/core/frame';

const A4: PageBox = { x: 0, y: 0, width: 595, height: 842 };

describe('the page frame', () => {
  it('AT-B06 keeps an unrotated page where it is', () => {
    const point = { x: 100, y: 200 };
    expect(userToDisplayed(A4, 0, point)).toEqual(point);
    expect(displayedToUser(A4, 0, point)).toEqual(point);
  });

  it('AT-B06 swaps the sides of a page that is turned by 90°', () => {
    expect(displayedSize(A4, 90)).toEqual({ width: 842, height: 595 });
    expect(displayedSize(A4, 180)).toEqual({ width: 595, height: 842 });
    expect(displayedSize(A4, 270)).toEqual({ width: 842, height: 595 });
  });

  it('AT-B06 maps a point back and forth without losing it', () => {
    const point = { x: 120, y: 640 };
    for (const rotation of [0, 90, 180, 270]) {
      const displayed = userToDisplayed(A4, rotation, point);
      const back = displayedToUser(A4, rotation, displayed);
      expect(back.x).toBeCloseTo(point.x, 6);
      expect(back.y).toBeCloseTo(point.y, 6);
    }
  });

  it('AT-B06 keeps the point in the sheet of the displayed page', () => {
    const point = { x: 120, y: 640 };
    for (const rotation of [0, 90, 180, 270]) {
      const displayed = userToDisplayed(A4, rotation, point);
      const size = displayedSize(A4, rotation);
      expect(displayed.x).toBeGreaterThanOrEqual(0);
      expect(displayed.x).toBeLessThanOrEqual(size.width);
      expect(displayed.y).toBeGreaterThanOrEqual(0);
      expect(displayed.y).toBeLessThanOrEqual(size.height);
    }
  });

  it('AT-B06 moves the centre of the page onto the centre of the displayed sheet', () => {
    const centre = { x: A4.width / 2, y: A4.height / 2 };
    for (const rotation of [0, 90, 180, 270]) {
      const displayed = userToDisplayed(A4, rotation, centre);
      const size = displayedSize(A4, rotation);
      expect(displayed.x).toBeCloseTo(size.width / 2, 6);
      expect(displayed.y).toBeCloseTo(size.height / 2, 6);
    }
  });

  it('AT-B06 turns a rectangle into the rectangle the reader sees', () => {
    const rect = { x: 72, y: 700, width: 200, height: 40 };
    const displayed = displayedRect(A4, 90, rect);
    expect(displayed.width).toBeCloseTo(40, 6);
    expect(displayed.height).toBeCloseTo(200, 6);
  });

  it('AT-B06 rotates a vector counter-clockwise', () => {
    const turned = rotateVector({ x: 1, y: 0 }, 90);
    expect(turned.x).toBeCloseTo(0, 6);
    expect(turned.y).toBeCloseTo(1, 6);
  });

  it('AT-B06 finds the top-left corner of a rectangle in a turned frame', () => {
    const rect = { x: 72, y: 700, width: 200, height: 40 };
    const right = rotateVector({ x: 1, y: 0 }, 0);
    const up = rotateVector({ x: 0, y: 1 }, 0);
    expect(topLeftCorner(rect, right, up)).toEqual({ x: 72, y: 740 });

    const turnedRight = rotateVector({ x: 1, y: 0 }, 90);
    const turnedUp = rotateVector({ x: 0, y: 1 }, 90);
    expect(topLeftCorner(rect, turnedRight, turnedUp)).toEqual({ x: 72, y: 700 });
  });

  it('Issue #88: folds angles near Number.MAX_VALUE before converting to radians', () => {
    expect(foldAngle(0)).toBe(0);
    expect(foldAngle(-360)).toBe(0);
    expect(foldAngle(450)).toBe(90);
    expect(Number.isFinite(foldAngle(1e308))).toBe(true);
    expect(Math.abs(foldAngle(1e308))).toBeLessThan(360);

    const rotated = rotateVector({ x: 1, y: 0 }, 1e308);
    expect(Number.isFinite(rotated.x)).toBe(true);
    expect(Number.isFinite(rotated.y)).toBe(true);
    expect(Math.hypot(rotated.x, rotated.y)).toBeCloseTo(1, 6);
  });
});
