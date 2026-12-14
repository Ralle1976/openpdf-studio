/**
 * Reading a content stream into its operators.
 *
 * The redaction has to know where every text run of a page stands, and that
 * means reading the page's content stream: operands and operators, strings and
 * names, one piece after another. This module turns the bytes of one stream
 * into the sequence of operators it holds.
 *
 * The reader refuses what it cannot walk: a structure it does not know, an
 * inline image whose length it cannot tell, a nesting deeper than it counts.
 * A refusal is safe — the caller falls back to the picture of the page — while
 * a guess could leave text standing under a black box.
 */
import {
  ContentStreamError,
  DEFAULT_LIMITS,
  isDelimiter,
  isDigit,
  readArray,
  readDelimited,
  readHexString,
  readKeyword,
  readLiteralString,
  readName,
  readNumber,
  readValue,
  skipComment,
  skipInsignificant,
} from './contentSyntax';
import type { ReadLimits, Token } from './contentSyntax';

/** One operator of a content stream, with the operands written before it. */
export interface Operator {
  name: string;
  operands: Token[];
  /** The byte after the word of the operator: where a cut may write up to. */
  end: number;
}

/**
 * The operators of one content stream, in the order they are written.
 *
 * An inline image is returned as a single `BI` operator: its dict holds no
 * text, and the reader skips its bytes instead of reading them.
 */
export function readOperators(bytes: Uint8Array, limits: ReadLimits = DEFAULT_LIMITS): Operator[] {
  const operators: Operator[] = [];
  let operands: Token[] = [];
  let at = 0;
  let tokens = 0;
  let depth = 0;

  const nextToken = (): Token => {
    at = skipInsignificant(bytes, at);
    if (at >= bytes.length) {
      throw new ContentStreamError('the stream ends in the middle of a piece');
    }
    tokens += 1;
    if (tokens > limits.maxTokens) {
      throw new ContentStreamError('the stream holds more pieces than the reader walks through');
    }
    const byte = bytes[at]!;
    if (byte === 37) {
      // A comment explains the stream to a human and is not a piece at all.
      at = skipComment(bytes, at);
      return nextToken();
    }
    const piece = readPiece(bytes, at, depth, limits);
    at = piece.end;
    return piece;
  };

  while (true) {
    at = skipInsignificant(bytes, at);
    if (at >= bytes.length) break;
    const token = nextToken();
    if (token.kind !== 'keyword') {
      operands.push(token);
      continue;
    }
    if (token.name === 'BI') {
      // An inline image: read its dict, skip its bytes, and treat the whole
      // image as one operator that draws no text.
      at = skipInlineImage(bytes, token.end);
      operators.push({ name: 'BI', operands: [], end: at });
      operands = [];
      continue;
    }
    operators.push({ name: token.name ?? '', operands, end: token.end });
    operands = [];
  }
  return operators;
}

/**
 * One piece of a stream, read by its first byte.
 */
function readPiece(bytes: Uint8Array, at: number, depth: number, limits: ReadLimits): Token {
  const byte = bytes[at]!;
  if (isDigit(byte) || byte === 43 || byte === 45 || byte === 46) {
    return readNumber(bytes, at);
  }
  if (byte === 40) {
    return readLiteralString(bytes, at);
  }
  if (byte === 60) {
    if (bytes[at + 1] === 60) {
      const token = readDelimited(bytes, at, depth + 1, limits, 60, 62);
      token.kind = 'dict';
      return token;
    }
    return readHexString(bytes, at);
  }
  if (byte === 91) {
    return readArray(bytes, at, depth + 1, limits);
  }
  if (byte === 47) {
    return readName(bytes, at);
  }
  if (isDelimiter(byte)) {
    throw new ContentStreamError(`a stray delimiter stands at byte ${at}`);
  }
  return readKeyword(bytes, at);
}

/**
 * An inline image, skipped over rather than read.
 *
 * The `BI` piece has been read; the dict follows, then `ID`, then the bytes
 * of the image, then `EI`. The length of those bytes is told by the dict; a
 * dict that does not tell it is a stream the reader refuses.
 */
function skipInlineImage(bytes: Uint8Array, after: number): number {
  let at = skipInsignificant(bytes, after);
  let length: number | null = null;
  let filtered = false;

  while (true) {
    if (at >= bytes.length) {
      throw new ContentStreamError('an inline image runs past the end of the stream');
    }
    if (bytes[at] === 47) {
      const name = readName(bytes, at);
      at = skipInsignificant(bytes, name.end);
      const value = readValue(bytes, at, 0, DEFAULT_LIMITS);
      at = skipInsignificant(bytes, value.end);
      const key = name.name ?? '';
      if (key === 'Length' || key === 'L') {
        length = value.kind === 'number' ? Math.trunc(value.number ?? 0) : null;
      } else if (key === 'Filter' || key === 'F') {
        filtered = true;
      }
      continue;
    }
    if (bytes[at] === 40 || bytes[at] === 60 || bytes[at] === 91) {
      const value = readValue(bytes, at, 0, DEFAULT_LIMITS);
      at = skipInsignificant(bytes, value.end);
      continue;
    }
    if (isDigit(bytes[at]!) || bytes[at] === 43 || bytes[at] === 45 || bytes[at] === 46) {
      const value = readNumber(bytes, at);
      at = skipInsignificant(bytes, value.end);
      continue;
    }
    const keyword = readKeyword(bytes, at);
    if (keyword.name === 'ID') {
      at = keyword.end;
      break;
    }
    throw new ContentStreamError(`an inline image dict holds the word "${keyword.name}"`);
  }

  if (filtered && length === null) {
    throw new ContentStreamError('an inline image is filtered and does not say its length');
  }
  if (length === null || length < 0 || at + length > bytes.length) {
    throw new ContentStreamError('an inline image does not say how long its bytes are');
  }
  // The data of the image begins after the one space that follows `ID`, and
  // `EI` follows the data.
  const data = at + 1;
  return Math.min(data + length, bytes.length);
}
