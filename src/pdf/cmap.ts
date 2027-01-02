/**
 * The CMap of a composite font.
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
 *
 * The words of a stream are read by ./cmapParse, the widths of the descendant
 * font by ./cidWidths.
 */
import { PDFName, PDFStream } from '@cantoo/pdf-lib';
import type { PDFContext, PDFDict, PDFObject } from '@cantoo/pdf-lib';

import { ContentStreamError } from './contentSyntax';
import { bytesOf, collectCMap, resolveOf } from './cmapParse';

/** How deep the chain of a UseCMap is followed before the CMap is refused. */
const MAX_USE_CMAP_DEPTH = 5;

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
export interface CidRange {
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
  const own = collectCMap(bytesOf(encoding));
  const inherited = useCMapOf(encoding.dict);
  if (!inherited) return finish(own.map, null);
  const parent = readCMap(context, resolveOf(context, inherited), depth + 1);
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

/**
 * The UseCMap a CMap stream names in its dictionary.
 *
 * The body of a CMap can name it too, with `usecmap`; the dictionary form
 * is read here. A CMap that carries none inherits nothing.
 */
function useCMapOf(dict: PDFDict): PDFObject | null {
  return dict.get(PDFName.of('UseCMap')) ?? null;
}
