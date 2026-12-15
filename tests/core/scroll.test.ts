import { describe, expect, it } from 'vitest';

import { pageUnderMiddle, visibleHeight, type PageSpan } from '../../src/core/scroll';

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
