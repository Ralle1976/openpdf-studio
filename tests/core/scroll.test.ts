import { describe, expect, it } from 'vitest';

import { nearestScrollLeft, pageUnderMiddle, visibleHeight, type PageSpan } from '../../src/core/scroll';

/** Three pages of 100 px in a port of 240 px, the second one under the middle. */
const pages: PageSpan[] = [
  { position: 0, top: -40, bottom: 60 },
  { position: 1, top: 76, bottom: 176 },
  { position: 2, top: 192, bottom: 292 },
];

describe('the page under the middle of the port', () => {
  it('names the page the middle line crosses', () => {
    expect(pageUnderMiddle(pages, 120)).toBe(1);
  });

  it('names the page whose edge is nearer when the middle falls into a gap', () => {
    expect(pageUnderMiddle(pages, 70)).toBe(1);
    expect(pageUnderMiddle(pages, 62)).toBe(0);
  });

  it('names the only page when the port still shows part of it', () => {
    // The end of a document: the last page hangs above the lower edge.
    expect(pageUnderMiddle([pages[0]!], 120)).toBe(0);
    expect(pageUnderMiddle([], 120)).toBeNull();
  });

  it('AT-Y11 keeps the active page of two that share the middle', () => {
    // Two pages beside each other lie on the same line: either is as near.
    const spread: PageSpan[] = [
      { position: 3, top: 76, bottom: 176 },
      { position: 4, top: 76, bottom: 176 },
    ];
    expect(pageUnderMiddle(spread, 120)).toBe(3);
    expect(pageUnderMiddle(spread, 120, 4)).toBe(4);
    expect(pageUnderMiddle(spread, 120, 3)).toBe(3);
    // A page that left the middle gives way, whichever was active.
    expect(pageUnderMiddle(pages, 120, 0)).toBe(1);
  });
});

describe('the height of a page that lies in the port', () => {
  it('counts the part between the edges of the port', () => {
    expect(visibleHeight(pages[0]!, 240)).toBe(60);
    expect(visibleHeight(pages[1]!, 240)).toBe(100);
    expect(visibleHeight(pages[2]!, 240)).toBe(48);
  });

  it('counts nothing for a page outside the port', () => {
    expect(visibleHeight({ position: 3, top: 400, bottom: 500 }, 240)).toBe(0);
  });
});

describe('where the port stands sideways for a page', () => {
  // A port 400 px wide, standing 100 px into the row.
  const view = { left: 100, right: 500 };

  it('leaves a page that is in view where it is', () => {
    expect(nearestScrollLeft({ left: 100, right: 500 }, view)).toBe(100);
    expect(nearestScrollLeft({ left: 250, right: 400 }, view)).toBe(100);
  });

  it('brings a page in view whole, by the edge that is nearer', () => {
    // Hanging over the left edge, or lying before the port.
    expect(nearestScrollLeft({ left: 20, right: 220 }, view)).toBe(20);
    expect(nearestScrollLeft({ left: -300, right: -100 }, view)).toBe(-300);
    // Hanging over the right edge, or lying after it.
    expect(nearestScrollLeft({ left: 400, right: 600 }, view)).toBe(400);
    expect(nearestScrollLeft({ left: 700, right: 900 }, view)).toBe(500);
  });

  it('moves a page wider than the port only when it hangs over the left edge', () => {
    // Its left edge can be seen: pulling it back would hide what is being read.
    expect(nearestScrollLeft({ left: 200, right: 900 }, view)).toBe(100);
    expect(nearestScrollLeft({ left: 700, right: 1400 }, view)).toBe(100);
    // The right edge is in view and the left one is not: it comes back by it.
    expect(nearestScrollLeft({ left: -150, right: 450 }, view)).toBe(50);
    // It hangs over both edges: its right edge comes into view.
    expect(nearestScrollLeft({ left: -100, right: 700 }, view)).toBe(300);
  });
});
