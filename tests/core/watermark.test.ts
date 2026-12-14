import { describe, expect, it } from 'vitest';

import {
  DEFAULT_WATERMARK,
  WATERMARK_MAX_SIZE,
  WATERMARK_MIN_SIZE,
  normalizeWatermark,
  watermarkPages,
} from '../../src/core/watermark';
import type { WatermarkConfig } from '../../src/core/watermark';

function config(overrides: Partial<WatermarkConfig> = {}): WatermarkConfig {
  return { ...DEFAULT_WATERMARK, ...overrides };
}

describe('the watermark', () => {
  it('AT-W01 marks every page of the export', () => {
    expect(watermarkPages(config({ scope: 'all' }), 4)).toEqual([1, 2, 3, 4]);
  });

  it('AT-W02 marks the even pages only', () => {
    expect(watermarkPages(config({ scope: 'even' }), 5)).toEqual([2, 4]);
  });

  it('AT-W03 marks the odd pages only', () => {
    expect(watermarkPages(config({ scope: 'odd' }), 5)).toEqual([1, 3, 5]);
  });

  it('AT-W04 marks the pages of a range', () => {
    expect(watermarkPages(config({ scope: 'range', range: '1-3, 5' }), 6)).toEqual([1, 2, 3, 5]);
  });

  it('AT-W05 marks no page when the range names none', () => {
    expect(watermarkPages(config({ scope: 'range', range: '99' }), 6)).toEqual([]);
  });

  it('AT-W06 clamps the range to the pages of the export', () => {
    expect(watermarkPages(config({ scope: 'range', range: '2-99' }), 3)).toEqual([2, 3]);
  });

  it('AT-W07 keeps the size inside its bounds', () => {
    const normalized = normalizeWatermark(config({ fontSize: 9999 }));
    expect(normalized.fontSize).toBe(WATERMARK_MAX_SIZE);
    expect(normalizeWatermark(config({ fontSize: 1 })).fontSize).toBe(WATERMARK_MIN_SIZE);
  });

  it('AT-W08 keeps the opacity between zero and one', () => {
    expect(normalizeWatermark(config({ opacity: 3 })).opacity).toBe(1);
    expect(normalizeWatermark(config({ opacity: -1 })).opacity).toBe(0);
  });

  it('AT-W09 folds the angle into the range -180 … 180', () => {
    expect(normalizeWatermark(config({ angle: -45 })).angle).toBe(-45);
    expect(normalizeWatermark(config({ angle: 315 })).angle).toBe(-45);
    expect(normalizeWatermark(config({ angle: 45 })).angle).toBe(45);
  });

  it('AT-W10 leaves the other parts of the configuration alone', () => {
    const normalized = normalizeWatermark(config({ text: 'Draft', color: '#ff0000' }));
    expect(normalized.text).toBe('Draft');
    expect(normalized.color).toBe('#ff0000');
    expect(normalized.scope).toBe('all');
  });

  it('AT-W11 trims the range expression', () => {
    expect(normalizeWatermark(config({ range: '  1-2  ' })).range).toBe('1-2');
  });

  it('AT-W12 marks no page of an empty export', () => {
    expect(watermarkPages(config(), 0)).toEqual([]);
  });
});
