/**
 * The glyphs of a run, as the redaction walk measures them: the band a
 * string covers on the page, and the advance it travels, from the widths of
 * the font it draws with.
 */
import { PDFArray, PDFDict, PDFName, PDFNumber, PDFRef, PDFStream } from '@cantoo/pdf-lib';
import type { PDFContext, PDFObject } from '@cantoo/pdf-lib';

import type { Rect } from '../core/types';
import { cidOf, codesOf, readCMap, readWidths } from './cmap';
import type { CMap } from './cmap';
import { ContentStreamError } from './contentSyntax';
import { rectsIntersect } from './redactBoxes';
import { standardWidths } from './standardWidths';
import type { Token } from './contentSyntax';

/**
 * The widths of one font, in thousandths of an em.
 *
 * `widths` holds the width of every code the font names, `firstChar` the code
 * the table starts at. A code the table does not hold is measured with
 * `unknown` - the widest glyph of the font, so that the band around a run is
 * never shorter than the run really is. A font whose widths are not known at
 * all is measured with the estimate.
 */
export interface FontWidths {
  widths: number[] | null;
  firstChar: number;
  unknown: number;
  tail: number;
  composite?: { map: CMap; widths: ReadonlyMap<number, number>; defaultWidth: number };
}

/** The width of a code the font does not measure, in thousandths of an em. */
const ESTIMATED_UNKNOWN = 750;

/** The tail a run carries past its last glyph, in thousandths of an em. */
const ESTIMATED_TAIL = 1500;

/** The tail a run of a font with known widths carries, in thousandths of an em. */
const MEASURED_TAIL = 500;

/** The estimate for a font whose widths are not known. */
export const ESTIMATED_WIDTHS: FontWidths = {
  widths: null,
  firstChar: 0,
  unknown: ESTIMATED_UNKNOWN,
  tail: ESTIMATED_TAIL,
};

export interface TextState {
  size: number;
  charSpacing: number;
  wordSpacing: number;
  hScale: number;
  leading: number;
  rise: number;
  font: FontWidths;
}

export type Matrix = [number, number, number, number, number, number];

export const IDENTITY: Matrix = [1, 0, 0, 1, 0, 0];

/**
 * Two matrices, one after the other.
 *
 * A point is a row of numbers, so `mul(m, n)` is the matrix that moves a
 * point by `n` first and by `m` after it: the transformation of a page is
 * read the way it is written, and the matrix of the text is read after the
 * matrix of the page.
 */
export function mul(m: Matrix, n: Matrix): Matrix {
  return [
    m[0] * n[0] + m[1] * n[2],
    m[0] * n[1] + m[1] * n[3],
    m[2] * n[0] + m[3] * n[2],
    m[2] * n[1] + m[3] * n[3],
    m[4] * n[0] + m[5] * n[2] + n[4],
    m[4] * n[1] + m[5] * n[3] + n[5],
  ];
}

export function apply(m: Matrix, x: number, y: number): [number, number] {
  return [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
}

/**
 * True when any glyph of a string lands inside one of the boxes.
 *
 * The band around the glyphs is wider than the ink: redaction boxes are
 * drawn over the ink the eye sees, not over the em boxes of a font. The band
 * spans a third of an em below the baseline and nine tenths of an em above
 * it, plus the rise the file asks for; along the run it reaches from the
 * start of the string to its advance plus the tail of the font. The whole
 * string is cut when any glyph lands in a box - half a name is worse than a
 * missing one.
 */
export function covers(
  redactions: readonly Rect[],
  text: TextState,
  tm: Matrix,
  ctm: Matrix,
  run: Token,
  offset: number,
): boolean {
  const m = mul(tm, ctm);
  // The band carries the tail of the font past the last glyph; the advance
  // of the run itself does not (C16: the tail is the band's, never the
  // position's).
  const width = offset + advance(run.bytes ?? new Uint8Array(0), text) + runTail(text);
  const low = text.rise - 0.3 * text.size;
  const high = text.rise + 0.9 * text.size;
  const corners = [
    apply(m, offset, low),
    apply(m, width, low),
    apply(m, width, high),
    apply(m, offset, high),
  ];
  const xs = corners.map((corner) => corner[0]);
  const ys = corners.map((corner) => corner[1]);
  const band: Rect = {
    x: Math.min(...xs),
    y: Math.min(...ys),
    width: Math.max(...xs) - Math.min(...xs),
    height: Math.max(...ys) - Math.min(...ys),
  };
  return redactions.some((rect) => rectsIntersect(band, rect));
}

/**
 * The advance of a string along the run, in text space, the way the format
 * adds it up: the width of every byte, a spacing after each, and the
 * horizontal scale over all of it. The tail of the font is not part of it —
 * the tail widens the band a box is matched against, it never moves the
 * place the next run stands at (C14/C16).
 */
export function advance(bytes: Uint8Array, text: TextState): number {
  const font = text.font;
  let units = 0;
  if (font.composite) {
    const { map, widths, defaultWidth } = font.composite;
    for (const code of codesOf(bytes, map)) {
      const em = (widths.get(cidOf(map, code)) ?? defaultWidth) / 1000;
      units += em * text.size + text.charSpacing + (code === 32 ? text.wordSpacing : 0);
    }
    return units * (text.hScale / 100);
  }
  for (const byte of bytes) {
    const em = widthOf(byte, font) / 1000;
    units += em * text.size + text.charSpacing + (byte === 32 ? text.wordSpacing : 0);
  }
  return units * (text.hScale / 100);
}

/** The tail of a run's band, in text space. */
function runTail(text: TextState): number {
  return (text.font.tail / 1000) * text.size * (text.hScale / 100);
}

/**
 * The width of one byte, in thousandths of an em.
 *
 * A code the font does not measure is measured with the widest glyph of the
 * font: a band that is too wide removes a word too many, a band that is too
 * narrow leaves a word standing under a black box.
 */
function widthOf(byte: number, font: FontWidths): number {
  const measured = font.widths?.[byte - font.firstChar];
  return measured && measured > 0 ? measured : font.unknown;
}

/**
 * The widths of one font of a resources dict, read once and kept.
 *
 * Null stands for a font the walker refuses: one whose glyphs are little
 * programs of their own (Type 3), one whose codes are mapped by a CMap
 * (Type 0), or one whose encoding names other glyphs than its font does.
 * A font without widths is drawn with the estimated ones.
 */
export function fontWidths(
  context: PDFContext,
  fonts: Map<PDFDict, Map<string, FontWidths | null>>,
  resources: PDFDict | null,
  name: string,
): FontWidths | null {
  if (!resources) return ESTIMATED_WIDTHS;
  let cache = fonts.get(resources);
  if (!cache) {
    cache = new Map();
    fonts.set(resources, cache);
  }
  if (!cache.has(name)) cache.set(name, readFontWidths(context, resources, name));
  const found = cache.get(name);
  return found === undefined ? ESTIMATED_WIDTHS : found;
}

/** Reads the widths of one font out of the resources dict of the page. */
function readFontWidths(
  context: PDFContext,
  resources: PDFDict,
  name: string,
): FontWidths | null {
  const fonts = resources.lookupMaybe(PDFName.of('Font'), PDFDict);
  const entry = fonts?.get(PDFName.of(name));
  const resolved = entry ? (entry instanceof PDFRef ? context.lookup(entry) : entry) : undefined;
  if (!resolved) return ESTIMATED_WIDTHS;
  if (resolved instanceof PDFStream) return null;
  if (!(resolved instanceof PDFDict)) return ESTIMATED_WIDTHS;

  const subtype = resolved.lookupMaybe(PDFName.of('Subtype'), PDFName)?.asString();
  if (subtype === '/Type3') return null;
  if (subtype === '/Type0') return type0Widths(context, resolved);

  const widths = resolved.lookupMaybe(PDFName.of('Widths'), PDFArray);
  if (widths) {
    const list: number[] = [];
    for (let index = 0; index < widths.size(); index += 1) {
      const width = widths.lookupMaybe(index, PDFNumber)?.asNumber();
      // A glyph that steps back stands where the band of its run does not reach.
      if (width !== undefined && width < 0) throw new ContentStreamError('the /Widths array of a font carries a width below zero');
      list.push(width ?? 0);
    }
    const firstChar = resolved.lookupMaybe(PDFName.of('FirstChar'), PDFNumber)?.asNumber() ?? 0;
    return { widths: list, firstChar, unknown: widestOf(list), tail: MEASURED_TAIL };
  }

  const base = resolved.lookupMaybe(PDFName.of('BaseFont'), PDFName)?.asString() ?? '';
  const table = standardWidths(base.replace(/^\//, ''));
  if (table) {
    const widest = widestOf(table);
    const differences = differenceCodes(resolved);
    const measured = measuredOfStandard(table, encodingOf(resolved), widest).map((width, index) =>
      differences?.has(index + 32) ? widest : width,
    );
    return { widths: measured, firstChar: 32, unknown: widest, tail: MEASURED_TAIL };
  }

  // A font whose encoding renames glyphs, and whose widths neither the
  // /Widths array nor the metrics of a standard font name, is a font the
  // walker cannot place its words for: refused.
  if (hasDifferences(resolved)) return null;

  return ESTIMATED_WIDTHS;
}

/**
 * The widths of a standard font, in the encoding the file asks for.
 *
 * The metrics of the standard fonts are written in the StandardEncoding. The
 * codes above the 126 name other glyphs in the two other encodings, and the
 * width of a glyph nobody measured is the width of the widest one.
 */
function measuredOfStandard(
  table: readonly number[],
  encoding: string | null,
  widest: number,
): number[] {
  const standard = encoding === null || encoding === 'StandardEncoding';
  return table.map((width, index) => {
    if (width > 0 && (standard || index + 32 <= 126)) return width;
    return widest;
  });
}

/**
 * The encoding a font asks for.
 *
 * Null when the font names none: a standard font without an encoding uses
 * the encoding it was made for.
 */
function encodingOf(font: PDFDict): string | null {
  const resolved = resolveOf(font, PDFName.of('Encoding'));
  if (resolved instanceof PDFName) return resolved.asString().replace(/^\//, '');
  if (resolved instanceof PDFDict) {
    const base = resolved.lookupMaybe(PDFName.of('BaseEncoding'), PDFName);
    return base ? base.asString().replace(/^\//, '') : null;
  }
  return null;
}

/**
 * Whether the encoding of a font names other glyphs than its font does.
 *
 * The codes of such a font lead to glyphs the widths of the file do not
 * describe, so the walker cannot say where they stand.
 */
function hasDifferences(font: PDFDict): boolean {
  const resolved = resolveOf(font, PDFName.of('Encoding'));
  return resolved instanceof PDFDict && resolved.has(PDFName.of('Differences'));
}

/**
 * An entry of a dict, looked through the reference it may stand at.
 */
function resolveOf(font: PDFDict, key: PDFName): PDFObject | undefined {
  const entry = font.get(key);
  if (!entry) return undefined;
  return entry instanceof PDFRef ? font.context.lookup(entry) : entry;
}

/** The widest width of a table, in thousandths of an em. */
function widestOf(widths: readonly number[]): number {
  let widest = 0;
  for (const width of widths) {
    if (width > widest) widest = width;
  }
  return widest > 0 ? widest : ESTIMATED_UNKNOWN;
}

/**
 * The widths of a composite font, read through its CMap and its /W array.
 *
 * The /Encoding names the CMap the walker cuts strings with; the
 * DescendantFonts array holds the CID font that carries the widths. A Type
 * 0 font the walker cannot follow - a named CMap it does not carry, a
 * descendant it does not measure, vertical writing - is refused: the
 * refusal turns the page into its picture. A CID the /W array does not
 * name is measured with the /DW of the font. A width below zero - in the
 * /W array or in the /DW - is refused the same way.
 */
function type0Widths(context: PDFContext, font: PDFDict): FontWidths | null {
  const encoding = resolveOf(font, PDFName.of('Encoding'));
  if (!encoding) throw new ContentStreamError('a Type 0 font stands without an Encoding');
  const map = readCMap(context, encoding);
  if (map.wmode === 1) return null;
  const descendants = resolveOf(font, PDFName.of('DescendantFonts'));
  if (!(descendants instanceof PDFArray) || descendants.size() === 0) return null;
  const entry = descendants.get(0);
  const descendant = entry instanceof PDFRef ? context.lookup(entry) : entry;
  if (!(descendant instanceof PDFDict)) return null;
  const subtype = descendant.lookupMaybe(PDFName.of('Subtype'), PDFName)?.asString();
  if (subtype !== '/CIDFontType0' && subtype !== '/CIDFontType2') return null;
  const wArray = descendant.lookupMaybe(PDFName.of('W'), PDFArray);
  const widths = wArray ? readWidths(context, wArray) : new Map<number, number>();
  const defaultWidth = descendant.lookupMaybe(PDFName.of('DW'), PDFNumber)?.asNumber() ?? 1000;
  if (defaultWidth < 0) throw new ContentStreamError('the /DW of a font is below zero');
  return {
    widths: null,
    firstChar: 0,
    unknown: 0,
    tail: MEASURED_TAIL,
    composite: { map, widths, defaultWidth },
  };
}

/**
 * The codes whose glyphs an encoding renames through /Differences.
 *
 * A renaming stands beside a font whose widths the file names in a
 * /Widths array or in the metrics of a standard font; the renamed codes are
 * measured with the widest glyph of the font, so the band is never shorter
 * than the run really is. Null when the font renames no glyphs.
 */
function differenceCodes(font: PDFDict): ReadonlySet<number> | null {
  const resolved = resolveOf(font, PDFName.of('Encoding'));
  if (!(resolved instanceof PDFDict) || !resolved.has(PDFName.of('Differences'))) return null;
  const array = resolved.lookupMaybe(PDFName.of('Differences'), PDFArray);
  if (!array) return null;
  const codes = new Set<number>();
  let code = 0;
  for (let index = 0; index < array.size(); index += 1) {
    const entry = array.get(index);
    const value = entry instanceof PDFRef ? font.context.lookup(entry) : entry;
    if (value instanceof PDFNumber) {
      code = value.asNumber();
      continue;
    }
    if (value instanceof PDFName) {
      if (code >= 0 && code <= 0xff) codes.add(code);
      code += 1;
    }
  }
  return codes;
}
