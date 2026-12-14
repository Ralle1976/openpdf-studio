import { describe, expect, it } from 'vitest';

import { ZOOM_MAX, ZOOM_MIN, ZOOM_STEP, clampZoom, fitZoom, stepZoom } from '../../src/core/zoom';

describe('zoom', () => {
  it('AT-U07 clamps the zoom into the offered range', () => {
    // The criterion names the bounds, so the test names them as well: a
    // constant that drifts away from 25 % and 400 % must fail here.
    expect(ZOOM_MIN).toBe(25);
    expect(ZOOM_MAX).toBe(400);
    expect(clampZoom(10)).toBe(25);
    expect(clampZoom(999)).toBe(400);
    expect(clampZoom(137.5)).toBe(137.5);
  });

  it('AT-U07 steps by 12.5 percent', () => {
    expect(ZOOM_STEP).toBe(12.5);
    expect(stepZoom(100, 1)).toBe(112.5);
    expect(stepZoom(100, -1)).toBe(87.5);
  });

  it('AT-U07 stays inside the range at both edges', () => {
    expect(stepZoom(ZOOM_MIN, -1)).toBe(ZOOM_MIN);
    expect(stepZoom(ZOOM_MAX, 1)).toBe(ZOOM_MAX);
  });

  it('AT-U07 fits a page into the available width', () => {
    // An A4 page of 595 pt in a 595 px wide viewport fits at 100 %.
    expect(fitZoom(595, 842, 595, 800, 'fit-width')).toBe(100);
    // The same page in a viewport that is half as wide fits at 50 %.
    expect(fitZoom(595, 842, 297.5, 800, 'fit-width')).toBe(50);
  });

  it('AT-U07 fits a whole page, not only its width', () => {
    const zoom = fitZoom(595, 842, 595, 400, 'fit-page');
    expect(zoom).toBeLessThan(100);
    expect(zoom).toBeGreaterThanOrEqual(ZOOM_MIN);
  });

  it('keeps the default zoom for a page of unknown size', () => {
    expect(fitZoom(0, 0, 600, 800, 'fit-page')).toBe(100);
  });
});
