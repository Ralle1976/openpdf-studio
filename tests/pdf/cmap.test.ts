/**
 * The CMap of a composite font, read out of the file.
 *
 * A Type 0 font does not name its glyphs the way the simple fonts do: the
 * bytes of a string are codes, the CMap in /Encoding cuts them apart, and the
 * CID a code names finds its width in the /W array of the descendant font.
 * These tests read the reader itself - the cut of a string into codes, the
 * way a code becomes a CID, the widths a descendant font carries - so a page
 * whose words speak in CIDs is measured where the words really stand.
 */
import { PDFDocument, PDFName, PDFRawStream } from '@cantoo/pdf-lib';
import { describe, expect, it } from 'vitest';

import { IDENTITY_H, cidOf, codesOf, readCMap } from '../../src/pdf/cmap';
import { readWidths } from '../../src/pdf/cidWidths';
import { ContentStreamError } from '../../src/pdf/contentSyntax';

/** A CMap body, written as a stream the document carries. */
function cmapStream(doc: PDFDocument, body: string): PDFRawStream {
  return PDFRawStream.of(doc.context.obj({}), new TextEncoder().encode(body));
}

/** The PostScript wrapper every embedded CMap carries around its mappings. */
function wrapped(mappings: string): string {
  return [
    '/CIDInit /ProcSet findresource begin',
    '12 dict begin',
    'begincmap',
    mappings,
    'endcmap',
    'CMapName currentdict /CMap defineresource pop',
    'end',
    'end',
    '',
  ].join('\n');
}

/** A CMap whose codespace is the whole two-byte range, mapped through a cidrange. */
function rangedCmap(): string {
  return wrapped(
    [
      '1 begincodespacerange',
      '<0000> <FFFF>',
      'endcodespacerange',
      '1 begincidrange',
      '<0001> <0005> 100',
      'endcidrange',
    ].join('\n'),
  );
}

describe('the CMap of a composite font', () => {
  it('AT-X33 reads Identity-H by its name and cuts codes that are their own CIDs', async () => {
    const doc = await PDFDocument.create();
    const map = readCMap(doc.context, PDFName.of('Identity-H'));

    expect(map.identity).toBe(true);
    expect(map.wmode).toBe(0);
    const codes = Array.from(codesOf(Uint8Array.from([0x6a, 0x52, 0x5b, 0xc6]), map));
    expect(codes).toEqual([0x6a52, 0x5bc6]);
    expect(cidOf(map, 0x6a52)).toBe(0x6a52);
    expect(cidOf(IDENTITY_H, 0x5bc6)).toBe(0x5bc6);
  });

  it('AT-X33 counts a cidrange up from its base and leaves a foreign code at the CID 0', async () => {
    const doc = await PDFDocument.create();
    const map = readCMap(doc.context, cmapStream(doc, rangedCmap()));

    expect(map.wmode).toBe(0);
    expect(cidOf(map, 1)).toBe(100);
    expect(cidOf(map, 3)).toBe(102);
    expect(cidOf(map, 5)).toBe(104);
    // A code the range does not name is the CID 0, the way readers of the
    // format take it.
    expect(cidOf(map, 6)).toBe(0);
    expect(cidOf(map, 0)).toBe(0);
    const codes = Array.from(codesOf(Uint8Array.from([0x00, 0x03, 0x00, 0x01]), map));
    expect(codes).toEqual([3, 1]);
  });

  it('AT-X33 reads a cidchar the way it reads a range', async () => {
    const doc = await PDFDocument.create();
    const body = wrapped(
      [
        '1 begincodespacerange',
        '<0000> <FFFF>',
        'endcodespacerange',
        '2 begincidchar',
        '<0020> 7',
        '<0041> 9',
        'endcidchar',
      ].join('\n'),
    );
    const map = readCMap(doc.context, cmapStream(doc, body));

    expect(cidOf(map, 0x20)).toBe(7);
    expect(cidOf(map, 0x41)).toBe(9);
    expect(cidOf(map, 0x42)).toBe(0);
  });

  it('AT-X33 cuts a string on the longest codespace a place can begin', async () => {
    const doc = await PDFDocument.create();
    const body = wrapped(
      [
        '1 begincodespacerange',
        '<0000> <00FF>',
        '<00> <FF>',
        'endcodespacerange',
        '1 begincidrange',
        '<0000> <00FF> 10',
        'endcidrange',
      ].join('\n'),
    );
    const map = readCMap(doc.context, cmapStream(doc, body));

    // At a place both spaces could begin, the two-byte one wins.
    const mixed = Array.from(codesOf(Uint8Array.from([0x00, 0x41, 0x42]), map));
    expect(mixed).toEqual([0x41, 0x42]);
    // A place whose two bytes outrun the long space falls to the short one.
    const short = Array.from(codesOf(Uint8Array.from([0x41, 0x42]), map));
    expect(short).toEqual([0x41, 0x42]);
    expect(cidOf(map, 0x41)).toBe(10 + 0x41);
    expect(cidOf(map, 0x100)).toBe(0);
  });

  it('AT-X33 refuses a byte no codespace of the CMap names', () => {
    const bytes = Uint8Array.from([0x41]);
    // Identity-H cuts on two bytes; a single byte stands in no codespace.
    expect(() => Array.from(codesOf(bytes, IDENTITY_H))).toThrow(ContentStreamError);
  });

  it('AT-X36 reads the WMode a CMap writes into its body', async () => {
    const doc = await PDFDocument.create();
    const body = wrapped(
      [
        '1 begincodespacerange',
        '<0000> <FFFF>',
        'endcodespacerange',
        '1 begincidrange',
        '<0001> <0002> 5',
        'endcidrange',
        '/WMode 1 def',
      ].join('\n'),
    );
    const map = readCMap(doc.context, cmapStream(doc, body));

    expect(map.wmode).toBe(1);
  });

  it('AT-X33 takes the identity for the rest from a usecmap named in the body', async () => {
    const doc = await PDFDocument.create();
    const body = wrapped(
      [
        '1 begincodespacerange',
        '<0000> <FFFF>',
        'endcodespacerange',
        '1 begincidrange',
        '<0001> <0005> 100',
        'endcidrange',
        '/Identity-H usecmap',
      ].join('\n'),
    );
    const map = readCMap(doc.context, cmapStream(doc, body));

    expect(map.identity).toBe(true);
    // What the CMap maps itself stands before what it inherits.
    expect(cidOf(map, 3)).toBe(102);
    expect(cidOf(map, 0x41)).toBe(0x41);
  });

  it('AT-X33 inherits the spaces and the ranges of a UseCMap named in the dictionary', async () => {
    const doc = await PDFDocument.create();
    const parent = doc.context.register(cmapStream(doc, rangedCmap()));
    const child = PDFRawStream.of(
      doc.context.obj({ UseCMap: parent }),
      new TextEncoder().encode('/CMapName /Child def\n'),
    );
    const map = readCMap(doc.context, child);

    // The child names no codespace and no mapping of its own: it walks in the
    // footsteps of the CMap it inherits from.
    const codes = Array.from(codesOf(Uint8Array.from([0x00, 0x03]), map));
    expect(codes).toEqual([3]);
    expect(cidOf(map, 3)).toBe(102);
    expect(cidOf(map, 6)).toBe(0);
  });

  it('AT-X34 reads the widths of a /W array, a run of codes or a range at once', async () => {
    const doc = await PDFDocument.create();
    const context = doc.context;

    const runs = readWidths(context, context.obj([1, [1000, 1000], 4, [700]]));
    expect(runs.get(1)).toBe(1000);
    expect(runs.get(2)).toBe(1000);
    expect(runs.get(4)).toBe(700);
    expect(runs.get(3)).toBeUndefined();

    const range = readWidths(context, context.obj([3, 5, 500]));
    expect(range.get(3)).toBe(500);
    expect(range.get(4)).toBe(500);
    expect(range.get(5)).toBe(500);
    expect(range.get(6)).toBeUndefined();

    // Both forms in one array: the walk steps over the entries each form takes.
    const mixed = readWidths(context, context.obj([1, [1000], 4, 6, 700]));
    expect(mixed.get(1)).toBe(1000);
    expect(mixed.get(4)).toBe(700);
    expect(mixed.get(5)).toBe(700);
    expect(mixed.get(6)).toBe(700);
    expect(mixed.get(7)).toBeUndefined();
  });

  it('AT-X34 refuses a /W array it cannot read', async () => {
    const doc = await PDFDocument.create();
    const context = doc.context;

    // The array starts with no code at all.
    expect(() => readWidths(context, context.obj(['W', 1000]))).toThrow(ContentStreamError);
    // A code no font has: a fraction, or one beyond the format.
    expect(() => readWidths(context, context.obj([1.5, [1000]]))).toThrow(ContentStreamError);
    expect(() => readWidths(context, context.obj([0x10000, [1000]]))).toThrow(ContentStreamError);
    // A range that stops before its width stands.
    expect(() => readWidths(context, context.obj([2, 1]))).toThrow(ContentStreamError);
    // A range that ends before it begins.
    expect(() => readWidths(context, context.obj([5, 3, 100]))).toThrow(ContentStreamError);
  });
});

describe('a CMap stream the reader must not read forever (#161)', () => {
  const stray = (body: string, sign: string): string => `${body}\n${sign}`;

  it('AT-X107 reads the literal string every honest CMap carries, and maps its codes', async () => {
    const doc = await PDFDocument.create();
    // The system info of the CMap is a literal string in the stream: the
    // reader used to stand on its bracket for good.
    const body = rangedCmap().replace('begincmap', 'begincmap\n/CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> def');

    const map = readCMap(doc.context, cmapStream(doc, body));

    expect(cidOf(map, 3)).toBe(102);
    expect(cidOf(map, 6)).toBe(0);
  });

  it('AT-X107 reads a code written as a literal string', async () => {
    const doc = await PDFDocument.create();
    const body = wrapped(['1 begincodespacerange', '(\\000\\000) (\\377\\377)', 'endcodespacerange', '1 begincidrange', '(\\000\\001) (\\000\\005) 100', 'endcidrange'].join('\n'));

    const map = readCMap(doc.context, cmapStream(doc, body));

    expect(cidOf(map, 2)).toBe(101);
  });

  it('AT-X107 refuses a bracket that opens a string the stream never closes', async () => {
    const doc = await PDFDocument.create();
    expect(() => readCMap(doc.context, cmapStream(doc, stray(rangedCmap(), '(')))).toThrow(ContentStreamError);
  });

  it('AT-X107 refuses a closing bracket that stands alone, by its byte', async () => {
    const doc = await PDFDocument.create();
    const body = stray(rangedCmap(), ')');
    expect(() => readCMap(doc.context, cmapStream(doc, body))).toThrow(`a stray delimiter stands at byte ${body.length - 1} of the CMap`);
  });

  it('AT-X107 refuses a closing angle bracket that stands alone, by its byte', async () => {
    const doc = await PDFDocument.create();
    const body = stray(rangedCmap(), '>');
    expect(() => readCMap(doc.context, cmapStream(doc, body))).toThrow(`a stray delimiter stands at byte ${body.length - 1} of the CMap`);
  });

  it('AT-X108 refuses a CMap of more pieces than the reader walks through, before it walks to the end', async () => {
    const doc = await PDFDocument.create();
    const body = wrapped(['200000 begincidchar', ...Array.from({ length: 100_000 }, (_, index) => `<${(index + 1).toString(16).padStart(4, '0')}> 1`), 'endcidchar'].join('\n'));

    expect(() => readCMap(doc.context, cmapStream(doc, body))).toThrow('the CMap holds more pieces than the reader walks through');
  });

  it('AT-X108 refuses a CMap stream that decodes past the byte cap, without decoding it whole', async () => {
    const doc = await PDFDocument.create();
    const bomb = doc.context.flateStream(new TextEncoder().encode('/Registry (Adobe) def\n'.repeat(200_000)));

    expect(() => readCMap(doc.context, bomb)).toThrow('a CMap stream is longer than the reader decodes');
  });

  it('AT-X108 refuses a CMap stream no filter of the reader decodes, as a refusal and not as a filter error', async () => {
    const doc = await PDFDocument.create();
    const broken = PDFRawStream.of(doc.context.obj({ Filter: PDFName.of('FlateDecode') }), new TextEncoder().encode('not one byte of flate'));

    expect(() => readCMap(doc.context, broken)).toThrow(ContentStreamError);
  });
});
