/**
 * The spans a cut replaces in a content stream, and what stands in their place.
 *
 * A string under a box leaves the stream, and two things go with it or stay
 * behind it. The text matrix has to move on by the advance the string had: a
 * run that is pulled back under the box is lost to the eye as surely as the
 * one the box was drawn for. And the alternate text a marked-content section
 * names is the word its glyphs stand for: it goes with them (C6, AT-P2-B12).
 *
 * The advance is written as a kerning: a number of a `TJ` array moves the text
 * matrix by the thousandth of the font size, scaled like a glyph (ISO 32000-1,
 * 9.4.4), and leaves the line matrix alone - a `Tm` would move both, and the
 * lines after it would stand wrong.
 */
import type { Operator } from './contentStream';
import type { Token } from './contentSyntax';
import type { BlankSpan } from './redactPatch';
import type { TextState } from './redactGlyphs';

/** The largest kerning that is still written as a plain number. */
const LARGEST_KERNING = 1e15;

/**
 * The kerning that moves the text matrix on by `moved`. Null when the advance
 * has no number the format can write.
 */
export function kerning(moved: number, text: TextState): string | null {
  const kern = (-moved * 1000) / (text.size * (text.hScale / 100));
  if (!Number.isFinite(kern) || Math.abs(kern) >= LARGEST_KERNING) return null;
  return String(Number(kern.toFixed(4)));
}

/**
 * The span that takes a string of a text-showing operator out of the stream.
 *
 * The new line and the spacings an operator of its own set stay, as the
 * operators they stand for. Null when the walker cannot write the advance.
 */
export function cutSpan(op: Operator, bytes: Uint8Array, text: TextState, moved: number): BlankSpan | null {
  const kern = kerning(moved, text);
  const plain = unspaced(text);
  const first = op.operands[0];
  if (kern === null || plain === null || !first) return null;
  const move = `${plain.before}[${kern}] TJ${plain.after}`;
  if (op.name !== '"') {
    return { start: first.start, end: op.end, put: `${op.name === "'" ? 'T* ' : ''}${move}` };
  }
  // `"` sets a word and a character spacing before it begins its line.
  const numbers = op.operands.filter((token) => token.kind === 'number');
  const word = numbers[0];
  const char = numbers[1];
  if (!word || !char) return null;
  return {
    start: first.start,
    end: op.end,
    put: `${piece(bytes, word)} Tw ${piece(bytes, char)} Tc T* ${move}`,
  };
}

/**
 * The spans that take strings of a `TJ` array out of the stream: `cuts` names
 * the kerning of every string that goes. Null when the walker cannot write it.
 */
export function arraySpans(
  op: Operator,
  bytes: Uint8Array,
  cuts: ReadonlyMap<Token, string>,
  text: TextState,
): BlankSpan[] | null {
  if (text.charSpacing === 0) {
    return [...cuts].map(([item, kern]) => ({ start: item.start, end: item.end, put: kern }));
  }
  const plain = unspaced(text);
  const first = op.operands[0];
  if (plain === null || !first) return null;
  // The array is written as parts: a string with the numbers right after it
  // is one part, and a number that stands alone is another.
  const parts: { lone: boolean; pieces: string[] }[] = [];
  let afterString = false;
  for (const item of op.operands.at(-1)?.items ?? []) {
    const kern = cuts.get(item);
    // A string that has no bytes shows no glyph a number could follow.
    const string = kern === undefined && item.kind === 'string' && (item.bytes?.length ?? 0) > 0;
    if (string) parts.push({ lone: false, pieces: [] });
    else if (!afterString && (parts.length === 0 || !parts.at(-1)!.lone)) {
      parts.push({ lone: true, pieces: [] });
    }
    parts.at(-1)!.pieces.push(kern ?? piece(bytes, item));
    afterString = string;
  }
  const operators = parts.map((part) =>
    part.lone
      ? `${plain.before}[${part.pieces.join(' ')}] TJ${plain.after}`
      : `[${part.pieces.join(' ')}] TJ`,
  );
  return [{ start: first.start, end: op.end, put: operators.join(' ') }];
}

/**
 * The operators that take the character spacing away from a lone kerning and
 * give it back after.
 *
 * The text layer of pdf.js moves the text matrix of a lone number by the
 * character spacing as well, as if it had shown a glyph; the page is drawn
 * right either way. Null when the spacing has no number the format writes.
 */
function unspaced(text: TextState): { before: string; after: string } | null {
  if (text.charSpacing === 0) return { before: '', after: '' };
  const value = String(text.charSpacing);
  // An exponent is no number of the format.
  if (/e/i.test(value)) return null;
  return { before: '0 Tc ', after: ` ${value} Tc` };
}

/** The bytes of one token as the stream wrote them. */
function piece(bytes: Uint8Array, token: Token): string {
  return new TextDecoder('latin1').decode(bytes.subarray(token.start, token.end));
}

/**
 * The alternate text a marked-content section carries, as the span of its
 * bytes in the stream.
 *
 * The properties of a /Span name with /ActualText what its glyphs show when
 * the glyphs themselves are not the word. The glyphs of the section are cut;
 * the words the properties name would stay in the file, so the span goes with
 * them. The text stands as a literal string or as a hexadecimal one. Null
 * when the section names none.
 */
export function actualTextSpan(
  bytes: Uint8Array,
  dict: { start: number; end: number },
): BlankSpan | null {
  // The dict is read as bytes, one byte to one character: a place in the text
  // is a place in the stream.
  const text = new TextDecoder('latin1').decode(bytes.subarray(dict.start, dict.end));
  const at = text.search(/\/ActualText(?=[\s()<>[\]{}/%]|$)/);
  if (at < 0) return null;
  let index = at + '/ActualText'.length;
  while (index < text.length && /\s/.test(text[index]!)) index += 1;
  const end =
    text[index] === '(' ? literalEnd(text, index) : text[index] === '<' ? hexEnd(text, index) : -1;
  if (end < 0) return null;
  return { start: dict.start + index, end: dict.start + end };
}

/**
 * The byte after a literal string, which carries nested parentheses and
 * escapes; -1 when the string does not close.
 */
function literalEnd(text: string, from: number): number {
  let depth = 0;
  for (let at = from; at < text.length; at += 1) {
    const char = text[at]!;
    if (char === '\\') {
      at += 1;
      continue;
    }
    if (char === '(') depth += 1;
    if (char === ')') {
      depth -= 1;
      if (depth === 0) return at + 1;
    }
  }
  return -1;
}

/** The byte after a hexadecimal string; -1 when none opens at this place. */
function hexEnd(text: string, from: number): number {
  // Two angle brackets open a dictionary, not a string.
  if (text[from + 1] === '<') return -1;
  const close = text.indexOf('>', from);
  return close < 0 ? -1 : close + 1;
}
