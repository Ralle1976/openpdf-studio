/**
 * The CMap of a composite font, and the widths of its CIDs.
 *
 * A Type 0 font draws its words with CIDs: the bytes of a string name a
 * glyph through the CMap the font names in /Encoding, and the width of the
 * glyph stands in the /W array of the descendant font. A walker that cannot
 * read both cannot say where the words of the page stand.
 *
 * This module reads the two forms of CMap a file can carry: the name
 * Identity-H, where the two bytes of a code are the CID themselves, and an
 * embedded CMap stream, which names its codespaces and the CID every code
 * stands for. A named CMap the file does not carry - the CJK collections of
 * the Adobe CMap set among them - is refused, as is vertical writing: a
 * width the walker cannot measure is a band it cannot draw, and a guessed
 * band can leave words standing under a black box.
 */
import {
  PDFArray,
  PDFDict,
  PDFName,
  PDFNumber,
  PDFRawStream,
  PDFRef,
  PDFStream,
  decodePDFRawStream,
} from '@cantoo/pdf-lib';
import type { PDFContext, PDFObject } from '@cantoo/pdf-lib';

import { ContentStreamError, readHexString, readKeyword, readName, readNumber, skipInsignificant } from './contentSyntax';
import type { Token } from './contentSyntax';

/** How deep the chain of a UseCMap is followed before the CMap is refused. */
const MAX_USE_CMAP_DEPTH = 5;

/** The highest CID the format names. */
const MAX_CID = 0xffff;

/** One codespace of a CMap: the codes it names, and how many bytes they take. */
export interface Codespace {
  /** The lowest code the space names. */
  low: number;
  /** The highest code it names. */
  high: number;
  /** The length of a code of this space, in bytes. */
  bytes: number;
}

/** One range of codes that stands for CIDs in a row. */
interface CidRange {
  low: number;
  high: number;
  /** The CID the first code of the range names. */
  base: number;
}

/**
 * The way a CMap cuts a string into codes, and names their CIDs.
 *
 * `identity` stands for a CMap whose codes are the CIDs themselves -
 * Identity-H. The spaces are kept longest first, so a string is cut into
 * codes the way the CMap reads them: the longest code a place can begin.
 */
export interface CMap {
  spaces: Codespace[];
  ranges: CidRange[];
  chars: ReadonlyMap<number, number>;
  /** Whether the codes are the CIDs themselves. */
  identity: boolean;
  /** 0 writes along the page, 1 writes down it. */
  wmode: 0 | 1;
}

/** The CMap of Identity-H: two bytes per code, and the code is the CID. */
export const IDENTITY_H: CMap = {
  spaces: [{ low: 0, high: 0xffff, bytes: 2 }],
  ranges: [],
  chars: new Map(),
  identity: true,
  wmode: 0,
};

/**
 * The codes a string holds, in the order the CMap reads them.
 *
 * A place no codespace of the CMap names is a byte run the walker cannot
 * place, and the walk refuses the page rather than measure a band around a
 * guess. The spaces are kept longest first, so a code is cut on the first
 * space that names it.
 */
export function* codesOf(bytes: Uint8Array, map: CMap): Generator<number> {
  let at = 0;
  while (at < bytes.length) {
    let matched = false;
    for (const space of map.spaces) {
      if (at + space.bytes > bytes.length) continue;
      let code = 0;
      for (let index = 0; index < space.bytes; index += 1) {
        code = (code << 8) | bytes[at + index]!;
      }
      if (code < space.low || code > space.high) continue;
      yield code;
      at += space.bytes;
      matched = true;
      break;
    }
    if (!matched) {
      throw new ContentStreamError(`the code at byte ${at} is in no codespace of the CMap`);
    }
  }
}

/**
 * The CID a code of the CMap names.
 *
 * A mapping the CMap carries itself stands before the one it inherits: an
 * embedded CMap over Identity-H names its own codes and takes the identity
 * for the rest. A code neither the mappings nor the identity names is the
 * CID 0, the way readers of the format take it.
 */
export function cidOf(map: CMap, code: number): number {
  for (const range of map.ranges) {
    if (code >= range.low && code <= range.high) return range.base + (code - range.low);
  }
  const char = map.chars.get(code);
  if (char !== undefined) return char;
  return map.identity ? code : 0;
}

/**
 * Reads the CMap a Type 0 font names in its /Encoding.
 *
 * A name is honoured only for Identity-H: the other names stand for CMaps
 * the file does not carry, and the walker does not carry them either. A
 * stream is read for its codespaces, its CID ranges and characters, its
 * writing mode, and the CMap it inherits from through /UseCMap - named in
 * the body or in the dictionary of the stream.
 *
 * Throws a ContentStreamError for a CMap the walker refuses; the caller
 * turns a refusal into the picture of the page.
 */
export function readCMap(context: PDFContext, encoding: PDFObject, depth = 0): CMap {
  if (depth > MAX_USE_CMAP_DEPTH) {
    throw new ContentStreamError('the chain of UseCMap runs deeper than the walker follows');
  }
  if (encoding instanceof PDFName) {
    const named = encoding.asString();
    if (named === '/Identity-H') return IDENTITY_H;
    throw new ContentStreamError(`the CMap ${named} is not carried by the walker`);
  }
  if (!(encoding instanceof PDFStream)) {
    throw new ContentStreamError('the Encoding of a Type 0 font is neither a name nor a stream');
  }
  const own = collectCMap(tokenize(bytesOf(encoding)));
  const inherited = useCMapOf(encoding.dict);
  if (!inherited) return finish(own.map, null);
  const parent = readCMap(context, resolve(context, inherited), depth + 1);
  return finish(own.map, parent);
}

/**
 * Fills what a CMap does not carry itself from the one it inherits.
 *
 * What the stream carries, it carries instead of the parent; what it does
 * not, it takes from it. The spaces are kept longest first, so the cut of a
 * string stays the longest code a place can begin.
 */
function finish(own: CMap, parent: CMap | null): CMap {
  if (!parent) {
    own.spaces.sort((a, b) => b.bytes - a.bytes);
    if (own.spaces.length === 0 && !own.identity) {
      throw new ContentStreamError('a CMap stands without a codespace the walker can cut on');
    }
    if (!own.identity && own.ranges.length === 0 && own.chars.size === 0) {
      throw new ContentStreamError('a CMap maps no code to a CID');
    }
    return own;
  }
  const map: CMap = {
    spaces: own.spaces.length > 0 ? own.spaces : parent.spaces,
    ranges: own.ranges.length > 0 ? own.ranges : parent.ranges,
    chars: own.chars.size > 0 ? own.chars : parent.chars,
    identity: own.identity || parent.identity,
    wmode: own.wmode,
  };
  map.spaces.sort((a, b) => b.bytes - a.bytes);
  return map;
}

/** What the tokens of one CMap stream describe. */
interface CollectedCMap {
  map: CMap;
  /** Whether the stream names its writing mode itself. */
  wmodeDefined: boolean;
}

/** Reads the tokens of one CMap stream into its codespaces and its mappings. */
function collectCMap(tokens: Token[]): CollectedCMap {
  const spaces: Codespace[] = [];
  const ranges: CidRange[] = [];
  const chars = new Map<number, number>();
  let identity = false;
  let wmode: 0 | 1 = 0;
  let wmodeDefined = false;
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
 * The UseCMap a CMap stream names in its dictionary.
 *
 * The body of a CMap can name it too, with `usecmap`; the dictionary form
 * is read here. A CMap that carries none inherits nothing.
 */
function useCMapOf(dict: PDFDict): PDFObject | null {
  return dict.get(PDFName.of('UseCMap')) ?? null;
}

/**
 * The bytes of a CMap stream, decoded.
 *
 * A stream that names a file of its own (/F) is not read: its bytes are not
 * the ones the file carries in the open.
 */
function bytesOf(stream: PDFStream): Uint8Array {
  if (stream.dict.has(PDFName.of('F'))) {
    throw new ContentStreamError('a CMap stream is read from a file of its own');
  }
  if (stream instanceof PDFRawStream) {
    return decodePDFRawStream(stream).decode();
  }
  return stream.getContents();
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

/** Reads the bytes of a CMap into tokens the way a content stream is read. */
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
    const read = byte === 60 ? readHexString : byte === 47 ? readName : null;
    if (read) {
      tokens.push(read(bytes, at));
      at = skipInsignificant(bytes, tokens.at(-1)!.end);
      continue;
    }
    if (
      (byte >= 48 && byte <= 57) ||
      byte === 43 ||
      byte === 45 ||
      byte === 46
    ) {
      tokens.push(readNumber(bytes, at));
    } else if (byte === 91 || byte === 93 || byte === 123 || byte === 125) {
      // The brackets of an array or a procedure carry entries on their own.
      at = skipInsignificant(bytes, at + 1);
      continue;
    } else {
      tokens.push(readKeyword(bytes, at));
    }
    at = skipInsignificant(bytes, tokens.at(-1)!.end);
  }
  return tokens;
}

/**
 * The widths of the CIDs of a descendant font, read out of its /W array.
 *
 * The array carries its widths in two forms: a code and an array of widths
 * for the codes from there on, and two codes with one width for the codes
 * between them. A width the array does not name is a width the /DW of the
 * font takes; that default is the promise of the file, not a guess.
 *
 * Throws a ContentStreamError for a /W the walker cannot read, and for a
 * width below zero: a glyph that steps back moves the line away from where
 * the band of its run lies, and a box over it would leave it in the file.
 */
export function readWidths(context: PDFContext, array: PDFArray): Map<number, number> {
  const widths = new Map<number, number>();
  let at = 0;
  while (at < array.size()) {
    const first = resolve(context, array.get(at));
    if (!(first instanceof PDFNumber)) {
      throw new ContentStreamError('the /W array of a font starts with no code');
    }
    const code = first.asNumber();
    if (!Number.isInteger(code) || code < 0 || code > MAX_CID) {
      throw new ContentStreamError(`the /W array names the code ${code} no font has`);
    }
    const next = resolve(context, array.get(at + 1));
    if (next instanceof PDFArray) {
      for (let index = 0; index < next.size(); index += 1) {
        const width = next.lookupMaybe(index, PDFNumber)?.asNumber();
        if (width === undefined || !Number.isFinite(width)) {
          throw new ContentStreamError('the /W array carries a width that is no number');
        }
        if (width < 0) throw new ContentStreamError('the /W array carries a width below zero');
        widths.set(code + index, width);
      }
      at += 2;
      continue;
    }
    // The other form is two codes with one width for the codes between them:
    // the second code stands where the array would carry the widths of a run.
    const last = next;
    const width = resolve(context, array.get(at + 2));
    if (!(last instanceof PDFNumber) || !(width instanceof PDFNumber)) {
      throw new ContentStreamError('the /W array carries a range that is not two codes and a width');
    }
    const end = last.asNumber();
    if (!Number.isInteger(end) || end < code || end > MAX_CID) {
      throw new ContentStreamError(`the /W array carries a range that ends before it begins`);
    }
    if (width.asNumber() < 0) throw new ContentStreamError('the /W array carries a width below zero');
    for (let run = code; run <= end; run += 1) widths.set(run, width.asNumber());
    at += 3;
  }
  return widths;
}

/** An entry of a dict or an array, read through the reference it may stand at. */
function resolve(context: PDFContext, object: PDFObject): PDFObject {
  return object instanceof PDFRef ? context.lookup(object) ?? object : object;
}
