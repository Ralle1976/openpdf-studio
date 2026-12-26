import { describe, expect, it } from 'vitest';

import { textFrameOf } from '../../src/core/textFrame';

describe('the line of a word', () => {
  // A word on an upright page: 100 wide, 20 tall, its line along the bottom.
  const WORD = { x: 60, y: 700, width: 100, height: 20 };

  it('runs to the right on an upright page', () => {
    const frame = textFrameOf(WORD, 0);
    expect(frame).toMatchObject({ x: 60, y: 700, angle: 0, size: 20, length: 100 });
  });

  it('runs upward along the right edge on a page turned by a quarter', () => {
    // The same word seen on a page that stands turned: its box is 20 wide
    // and 100 tall, and its line runs from the lower right corner upward.
    const frame = textFrameOf({ x: 495, y: 60, width: 20, height: 100 }, 90);
    expect(frame).toMatchObject({ x: 515, y: 60, angle: 90, size: 20, length: 100 });
  });

  it('runs to the left on a page turned by a half', () => {
    const frame = textFrameOf({ x: 435, y: 760, width: 100, height: 20 }, 180);
    expect(frame).toMatchObject({ x: 535, y: 780, angle: 180, size: 20, length: 100 });
  });

  it('runs downward along the left edge on a page turned by three quarters', () => {
    const frame = textFrameOf({ x: 60, y: 735, width: 20, height: 100 }, 270);
    expect(frame).toMatchObject({ x: 60, y: 835, angle: 270, size: 20, length: 100 });
  });

  it('keeps the word where it is when the page is not turned', () => {
    for (const rotation of [0, 90, 180, 270]) {
      const frame = textFrameOf(WORD, rotation);
      expect(frame.size).toBeGreaterThan(0);
      expect(frame.length).toBeGreaterThan(0);
      // The line begins at one of the four corners of the word.
      const corners = [
        { x: WORD.x, y: WORD.y },
        { x: WORD.x + WORD.width, y: WORD.y },
        { x: WORD.x + WORD.width, y: WORD.y + WORD.height },
        { x: WORD.x, y: WORD.y + WORD.height },
      ];
      expect(corners).toContainEqual({ x: frame.x, y: frame.y });
    }
  });
});
