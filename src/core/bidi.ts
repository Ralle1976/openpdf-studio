/**
 * The order of the signs of a line.
 *
 * The Arabic alphabet reads from the right, and a line that mixes it with the
 * Latin alphabet or with numbers is read in both directions at once: a Latin
 * word inside an Arabic line still reads from the left, a number keeps the
 * order of its digits, and a bracket opens towards what it holds. The export
 * draws sign by sign and cannot ask a layout engine, so this module works the
 * order out the way a reader expects it: the direction of a line is the
 * direction of its first letter, the signs between two directions follow the
 * direction of the line, and a number stays as it was typed.
 *
 * The answer is a list of pieces in the order a reader sees them from the
 * left. A piece is drawn in its own direction from the pen it starts at, and
 * it keeps its signs in the order they were typed: the shaper has to see the
 * word as it was written.
 */
import { familyOf } from './faces';

/** The direction a line or a piece of ink is read in. */
export type Direction = 'ltr' | 'rtl';

/** A stretch of signs that is drawn in one direction. */
export interface InkPiece {
  display: Direction;
  signs: string;
}

/** A line of ink, ordered the way a reader sees it. */
export interface OrderedLine {
  base: Direction;
  pieces: InkPiece[];
}

/** What a sign does to the order of a line: a letter of either side, a number, or neither. */
type Class = 'L' | 'R' | 'num' | 'X';

/** The digits of the Arabic alphabet, beside the ones of the Latin alphabet. */
const ARABIC_DIGITS: readonly (readonly [number, number])[] = [
  [0x0660, 0x0669],
  [0x06f0, 0x06f9],
];

/** The signs that hold a number together: a decimal point, a thousands separator, a dash, a colon. */
const JOIN = new Set([0x2c, 0x3a, 0x2d, 0x2e, 0x2f, 0x60c]);

/** The signs that belong to a number they stand beside: a per cent sign, a currency sign. */
const SIGN = new Set([0x25, 0x2b, 0x2030, 0xb0, 0x24, 0x20ac, 0xa3, 0xa5]);

/** The signs that open towards the right when they are typed and towards the left when they are read from the right. */
const MIRROR = new Map<string, string>(
  Object.entries({
    '(': ')',
    ')': '(',
    '[': ']',
    ']': '[',
    '{': '}',
    '}': '{',
    '<': '>',
    '>': '<',
    '«': '»',
    '»': '«',
    '‹': '›',
    '›': '‹',
  }),
);

/**
 * The sign that opens towards the other side: what a mirror shows of a sign.
 * Taken twice, it gives the sign as it was typed.
 */
export function mirror(sign: string): string {
  return MIRROR.get(sign) ?? sign;
}

const LETTER = /\p{L}|\p{M}/u;

/**
 * The direction a line is read in: the direction of its first letter.
 *
 * A line without a letter — a number, a date, a mark — is read from the left.
 */
export function baseDirection(line: string): Direction {
  for (const sign of line) {
    const kind = classOf(sign.codePointAt(0)!);
    if (kind === 'R') return 'rtl';
    if (kind === 'L') return 'ltr';
  }
  return 'ltr';
}

/**
 * A line of ink, ordered the way a reader sees it.
 *
 * A bracket of a piece that is read from the right is exchanged for the one
 * that opens the same way.
 */
export function orderLine(line: string): OrderedLine {
  const codes = [...line].map((sign) => sign.codePointAt(0)!);
  const count = codes.length;
  const classes = codes.map(classOf);
  const base = baseDirection(line);

  // The side of every letter and every number. A number takes the side of the
  // line, unless the line reads from the left and the digits are the ones of
  // the Latin alphabet.
  const sides: (Direction | null)[] = [];
  let strong = classes.find((kind) => kind === 'L' || kind === 'R');
  for (let k = 0; k < count; k += 1) {
    const kind = classes[k]!;
    sides[k] =
      kind === 'num'
        ? isArabicDigit(codes[k]!) || strong !== 'L' ? 'rtl' : 'ltr'
        : kind === 'L'
          ? 'ltr'
          : kind === 'R'
            ? 'rtl'
            : null;
    if (kind === 'L' || kind === 'R') strong = kind;
  }

  // The signs of neither side — spaces, brackets, marks of every kind — take
  // the side of the signs around them when both have the same, and the side
  // of the line when they do not.
  for (let i = 0; i < count; ) {
    if (classes[i] !== 'X') {
      i += 1;
      continue;
    }
    let j = i;
    while (j < count && classes[j] === 'X') j += 1;
    const before = i > 0 ? sides[i - 1] : base;
    const after = j < count ? sides[j] : base;
    const side = before !== null && before !== undefined && before === after ? before : base;
    for (let k = i; k < j; k += 1) sides[k] = side;
    i = j;
  }

  const is = (k: number, kind: Class): boolean => k >= 0 && k < count && classes[k] === kind;
  const besideNumber = (k: number): boolean => is(k - 1, 'num') || is(k + 1, 'num');
  const inNumber = (k: number): boolean => {
    if (classes[k] === 'num') return true;
    if (classes[k] !== 'X') return false;
    const code = codes[k]!;
    if (JOIN.has(code)) return is(k - 1, 'num') && is(k + 1, 'num');
    return SIGN.has(code) && besideNumber(k);
  };
  const drawn = sides.map((side, k) => (side === 'rtl' && !inNumber(k) ? 'rtl' : 'ltr'));

  const runs: { start: number; end: number }[] = [];
  for (let i = 0; i < count; ) {
    let j = i + 1;
    while (j < count && sides[j] === sides[i]) j += 1;
    runs.push({ start: i, end: j });
    i = j;
  }

  // A line that reads from the right is gone through from its end.
  const pieces: InkPiece[] = [];
  for (const run of base === 'rtl' ? [...runs].reverse() : runs) {
    const inside: { start: number; end: number; display: Direction }[] = [];
    for (let k = run.start; k < run.end; ) {
      let j = k + 1;
      while (j < run.end && drawn[j] === drawn[k]) j += 1;
      inside.push({ start: k, end: j, display: drawn[k]! });
      k = j;
    }
    if (sides[run.start] === 'rtl') inside.reverse();
    for (const part of inside) {
      pieces.push({
        display: part.display,
        signs: codes
          .slice(part.start, part.end)
          .map((code) => {
            const sign = String.fromCodePoint(code);
            return part.display === 'rtl' ? mirror(sign) : sign;
          })
          .join(''),
      });
    }
  }
  return { base, pieces };
}

/** What a sign does to the order of a line. */
function classOf(code: number): Class {
  if (isArabicDigit(code) || (code >= 0x30 && code <= 0x39)) return 'num';
  if (familyOf(code) === 'arabic') return 'R';
  return LETTER.test(String.fromCodePoint(code)) ? 'L' : 'X';
}

function isArabicDigit(code: number): boolean {
  return ARABIC_DIGITS.some(([from, to]) => code >= from && code <= to);
}
