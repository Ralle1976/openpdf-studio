import { describe, expect, it } from 'vitest';

import {
  BATES_MARGIN,
  DEFAULT_BATES,
  batesLabel,
  batesLabels,
  batesNumber,
  batesPlacement,
  normalizeBates,
} from '../../src/core/bates';
import type { BatesConfig } from '../../src/core/bates';

const sheet = { width: 595, height: 842 };

function config(overrides: Partial<BatesConfig> = {}): BatesConfig {
  return { ...DEFAULT_BATES, ...overrides };
}

describe('the Bates numbering', () => {
  it('AT-N01 pads the number to the configured width', () => {
    expect(batesNumber(config({ start: 1, digits: 4 }), 0)).toBe('0001');
    expect(batesNumber(config({ start: 42, digits: 4 }), 0)).toBe('0042');
  });

  it('AT-N02 counts the stamped pages one after another', () => {
    expect(batesNumber(config({ start: 10, digits: 3 }), 2)).toBe('012');
  });

  it('AT-N03 puts the prefix in front of the number', () => {
    expect(batesLabel(config({ prefix: 'INV-', start: 1, digits: 4 }), 0)).toBe('INV-0001');
  });

  it('AT-N04 numbers a whole set of pages', () => {
    expect(batesLabels(config({ start: 1, digits: 2 }), 3)).toEqual(['01', '02', '03']);
  });

  it('AT-N05 puts the stamp in the lower right corner', () => {
    const placement = batesPlacement(config({ position: 'bottom-right' }), sheet, 60, 0);
    expect(placement.label.x).toBeCloseTo(595 - BATES_MARGIN - 60);
    expect(placement.label.y).toBeCloseTo(BATES_MARGIN);
  });

  it('AT-N06 puts the stamp in the upper left corner', () => {
    const placement = batesPlacement(config({ position: 'top-left' }), sheet, 60, 0);
    expect(placement.label.x).toBeCloseTo(BATES_MARGIN);
    expect(placement.label.y).toBeCloseTo(842 - BATES_MARGIN - 9);
  });

  it('AT-N07 centres the stamp on the sheet', () => {
    const placement = batesPlacement(config({ position: 'bottom-center' }), sheet, 60, 0);
    expect(placement.label.x).toBeCloseTo((595 - 60) / 2);
  });

  it('AT-N08 puts the footer below the number', () => {
    const placement = batesPlacement(
      config({ position: 'bottom-right', footer: 'Confidential', footerSize: 7 }),
      sheet,
      60,
      40,
    );
    expect(placement.footer).not.toBeNull();
    expect(placement.footer!.y).toBeLessThan(placement.label.y);
  });

  it('AT-N09 has no footer when the footer is empty', () => {
    const placement = batesPlacement(config({ footer: '   ' }), sheet, 60, 40);
    expect(placement.footer).toBeNull();
  });

  it('AT-N10 keeps the digits and the numbers inside their bounds', () => {
    const normalized = normalizeBates(config({ digits: 99, start: -5, fontSize: 1 }));
    expect(normalized.digits).toBe(12);
    expect(normalized.start).toBe(0);
    expect(normalized.fontSize).toBe(4);

    const capped = normalizeBates(config({ fontSize: 1e308, footerSize: 1e308 }));
    expect(capped.fontSize).toBe(200);
    expect(capped.footerSize).toBe(200);
  });
});
