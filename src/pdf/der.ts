/**
 * A reader of DER, the encoding of the signatures of a PDF.
 *
 * A signature of a PDF carries a PKCS#7 structure and X.509 certificates, both
 * in DER. This reader walks the elements of that encoding. It reads the
 * definite lengths of DER and refuses every other form — an indefinite length,
 * a cut element, a length that runs past the end — so the bytes of a file
 * never make the inspection read where the file has nothing.
 *
 * This module is pure: no React, no DOM, no engine of the browser.
 */

/** An element of DER: a tag, the place of its content and its length. */
export interface DerElement {
  /** 0 universal, 1 application, 2 context, 3 private. */
  readonly tagClass: number;
  readonly constructed: boolean;
  readonly tag: number;
  /** The place of the first byte of the element. */
  readonly start: number;
  /** The place of the first byte of the content. */
  readonly content: number;
  /** The length of the content. */
  readonly length: number;
}

/** The universal tags the signatures name. */
export const DER = {
  integer: 2,
  bitString: 3,
  octetString: 4,
  oid: 6,
  utf8String: 12,
  sequence: 16,
  set: 17,
  printableString: 19,
  t61String: 20,
  ia5String: 22,
  utcTime: 23,
  generalizedTime: 24,
  visibleString: 26,
  universalString: 28,
  bmpString: 30,
} as const;

const CONTEXT_CLASS = 2;

/** The bytes of a string of one byte a character; a long string is read in parts. */
export function derLatin(content: Uint8Array): string {
  let text = '';
  for (let index = 0; index < content.length; index += 4096) {
    text += String.fromCharCode(...content.subarray(index, index + 4096));
  }
  return text;
}

/**
 * The element that stands at `start`, or null where the bytes there are not
 * one element of DER.
 */
export function readDer(bytes: Uint8Array, start = 0, end = bytes.length): DerElement | null {
  let at = start;
  if (at >= end) return null;
  const first = bytes[at++]!;
  // A tag number of 31 goes on in the bytes that follow; no element of a
  // signature carries one, so the number is left at 31.
  if ((first & 0x1f) === 0x1f) {
    let more = true;
    while (more) {
      if (at >= end) return null;
      more = (bytes[at++]! & 0x80) !== 0;
    }
  }
  if (at >= end) return null;
  let length = bytes[at++]!;
  if (length === 0x80) return null;
  if ((length & 0x80) !== 0) {
    const count = length & 0x7f;
    if (count === 0 || count > 6 || at + count > end) return null;
    length = 0;
    for (let index = 0; index < count; index += 1) length = length * 256 + bytes[at++]!;
  }
  if (length > end - at) return null;
  return {
    tagClass: first >> 6,
    constructed: (first & 0x20) !== 0,
    tag: first & 0x1f,
    start,
    content: at,
    length,
  };
}

/** The content of an element. */
export function derBytes(bytes: Uint8Array, element: DerElement): Uint8Array {
  return bytes.subarray(element.content, element.content + element.length);
}

/** The element with its identifier and its length: what a signature over it signs, and what a key is imported from. */
export function derWhole(bytes: Uint8Array, element: DerElement): Uint8Array {
  return bytes.subarray(element.start, element.content + element.length);
}

/**
 * The elements a constructed element holds, in their order; null where the
 * element is primitive or holds bytes that are not elements of DER.
 */
export function derChildren(bytes: Uint8Array, element: DerElement): DerElement[] | null {
  if (!element.constructed) return null;
  const end = element.content + element.length;
  const found: DerElement[] = [];
  let at = element.content;
  while (at < end) {
    const child = readDer(bytes, at, end);
    if (!child) return null;
    found.push(child);
    at = child.content + child.length;
  }
  return found;
}

/** The universal elements of a constructed element; a tagged element ends them. */
export function derUniversal(bytes: Uint8Array, element: DerElement): DerElement[] {
  const children = derChildren(bytes, element) ?? [];
  return children.filter((child) => child.tagClass === 0);
}

/** The first element of a context class and a tag, as the schemas mark their optional fields. */
export function derTagged(children: readonly DerElement[], tag: number): DerElement | undefined {
  return children.find((child) => child.tagClass === CONTEXT_CLASS && child.tag === tag);
}

/** Whether an element is a universal one of a tag. */
export function derIs(element: DerElement | undefined, tag: number): element is DerElement {
  return element !== undefined && element.tagClass === 0 && element.tag === tag;
}

/**
 * The number of an integer up to 2^53, or null beyond; the integers beyond a
 * double keep their bytes.
 */
export function derNumber(bytes: Uint8Array, element: DerElement | undefined): number | null {
  if (!derIs(element, DER.integer)) return null;
  const content = derBytes(bytes, element);
  if (content.length === 0 || (content[0]! & 0x80) !== 0) return null;
  let value = 0;
  for (const byte of content) value = value * 256 + byte;
  return Number.isSafeInteger(value) ? value : null;
}

/** The object identifier of an element, in dots; null where the bytes name none. */
export function derOid(bytes: Uint8Array, element: DerElement | undefined): string | null {
  if (!derIs(element, DER.oid)) return null;
  const content = derBytes(bytes, element);
  const last = content[content.length - 1];
  if (content.length === 0 || last === undefined || (last & 0x80) !== 0) return null;
  const arcs: number[] = [];
  let value = 0;
  for (const byte of content) {
    value = value * 128 + (byte & 0x7f);
    if ((byte & 0x80) !== 0) continue;
    if (arcs.length === 0) {
      const root = Math.min(Math.trunc(value / 40), 2);
      arcs.push(root, value - (root === 2 ? 80 : root * 40));
    } else arcs.push(value);
    value = 0;
  }
  return arcs.join('.');
}

/** The bytes of a bit string; null where a bit of its last byte is unused. */
export function derBits(bytes: Uint8Array, element: DerElement | undefined): Uint8Array | null {
  if (!derIs(element, DER.bitString) || element.length === 0) return null;
  const unused = bytes[element.content] ?? 1;
  if (unused !== 0) return null;
  return bytes.subarray(element.content + 1, element.content + element.length);
}

/** The text of an element that holds a string; an unknown encoding gives an empty text. */
export function derText(bytes: Uint8Array, element: DerElement | undefined): string {
  if (!element || element.constructed || element.tagClass !== 0) return '';
  const content = derBytes(bytes, element);
  switch (element.tag) {
    case DER.printableString:
    case DER.ia5String:
    case DER.visibleString:
    case DER.t61String:
      return derLatin(content);
    case DER.utf8String:
      return new TextDecoder().decode(content);
    case DER.bmpString: {
      let text = '';
      for (let index = 0; index + 1 < content.length; index += 2) {
        text += String.fromCharCode(content[index]! * 256 + content[index + 1]!);
      }
      return text;
    }
    case DER.universalString: {
      // A code point no character has - beyond the format, or between the halves of a pair - is the replacement sign.
      let text = '';
      for (let index = 0; index + 3 < content.length; index += 4) {
        const point =
          ((content[index]! * 256 + content[index + 1]!) * 256 + content[index + 2]!) * 256 + content[index + 3]!;
        text += point <= 0x10ffff && (point < 0xd800 || point > 0xdfff) ? String.fromCodePoint(point) : '\ufffd';
      }
      return text;
    }
    default:
      return '';
  }
}

/**
 * The time of a certificate or a time stamp as `YYYY-MM-DD HH:MM:SS` in UTC;
 * null where the element names no time of DER.
 */
export function derTime(bytes: Uint8Array, element: DerElement | undefined): string | null {
  if (!element || element.constructed || element.tagClass !== 0) return null;
  const text = derLatin(derBytes(bytes, element));
  const utc = element.tag === DER.utcTime;
  const match = utc
    ? /^(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})?Z$/.exec(text)
    : element.tag === DER.generalizedTime
      ? /^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})?(?:\.\d+)?Z$/.exec(text)
      : null;
  if (!match) return null;
  const year = Number(match[1]) + (utc && Number(match[1]) < 50 ? 2000 : utc ? 1900 : 0);
  return `${String(year).padStart(4, '0')}-${match[2]}-${match[3]} ${match[4]}:${match[5]}:${match[6] ?? '00'}`;
}
