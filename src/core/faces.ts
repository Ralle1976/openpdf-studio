/**
 * The faces the workbench draws its ink with (§2.6).
 *
 * The ink of the workbench reaches past the Latin encodings of the standard
 * fonts: a stamp in Arabic, a watermark in Chinese, a signature in Cyrillic.
 * Every alphabet the workbench promises has a face of its own, and the face of
 * an alphabet carries the signs of that alphabet.
 *
 * This module is the rule and knows nothing of fonts: it says which alphabet
 * a sign belongs to and which weight an alphabet carries, so that the gate and
 * the drawing ask the same question and cannot drift apart. The bytes of the
 * faces and the embedding of them belong to the export (`pdf/unicodeFont`).
 */

/** The alphabets the carried faces stand for. */
export type FaceFamily = 'latin' | 'arabic' | 'chinese';

/** The weights a face can carry. */
export type FaceWeight = 'regular' | 'bold' | 'oblique';

/** The blocks of the Arabic alphabet. */
const ARABIC_BLOCKS: readonly (readonly [number, number])[] = [
  [0x0600, 0x06ff], // Arabic
  [0x0750, 0x077f], // Arabic Supplement
  [0x08a0, 0x08ff], // Arabic Extended-A
  [0xfb50, 0xfdff], // Arabic Presentation Forms-A
  [0xfe70, 0xfeff], // Arabic Presentation Forms-B
];

/**
 * The blocks of the Chinese alphabet.
 *
 * The kana and the hangul lie in these blocks as well: the face of the
 * Chinese alphabet carries neither of them today, so a sign of them refuses
 * the export with its name — the promise of the wall names the hanzi, not
 * every sign of the block.
 */
const CHINESE_BLOCKS: readonly (readonly [number, number])[] = [
  [0x2e80, 0x2eff], // CJK Radicals Supplement
  [0x3000, 0x303f], // CJK Symbols and Punctuation
  [0x3040, 0x30ff], // Hiragana and Katakana
  [0x3100, 0x312f], // Bopomofo
  [0x3130, 0x318f], // Hangul Compatibility Jamo
  [0x31f0, 0x31ff], // Katakana Phonetic Extensions
  [0x3400, 0x4dbf], // CJK Unified Ideographs Extension A
  [0x4e00, 0x9fff], // CJK Unified Ideographs
  [0xa000, 0xa4cf], // Yi Syllables
  [0xac00, 0xd7af], // Hangul Syllables
  [0xf900, 0xfaff], // CJK Compatibility Ideographs
  [0xff00, 0xffef], // Halfwidth and Fullwidth Forms
];

/**
 * The alphabet a sign belongs to.
 *
 * The question is asked of the sign alone, so the gate and the drawing cannot
 * disagree about where a sign lives. A sign of no alphabet of the promise
 * belongs to the Latin one: the standard fonts of the format carry the Latin
 * alphabet and their marks, and a sign of an alphabet no face carries refuses
 * the export further down.
 */
export function familyOf(codePoint: number): FaceFamily {
  if (inBlocks(codePoint, ARABIC_BLOCKS)) return 'arabic';
  if (inBlocks(codePoint, CHINESE_BLOCKS)) return 'chinese';
  return 'latin';
}

/**
 * The weights each alphabet carries.
 *
 * The Latin alphabet carries a regular face, a bold face and an oblique one;
 * the Arabic and the Chinese carry the regular face alone.
 */
const FAMILY_WEIGHTS: Record<FaceFamily, readonly FaceWeight[]> = {
  latin: ['regular', 'bold', 'oblique'],
  arabic: ['regular'],
  chinese: ['regular'],
};

/**
 * The weight an alphabet draws a layer of the asked weight with.
 *
 * An alphabet that carries one face draws with it: the weight yields to the
 * word, never the word to a hole.
 */
export function weightFor(family: FaceFamily, weight: FaceWeight): FaceWeight {
  return FAMILY_WEIGHTS[family].includes(weight) ? weight : 'regular';
}

/**
 * The alphabets whose letters join their neighbours: no face draws such a
 * letter sign by sign, so the line is shaped first (`pdf/shaped`).
 */
export function joinsLetters(family: FaceFamily): boolean {
  return family === 'arabic';
}

/**
 * The signs that steer the ink and are never drawn — the zero-width joiner
 * and non-joiner and the marks of direction — so no face has to carry them.
 */
export function steersInk(codePoint: number): boolean {
  return codePoint >= 0x200c && codePoint <= 0x200f;
}

/**
 * Whether a block of signs lies in one of the blocks of an alphabet.
 */
function inBlocks(codePoint: number, blocks: readonly (readonly [number, number])[]): boolean {
  return blocks.some(([from, to]) => codePoint >= from && codePoint <= to);
}
