import { describe, expect, it } from 'vitest';

import {
  BLACK_INK,
  inkCss,
  inkNumbers,
  inkOfAppearance,
  inkOfComponents,
} from '../../src/core/fieldInk';

describe('the ink a field draws its value with', () => {
  it('AT-I31 reads the colour the appearance names', () => {
    expect(inkOfAppearance('/Helv 12 Tf 1 0 0 rg')).toEqual({ r: 1, g: 0, b: 0 });
    expect(inkOfAppearance('/Helv 12 Tf 0 g')).toEqual(BLACK_INK);
    expect(inkOfAppearance('/TiRo 12 Tf 0 1 1 0 k')).toEqual({ r: 1, g: 0, b: 0 });
    expect(inkOfAppearance('/Helv 12 Tf .25 .5 .75 rg')).toEqual({ r: 0.25, g: 0.5, b: 0.75 });
  });

  it('AT-I31 the colour spoken last is the one the value is drawn with', () => {
    expect(inkOfAppearance('/Helv 12 Tf 1 0 0 rg 0 g')).toEqual(BLACK_INK);
  });

  it('AT-I31 names nothing where the appearance names no colour', () => {
    expect(inkOfAppearance(undefined)).toBeUndefined();
    expect(inkOfAppearance('/Helv 12 Tf')).toBeUndefined();
    // A colour in a space of its own is no colour the workbench speaks.
    expect(inkOfAppearance('/Helv 12 Tf /Pattern cs 0.5 scn')).toBeUndefined();
    // An operator with the wrong count of numbers is badly spoken.
    expect(inkOfAppearance('/Helv 12 Tf 1 1 rg')).toBeUndefined();
    expect(inkOfAppearance('/Helv 12 Tf 1 2 3 k')).toBeUndefined();
  });

  it('AT-I31 turns the components the way ink turns into light', () => {
    expect(inkOfComponents([0.5])).toEqual({ r: 0.5, g: 0.5, b: 0.5 });
    expect(inkOfComponents([0, 1, 1, 0])).toEqual({ r: 1, g: 0, b: 0 });
    expect(inkOfComponents([])).toBeUndefined();
    expect(inkOfComponents([Number.NaN, 0, 0])).toBeUndefined();
  });

  it('AT-X99 paints the colour the screen speaks and cuts what a colour may say', () => {
    expect(inkCss({ r: 1, g: 0.5, b: 0 })).toBe('rgb(255, 128, 0)');
    expect(inkCss({ r: 2, g: -1, b: 0.5 })).toBe('rgb(255, 0, 128)');
    expect(inkNumbers({ r: 2, g: -1, b: 1 / 3 })).toEqual([1, 0, 0.3333]);
  });
});
