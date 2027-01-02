/**
 * Reading the words of a CMap stream.
 *
 * The stream of an embedded CMap is PostScript around the mappings of the
 * font: its bytes are decoded under a cap, cut into tokens the way a content
 * stream is cut, and read into codespaces and CID mappings. A stream the
 * reader cannot walk to its end is refused by name, and never read forever:
 * a refusal the walk turns into the picture of the page.
 */
import { PDFName, PDFRawStream, PDFRef, PDFStream } from '@cantoo/pdf-lib';
import type { PDFContext, PDFObject } from '@cantoo/pdf-lib';

import { decodeRawStreamBounded, StreamLimitError } from './boundedStream';
import {
  ContentStreamError,
  DEFAULT_LIMITS,
  readHexString,
  readKeyword,
  readLiteralString,
  readName,
  readNumber,
  skipInsignificant,
} from './contentSyntax';
import type { Token } from './contentSyntax';
import type { CMap, Codespace } from './cmap';

/**
 * The most bytes a CMap is read for, decoded. A CMap that names every code
 * of the format one by one takes about a megabyte; the largest collections
 * of the format stay far below the cap.
 */
const MAX_CMAP_BYTES = 4 * 1024 * 1024;

/** What the tokens of one CMap stream describe. */
export interface CollectedCMap {
  map: CMap;
  /** Whether the stream names its writing mode itself. */
  wmodeDefined: boolean;
}

/** An entry of a dict or an array, read through the reference it may stand at. */
export function resolveOf(context: PDFContext, object: PDFObject): PDFObject {
  return object instanceof PDFRef ? context.lookup(object) ?? object : object;
}

/** Reads the words of one CMap stream into its codespaces and its mappings. */
export function collectCMap(bytes: Uint8Array): CollectedCMap {
  const spaces: Codespace[] = [];
  const ranges: CMap['ranges'] = [];
  const chars = new Map<number, number>();
  let identity = false;
  let wmode: 0 | 1 = 0;
  let wmodeDefined = false;
  const tokens = tokenize(bytes);
  let at = 0;
  while (at < tokens.length) {
    const token = tokens[at]!;
    const word = token.kind === 'keyword' ? token.name : undefined;
    if (word === 'begincodespacerange') {
      at = readBlock(tokens, at + 1, 'endcodespacerange', 2, (line) => {
        const [low, high] = line;
        if (low?.kind !== 'string' || high?.kind !== 'string') {
          throw new ContentStreamError('a codespace range is not two strings');
        }
        spaces.push({
          low: codeOfBytes(low.bytes!),
          high: codeOfBytes(high.bytes!),
          bytes: Math.max(low.bytes!.length, high.bytes!.length),
        });
      });
    } else if (word === 'begincidrange') {
      at = readBlock(tokens, at + 1, 'endcidrange', 3, (line) => {
        const [low, high, base] = line;
        if (low?.kind !== 'string' || high?.kind !== 'string' || base?.kind !== 'number') {
          throw new ContentStreamError('a CID range is not two strings and a number');
        }
        ranges.push({
          low: codeOfBytes(low.bytes!),
          high: codeOfBytes(high.bytes!),
          base: base.number ?? 0,
        });
      });
    } else if (word === 'begincidchar') {
      at = readBlock(tokens, at + 1, 'endcidchar', 2, (line) => {
        const [code, cid] = line;
        if (code?.kind !== 'string' || cid?.kind !== 'number') {
          throw new ContentStreamError('a CID character is not a string and a number');
        }
        chars.set(codeOfBytes(code.bytes!), cid.number ?? 0);
      });
    } else if (token.kind === 'name' && token.name === 'WMode' && tokens[at + 1]?.kind === 'number') {
      wmode = tokens[at + 1]!.number === 1 ? 1 : 0;
      wmodeDefined = true;
      at += 2;
    } else if (word === 'usecmap') {
      const named = tokens[at - 1];
      if (named?.kind !== 'name') {
        throw new ContentStreamError('a usecmap stands without the name of a CMap');
      }
      if (named.name === 'Identity-H') {
        identity = true;
      } else {
        throw new ContentStreamError(`the CMap /${named.name} is not carried by the walker`);
      }
      at += 1;
    } else {
      at += 1;
    }
  }
  const map: CMap = { spaces, ranges, chars, identity, wmode };
  return { map, wmodeDefined };
}

/**
 * The bytes of a CMap stream, decoded under a cap.
 *
 * A stream that names a file of its own (/F) is not read: its bytes are not
 * the ones the file carries in the open. A stream that decodes to more than
 * the cap, or that no filter of the reader decodes, is a CMap the walker
 * refuses: the walk turns the refusal into the picture of the page, where a
 * filter error would end the walk.
 */
export function bytesOf(stream: PDFStream): Uint8Array {
  if (stream.dict.has(PDFName.of('F'))) {
    throw new ContentStreamError('a CMap stream is read from a file of its own');
  }
  try {
    if (stream instanceof PDFRawStream) return decodeRawStreamBounded(stream, MAX_CMAP_BYTES);
    const bytes = stream.getContents();
    if (bytes.length > MAX_CMAP_BYTES) throw new StreamLimitError();
    return bytes;
  } catch (error) {
    if (error instanceof StreamLimitError) {
      throw new ContentStreamError('a CMap stream is longer than the reader decodes');
    }
    throw new ContentStreamError('a CMap stream is not decoded by the reader');
  }
}

/**
 * Walks the tokens of a `begin...`/`end...` block and hands each line of it
 * to the reader; returns the place after the block.
 *
 * A line is as many tokens as its entries take: two for a codespace or a
 * CID character, three for a CID range. The words `dup` and `def` of the
 * CMap dialect carry no entry of their own and are walked past, so a block
 * that writes them between its lines is read like one that writes none.
 */
function readBlock(
  tokens: Token[],
  from: number,
  end: string,
  arity: number,
  read: (line: Token[]) => void,
): number {
  let at = from;
  let line: Token[] = [];
  while (at < tokens.length) {
    const token = tokens[at]!;
    if (token.kind === 'keyword' && token.name === end) {
      if (line.length !== 0) {
        throw new ContentStreamError(`a line of a CMap block runs past its "${end}"`);
      }
      return at + 1;
    }
    at += 1;
    if (token.kind === 'keyword' && (token.name === 'dup' || token.name === 'def')) continue;
    line.push(token);
    if (line.length === arity) {
      read(line);
      line = [];
    }
  }
  throw new ContentStreamError(`a block of the CMap runs past its "${end}"`);
}

/** The bytes of a hex string of a CMap, read as one big-endian code. */
function codeOfBytes(bytes: Uint8Array): number {
  if (bytes.length < 1 || bytes.length > 4) {
    throw new ContentStreamError('a code of a CMap is longer than four bytes');
  }
  let code = 0;
  for (const byte of bytes) code = (code << 8) | byte;
  return code;
}

const isNumberStart = (byte: number): boolean =>
  (byte >= 48 && byte <= 57) || byte === 43 || byte === 45 || byte === 46;

/**
 * Reads the bytes of a CMap into tokens the way a content stream is read.
 *
 * A literal string stands in every honest CMap - the registry of its system
 * info among others - and is read as one token. A delimiter that ends a
 * token where it began is refused by its byte: a reader that stays on a byte
 * for good reads the stream forever. The number of tokens is capped the way
 * the content stream reader caps its own.
 */
function tokenize(bytes: Uint8Array): Token[] {
  const tokens: Token[] = [];
  let at = skipInsignificant(bytes, 0);
  while (at < bytes.length) {
    const byte = bytes[at]!;
    if (byte === 60 && bytes[at + 1] === 60) {
      // The brackets of a dictionary in a CMap carry nothing the walker
      // reads from its tokens; the names inside stand on their own.
      at = skipInsignificant(bytes, at + 2);
      continue;
    }
    if (byte === 62 && bytes[at + 1] === 62) {
      at = skipInsignificant(bytes, at + 2);
      continue;
    }
    const read = byte === 60 ? readHexString : byte === 40 ? readLiteralString : byte === 47 ? readName : null;
    if (read) {
      tokens.push(read(bytes, at));
    } else if (byte === 91 || byte === 93 || byte === 123 || byte === 125) {
      // The brackets of an array or a procedure carry entries on their own.
      at = skipInsignificant(bytes, at + 1);
      continue;
    } else if (isNumberStart(byte)) {
      tokens.push(readNumber(bytes, at));
    } else {
      tokens.push(readKeyword(bytes, at));
    }
    const end = tokens.at(-1)!.end;
    if (end <= at) {
      throw new ContentStreamError(`a stray delimiter stands at byte ${at} of the CMap`);
    }
    if (tokens.length > DEFAULT_LIMITS.maxTokens) {
      throw new ContentStreamError('the CMap holds more pieces than the reader walks through');
    }
    at = skipInsignificant(bytes, end);
  }
  return tokens;
}
