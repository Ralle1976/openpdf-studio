/**
 * The rule of the alphabets.
 *
 * The gate and the drawing ask the same question — which alphabet does this
 * sign belong to, and which weight does that alphabet carry — and the answer
 * has to be the same on both sides, or the export would refuse a sign it
 * draws or draw a sign it refused.
 */
import { describe, expect, it } from 'vitest';

import { familyOf, joinsLetters, steersInk, weightFor } from '../../src/core/faces';

describe('the alphabet of a sign', () => {
  it('knows the Latin alphabet and its marks', () => {
    expect(familyOf('A'.codePointAt(0)!)).toBe('latin');
    expect(familyOf('é'.codePointAt(0)!)).toBe('latin');
    expect(familyOf('Ω'.codePointAt(0)!)).toBe('latin');
    expect(familyOf('Ж'.codePointAt(0)!)).toBe('latin');
    expect(familyOf('€'.codePointAt(0)!)).toBe('latin');
  });

  it('knows the Chinese alphabet', () => {
    expect(familyOf('机'.codePointAt(0)!)).toBe('chinese');
    expect(familyOf('密'.codePointAt(0)!)).toBe('chinese');
    expect(familyOf('。'.codePointAt(0)!)).toBe('chinese');
    expect(familyOf('Ａ'.codePointAt(0)!)).toBe('chinese');
  });

  it('knows the Arabic alphabet', () => {
    expect(familyOf('م'.codePointAt(0)!)).toBe('arabic');
    expect(familyOf('ـ'.codePointAt(0)!)).toBe('arabic');
  });

  it('leaves a sign of no alphabet to the Latin one', () => {
    expect(familyOf('✓'.codePointAt(0)!)).toBe('latin');
    expect(familyOf('😀'.codePointAt(0)!)).toBe('latin');
  });
});

describe('the weight of an alphabet', () => {
  it('carries three faces for the Latin alphabet', () => {
    expect(weightFor('latin', 'regular')).toBe('regular');
    expect(weightFor('latin', 'bold')).toBe('bold');
    expect(weightFor('latin', 'oblique')).toBe('oblique');
  });

  it('carries one face for the Chinese alphabet', () => {
    expect(weightFor('chinese', 'regular')).toBe('regular');
    expect(weightFor('chinese', 'bold')).toBe('regular');
    expect(weightFor('chinese', 'oblique')).toBe('regular');
  });

  it('carries one face for the Arabic alphabet', () => {
    expect(weightFor('arabic', 'regular')).toBe('regular');
    expect(weightFor('arabic', 'bold')).toBe('regular');
    expect(weightFor('arabic', 'oblique')).toBe('regular');
  });
});

describe('the letters that join', () => {
  it('joins the letters of the Arabic alphabet', () => {
    expect(joinsLetters('arabic')).toBe(true);
  });

  it('draws every other alphabet sign by sign', () => {
    expect(joinsLetters('latin')).toBe(false);
    expect(joinsLetters('chinese')).toBe(false);
  });
});

describe('the signs that steer the ink', () => {
  it('names the joiners and the marks of direction', () => {
    expect(steersInk(0x200c)).toBe(true);
    expect(steersInk(0x200d)).toBe(true);
    expect(steersInk(0x200e)).toBe(true);
    expect(steersInk(0x200f)).toBe(true);
  });

  it('leaves a sign that is drawn to the ink', () => {
    expect(steersInk(0x200b)).toBe(false);
    expect(steersInk(0x41)).toBe(false);
    expect(steersInk(0x64b)).toBe(false);
  });
});
