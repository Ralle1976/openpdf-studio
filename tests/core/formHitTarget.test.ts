import { describe, expect, it } from 'vitest';

import { computeFieldHitBoxes, MIN_FIELD_TOUCH_PX } from '../../src/core/formHitTarget';

describe('Issue #119: on-page form field touch hit targets', () => {
  it('expands small widgets to at least 44 x 44 CSS px centered on the PDF box', () => {
    const [check, text, large] = computeFieldHitBoxes([
      { left: 50, top: 100, width: 10, height: 10 },
      { left: 50, top: 200, width: 140, height: 14 },
      { left: 50, top: 300, width: 200, height: 60 },
    ]);

    expect(check!.hit.width).toBe(MIN_FIELD_TOUCH_PX);
    expect(check!.hit.height).toBe(MIN_FIELD_TOUCH_PX);
    expect(check!.hit.left + check!.hit.width / 2).toBeCloseTo(55, 5);
    expect(check!.hit.top + check!.hit.height / 2).toBeCloseTo(105, 5);
    expect(check!.clip).toBeNull();

    expect(text!.hit.width).toBe(140);
    expect(text!.hit.height).toBe(MIN_FIELD_TOUCH_PX);
    expect(text!.hit.top + text!.hit.height / 2).toBeCloseTo(207, 5);
    expect(text!.clip).toBeNull();

    expect(large!.hit).toEqual(large!.visual);
    expect(large!.clip).toBeNull();
  });

  it('clips overlapping expanded margins along neighbor midpoints so every center stays reachable', () => {
    // Four 10x10 checkboxes spaced 21.8 px apart vertically (like acceptanceFormTemplate at 393x852).
    const boxes = [0, 1, 2, 3].map((i) => ({
      left: 32,
      top: 280 + i * 21.8,
      width: 10,
      height: 10,
    }));
    const results = computeFieldHitBoxes(boxes);

    for (let i = 0; i < results.length; i++) {
      const item = results[i]!;
      expect(item.hit.width).toBeGreaterThanOrEqual(MIN_FIELD_TOUCH_PX);
      expect(item.hit.height).toBeGreaterThanOrEqual(MIN_FIELD_TOUCH_PX);
      expect(item.clip).not.toBeNull();

      // Effective clipped vertical span must contain this box's own center
      // and must NOT contain any neighbor's center.
      const effTop = item.hit.top + (item.clip?.top ?? 0);
      const effBottom = item.hit.top + item.hit.height - (item.clip?.bottom ?? 0);
      const ownCenterY = item.visual.top + item.visual.height / 2;
      expect(ownCenterY).toBeGreaterThan(effTop);
      expect(ownCenterY).toBeLessThan(effBottom);

      for (let j = 0; j < results.length; j++) {
        if (i === j) continue;
        const neighborCenterY = results[j]!.visual.top + results[j]!.visual.height / 2;
        const coversNeighbor = neighborCenterY > effTop && neighborCenterY < effBottom;
        expect(coversNeighbor, `widget ${i} must not cover center of widget ${j}`).toBe(false);
      }
    }
  });

  it('splits vertical edge gaps cleanly for asymmetric widths and heights without clipping any PDF visual box', () => {
    // 1. Wide 300x14 input 8px above a narrow 10x10 left-aligned checkbox (|dx|=145 > |dy|=20).
    const [wideInput, leftCheck] = computeFieldHitBoxes([
      { left: 20, top: 100, width: 300, height: 14 },
      { left: 20, top: 122, width: 10, height: 10 },
    ]);
    // Must clip vertically at y=118 (midpoint of 114..122), NOT horizontally inside wideInput!
    expect(wideInput!.clip?.left ?? 0).toBe(0);
    expect(wideInput!.clip?.right ?? 0).toBe(0);
    expect(wideInput!.hit.top + wideInput!.hit.height - (wideInput!.clip?.bottom ?? 0)).toBeCloseTo(118, 1);
    expect(leftCheck!.hit.top + (leftCheck!.clip?.top ?? 0)).toBeCloseTo(118, 1);

    // 2. Tall 174px textarea 10px above a 14px input (gap 274..284 -> midpoint 279).
    const [tallArea, shortInput] = computeFieldHitBoxes([
      { left: 20, top: 100, width: 300, height: 174 },
      { left: 20, top: 284, width: 300, height: 14 },
    ]);
    expect(tallArea!.clip).toBeNull();
    expect(shortInput!.hit.top + (shortInput!.clip?.top ?? 0)).toBeCloseTo(279, 1);
  });
});
