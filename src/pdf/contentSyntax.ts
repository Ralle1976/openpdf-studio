/**
 * The syntax of a content stream.
 *
 * A content stream is a sequence of operands and operators: numbers, strings,
 * names, arrays and dictionaries, each of them written in its own way. This
 * module reads one such piece after another out of the bytes of a stream.
 *
 * The reader refuses what it cannot walk: a structure it does not know, a
 * nesting deeper than it counts. A refusal is safe — the caller falls back to
 * the picture of the page — while a guess could leave text standing under a
 * black box.
 */

/** Thrown for a stream this reader refuses to walk. */
export class ContentStreamError extends Error {}

/** One piece of a content stream. */
export interface Token {
  kind: 'number' | 'string' | 'name' | 'array' | 'dict' | 'keyword';
  /** Where the piece begins, in bytes of the stream. */
  start: number;
  /** Where it ends. */
  end: number;
  /** The value of a number. */
  number?: number;
  /** The bytes of a string, with its escapes resolved. */
  bytes?: Uint8Array;
  /** The name of a name, with its `#xx` escapes resolved. */
  name?: string;
  /** The items of an array. */
  items?: Token[];
}

/** How much a reader walks through before it refuses. */
export interface ReadLimits {
  maxTokens: number;
  maxDepth: number;
}

/** The bounds of the usual reader: no real page comes near them. */
export const DEFAULT_LIMITS: ReadLimits = { maxTokens: 200_000, maxDepth: 32 };

const WHITESPACE = new Set([0, 9, 10, 12, 13, 32]);
const DELIMITER = new Set([40, 41, 60, 62, 91, 93, 123, 125, 47, 37]);

export function isWhitespace(byte: number): boolean {
  return WHITESPACE.has(byte);
}

export function isDelimiter(byte: number): boolean {
  return DELIMITER.has(byte);
}

export function isRegular(byte: number): boolean {
  return !isWhitespace(byte) && !isDelimiter(byte);
}

export function isDigit(byte: number): boolean {
  return byte >= 48 && byte <= 57;
}

export function isHexDigit(byte: number): boolean {
  return (
    (byte >= 48 && byte <= 57) || (byte >= 65 && byte <= 70) || (byte >= 97 && byte <= 102)
  );
}

export function hexValue(byte: number): number {
  return byte <= 57 ? byte - 48 : ((byte & 0xdf) - 65 + 10);
}

/**
 * Skips whitespace and comments, and returns the next place that matters.
 */
export function skipInsignificant(bytes: Uint8Array, from: number): number {
  let at = from;
  while (at < bytes.length) {
    const byte = bytes[at]!;
    if (isWhitespace(byte)) {
      at += 1;
    } else if (byte === 37) {
      at = skipComment(bytes, at);
    } else {
      break;
    }
  }
  return at;
}

export function skipComment(bytes: Uint8Array, from: number): number {
  let at = from + 1;
  while (at < bytes.length && bytes[at] !== 10 && bytes[at] !== 13) at += 1;
  return at;
}

export function readNumber(bytes: Uint8Array, from: number): Token {
  let at = from;
  while (at < bytes.length && isRegular(bytes[at]!)) at += 1;
  const text = new TextDecoder('latin1').decode(bytes.subarray(from, at));
  const value = Number.parseFloat(text);
  if (Number.isNaN(value)) {
    throw new ContentStreamError(`"${text}" is not a number the reader knows`);
  }
  return { kind: 'number', start: from, end: at, number: value };
}

/**
 * A literal string: its balanced parentheses and its escapes.
 */
export function readLiteralString(bytes: Uint8Array, from: number): Token {
  let at = from + 1;
  let nesting = 1;
  const out: number[] = [];
  while (true) {
    if (at >= bytes.length) {
      throw new ContentStreamError('a string runs past the end of the stream');
    }
    const byte = bytes[at]!;
    if (byte === 40) {
      nesting += 1;
      out.push(byte);
      at += 1;
    } else if (byte === 41) {
      nesting -= 1;
      if (nesting === 0) {
        return { kind: 'string', start: from, end: at + 1, bytes: Uint8Array.from(out) };
      }
      out.push(byte);
      at += 1;
    } else if (byte === 92) {
      at = readEscape(bytes, at + 1, out);
    } else if (byte === 13) {
      // A bare carriage return, alone or before a line feed, reads as a line feed.
      out.push(10);
      at += bytes[at + 1] === 10 ? 2 : 1;
    } else {
      out.push(byte);
      at += 1;
    }
  }
}

/** The escapes of a literal string, written into `out`; returns the next place. */
function readEscape(bytes: Uint8Array, at: number, out: number[]): number {
  if (at >= bytes.length) {
    throw new ContentStreamError('a string ends on an unfinished escape');
  }
  const byte = bytes[at]!;
  const escapes: Record<number, number> = { 110: 10, 114: 13, 116: 9, 98: 8, 102: 12 };
  if (byte in escapes) {
    out.push(escapes[byte]!);
    return at + 1;
  }
  if (byte === 40 || byte === 41 || byte === 92) {
    out.push(byte);
    return at + 1;
  }
  // An octal code names one byte, in one to three digits.
  if (isDigit(byte) && byte <= 55) {
    let value = byte - 48;
    let end = at + 1;
    for (let place = 0; place < 2 && end < bytes.length && isDigit(bytes[end]!) && bytes[end]! <= 55; place += 1) {
      value = value * 8 + (bytes[end]! - 48);
      end += 1;
    }
    out.push(value & 0xff);
    return end;
  }
  if (byte === 10 || byte === 13) {
    // A line break after the backslash folds the string over the line.
    return bytes[byte === 13 ? at + 1 : at] === 10 ? at + 2 : at + 1;
  }
  out.push(byte);
  return at + 1;
}

export function readHexString(bytes: Uint8Array, from: number): Token {
  let at = from + 1;
  const digits: number[] = [];
  while (true) {
    if (at >= bytes.length) {
      throw new ContentStreamError('a hex string runs past the end of the stream');
    }
    const byte = bytes[at]!;
    if (byte === 62) {
      // A string with an odd number of digits ends in a zero nibble.
      if (digits.length % 2 === 1) digits.push(0);
      const out = new Uint8Array(digits.length / 2);
      for (let index = 0; index < out.length; index += 1) {
        out[index] = (hexValue(digits[index * 2]!) << 4) | hexValue(digits[index * 2 + 1]!);
      }
      return { kind: 'string', start: from, end: at + 1, bytes: out };
    }
    if (isHexDigit(byte)) {
      digits.push(byte);
    } else if (!isWhitespace(byte)) {
      throw new ContentStreamError(`a hex string holds a digit it cannot read at byte ${at}`);
    }
    at += 1;
  }
}

export function readName(bytes: Uint8Array, from: number): Token {
  let at = from + 1;
  const out: number[] = [];
  while (at < bytes.length && isRegular(bytes[at]!)) {
    const byte = bytes[at]!;
    if (byte === 35 && at + 2 < bytes.length && isHexDigit(bytes[at + 1]!) && isHexDigit(bytes[at + 2]!)) {
      // A `#xx` code names one byte by its hexadecimal value.
      out.push((hexValue(bytes[at + 1]!) << 4) | hexValue(bytes[at + 2]!));
      at += 3;
    } else {
      out.push(byte);
      at += 1;
    }
  }
  return {
    kind: 'name',
    start: from,
    end: at,
    name: new TextDecoder('latin1').decode(Uint8Array.from(out)),
  };
}

export function readKeyword(bytes: Uint8Array, from: number): Token {
  let at = from;
  while (at < bytes.length && isRegular(bytes[at]!)) at += 1;
  return {
    kind: 'keyword',
    start: from,
    end: at,
    name: new TextDecoder('latin1').decode(bytes.subarray(from, at)),
  };
}

export function readArray(bytes: Uint8Array, from: number, depth: number, limits: ReadLimits): Token {
  if (depth > limits.maxDepth) {
    throw new ContentStreamError('an array nests deeper than the reader follows');
  }
  let at = skipInsignificant(bytes, from + 1);
  const items: Token[] = [];
  while (true) {
    if (at >= bytes.length) {
      throw new ContentStreamError('an array runs past the end of the stream');
    }
    if (bytes[at] === 93) {
      return { kind: 'array', start: from, end: at + 1, items };
    }
    const item = readValue(bytes, at, depth + 1, limits);
    if (item.kind === 'keyword' && item.name === ']') {
      return { kind: 'array', start: from, end: item.end, items };
    }
    items.push(item);
    at = skipInsignificant(bytes, item.end);
  }
}

/**
 * One piece of a stream, read where the reader does not know what to expect.
 *
 * An array and a dictionary are read as far as their end, because the reader
 * walks past them; a string, a name and a number are read as themselves.
 */
export function readValue(bytes: Uint8Array, from: number, depth: number, limits: ReadLimits): Token {
  const byte = bytes[from]!;
  if (byte === 93) {
    return { kind: 'keyword', start: from, end: from + 1, name: ']' };
  }
  if (byte === 91) {
    return readArray(bytes, from, depth, limits);
  }
  if (byte === 60) {
    if (bytes[from + 1] === 60) {
      const token = readDelimited(bytes, from, depth, limits, 60, 62);
      token.kind = 'dict';
      return token;
    }
    return readHexString(bytes, from);
  }
  if (isDigit(byte) || byte === 43 || byte === 45 || byte === 46) {
    return readNumber(bytes, from);
  }
  if (byte === 40) {
    return readLiteralString(bytes, from);
  }
  if (byte === 47) {
    return readName(bytes, from);
  }
  if (isDelimiter(byte)) {
    throw new ContentStreamError(`a stray delimiter stands at byte ${from}`);
  }
  return readKeyword(bytes, from);
}

/**
 * A dictionary, read only to find where it ends: the redaction never looks
 * inside one, it walks past it.
 */
export function readDelimited(
  bytes: Uint8Array,
  from: number,
  depth: number,
  limits: ReadLimits,
  open: number,
  close: number,
): Token {
  if (depth > limits.maxDepth) {
    throw new ContentStreamError('a dictionary nests deeper than the reader follows');
  }
  let at = from + 2;
  while (true) {
    if (at >= bytes.length) {
      throw new ContentStreamError('a dictionary runs past the end of the stream');
    }
    const byte = bytes[at]!;
    if (byte === close && bytes[at + 1] === close) {
      return { kind: 'dict', start: from, end: at + 2 };
    }
    if (byte === open && bytes[at + 1] === open) {
      const inner = readDelimited(bytes, at, depth + 1, limits, open, close);
      at = inner.end;
    } else if (byte === 40) {
      const string = readLiteralString(bytes, at);
      at = string.end;
    } else if (byte === 60 && bytes[at + 1] !== 60) {
      const string = readHexString(bytes, at);
      at = string.end;
    } else {
      at += 1;
    }
  }
}
