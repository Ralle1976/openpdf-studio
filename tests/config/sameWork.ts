/**
 * tests/config/sameWork.ts — two pictures compared as what they show, for a
 * machine other than the one whose pictures are committed.
 *
 * That machine draws the same work differently. On the second machine the
 * gate was calibrated on, the text of the page comes out in another typeface
 * and the text of the interface a little heavier: thousands of pixels differ
 * in every picture, all on the edge of a glyph but a score in the counter of
 * a letter. So pixels are not counted here.
 *
 * What a change of the tree does, and a rasteriser does not, is this: a
 * surface shows another colour. A button that grew, a panel that moved, a
 * control that went missing — each leaves pixels of an even surface that show
 * the colour of another surface. A picture that differs nearly everywhere is
 * another picture whatever the surfaces say, so a budget closes the rule.
 *
 * The numbers were calibrated on the twelve committed pictures against the
 * pictures of that second machine (at most 22 pixels of surface, at most
 * 4.53 % of the pixels differing) and against real changes made to that
 * machine's pictures (a word of another length in a button of the toolbar:
 * 144 pixels of surface).
 */
import { VISIBLE } from './picture';
import type { Picture } from './picture';

/**
 * Four units of 255 are what two machines differ by on an even surface: a
 * seam of the extract dialog differs by exactly four between the two machines.
 * A colour a developer chooses differs by more. The same number says what an
 * even surface is: the luminance of the three by three pixels around it spans
 * at most four, in both pictures.
 */
const NOISE = 4;

/**
 * A surface of eight by eight pixels may show another colour.
 */
const SURFACE = 64;

/**
 * The share of the pixels that may differ at all, beyond what the eye cannot
 * tell.
 */
const BUDGET = 0.1;

export type Verdict =
  | { same: true }
  | {
      same: false;
      /** The rule that failed. */
      reason: string;
      /** What the pictures showed, and what the rule allows. */
      measured: string;
      allowed: string;
      /** The first pixel the rule is about, read from the top left. */
      at?: { x: number; y: number };
    };

/**
 * The luminance of every pixel, in whole numbers scaled by 256, so that two
 * of them compare exactly. One table per channel (Rec. 709). A picture
 * without colour repeats its one value; the loop stays free of branches.
 */
const scaled = (weight: number) => Uint16Array.from({ length: 256 }, (_, value) => Math.round(weight * value * 256));
const LIGHT = [scaled(0.2126), scaled(0.7152), scaled(0.0722)];

function luminance(picture: Picture): Uint16Array {
  const { width, height, channels, pixels } = picture;
  const out = new Uint16Array(width * height);
  const green = channels > 1 ? 1 : 0;
  const blue = channels > 2 ? 2 : 0;
  for (let p = 0, i = 0; p < out.length; p++, i += channels) {
    out[p] = LIGHT[0]![pixels[i]!]! + LIGHT[1]![pixels[i + green]!]! + LIGHT[2]![pixels[i + blue]!]!;
  }
  return out;
}

/**
 * Whether the three by three pixels around a pixel show one surface, in both
 * pictures. At the border the picture repeats its outermost pixel.
 */
function even(one: Uint16Array, two: Uint16Array, x: number, y: number, width: number, height: number): boolean {
  const centre = y * width + x;
  let lowOne = one[centre]!;
  let highOne = lowOne;
  let lowTwo = two[centre]!;
  let highTwo = lowTwo;
  for (let across = -1; across <= 1; across++) {
    const row = Math.min(height - 1, Math.max(0, y + across)) * width;
    for (let beside = -1; beside <= 1; beside++) {
      const p = row + Math.min(width - 1, Math.max(0, x + beside));
      const a = one[p]!;
      const b = two[p]!;
      if (a < lowOne) lowOne = a;
      if (a > highOne) highOne = a;
      if (b < lowTwo) lowTwo = b;
      if (b > highTwo) highTwo = b;
    }
  }
  return highOne - lowOne <= NOISE * 256 && highTwo - lowTwo <= NOISE * 256;
}

/**
 * Whether two pictures show the same work, although another machine drew one
 * of them.
 *
 * The verdict names the rule that failed and what it measured against what it
 * allows. A change that alters no surface — a word that kept the width of its
 * button — is below what these rules see; the gate keeps the strict rule for
 * the machine whose pictures are committed, where such a change shows.
 */
export function sameWork(one: Picture, two: Picture): Verdict {
  if (one.width !== two.width || one.height !== two.height) {
    return {
      same: false,
      reason: 'another size',
      measured: `${two.width} × ${two.height}`,
      allowed: `${one.width} × ${one.height}`,
    };
  }

  const lightOne = luminance(one);
  const lightTwo = luminance(two);
  const channels = Math.min(one.channels, two.channels);
  const count = one.width * one.height;
  let differing = 0;
  let changed = 0;
  let at: { x: number; y: number } | undefined;
  for (let p = 0, i = 0, j = 0; p < count; p++, i += one.channels, j += two.channels) {
    let largest = 0;
    for (let channel = 0; channel < channels; channel++) {
      const distance = Math.abs(one.pixels[i + channel]! - two.pixels[j + channel]!);
      if (distance > largest) largest = distance;
    }
    // A pixel of the same colour, or nearly, cannot lie on a surface that
    // changed: the nine pixels around it are not looked at.
    if (largest <= NOISE) continue;
    if (largest > VISIBLE) differing++;
    const x = p % one.width;
    const y = (p / one.width) | 0;
    if (even(lightOne, lightTwo, x, y, one.width, one.height)) {
      changed++;
      at ??= { x, y };
    }
  }

  if (changed > SURFACE) {
    return { same: false, reason: 'a surface shows another colour', measured: `${changed} pixels`, allowed: `${SURFACE} pixels`, at };
  }
  const share = differing / count;
  if (share > BUDGET) {
    return {
      same: false,
      reason: 'the pictures differ all over',
      measured: `${(share * 100).toFixed(2)} % of the pixels`,
      allowed: `${BUDGET * 100} %`,
    };
  }
  return { same: true };
}

/**
 * A verdict in one sentence, for the message of the gate.
 */
export function explain(verdict: Verdict): string {
  if (verdict.same) return 'the same work';
  const place = verdict.at ? `, from (${verdict.at.x}, ${verdict.at.y})` : '';
  return `${verdict.reason}: ${verdict.measured}, allowed are ${verdict.allowed}${place}`;
}
