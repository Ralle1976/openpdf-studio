/**
 * The writer of the alphabet whose letters join.
 *
 * A letter of the Arabic alphabet takes another shape for every neighbour it
 * has, and the line runs from the right. No face draws such a line sign by
 * sign: the export shapes it first and sets every glyph where the shaping
 * says. These tests go through the face the export embeds and through the
 * engine of the reader, because a word is only carried when the reader gets
 * it back the way it was typed.
 */
import { PDFDocument } from '@cantoo/pdf-lib';
import { describe, expect, it } from 'vitest';

import { type Shaper } from '../../src/pdf/shaped';
import { drawShaped, shapedWidth } from '../../src/pdf/shapedInk';
import { embedUnicodeFont } from '../../src/pdf/unicodeFont';
import { openDocument } from '../engine';
import { pageContent, pageOpacities } from './support';

/** Where and how a line is drawn. */
const INK = { x: 72, y: 750, size: 12, angle: 0, color: [0, 0, 0] as const, opacity: 1 };

/** A new document that carries the face of the Arabic alphabet, and its shaper. */
async function carryingArabic(): Promise<{ document: PDFDocument; shaper: Shaper }> {
  const document = await PDFDocument.create();
  const faces = await embedUnicodeFont(document, [{ family: 'arabic', weight: 'regular' }]);
  const shaper = faces.face('arabic', 'regular')?.shaper;
  if (!shaper) throw new Error('The face of the Arabic alphabet carries no shaper.');
  return { document, shaper };
}

/**
 * Draws every line on a row of its own and reads the page back with the
 * engine of the reader: one spoken string per row.
 */
async function spoken(lines: readonly string[], ink: Partial<typeof INK> = {}): Promise<string[]> {
  const { document, shaper } = await carryingArabic();
  const page = document.addPage([595, 842]);
  for (const [index, line] of lines.entries()) {
    drawShaped(page, shaper, line, { ...INK, ...ink, y: 750 - index * 30 });
  }
  const reader = await openDocument(await document.save());
  const content = await (await reader.getPage(1)).getTextContent();
  const rows: string[] = [];
  let row = '';
  for (const item of content.items) {
    if (!('str' in item)) continue;
    row += item.str;
    if (item.hasEOL) {
      rows.push(row);
      row = '';
    }
  }
  return row ? [...rows, row] : rows;
}

/** The actual texts a page carries, decoded. */
function actualTexts(document: PDFDocument, index: number): string[] {
  return [...pageContent(document, index).matchAll(/ActualText <([0-9A-F]+)>/g)].map((match) => {
    // UTF-16 of the signs, behind the byte-order mark.
    const hex = match[1]!;
    return String.fromCharCode(...(hex.match(/.{4}/g) ?? []).slice(1).map((unit) => parseInt(unit, 16)));
  });
}

/**
 * A line in the order the standard of Unicode keeps the marks of a letter.
 *
 * A reader speaks the marks of a word in their canonical order, not in the
 * order a hand typed them: a shadda typed before its fatha comes back after
 * it, and the word still reads the same.
 */
const canonical = (line: string): string => line.normalize('NFC');

describe('the shaping of a line', () => {
  it('gives every glyph a code and a place from the left', async () => {
    const { shaper } = await carryingArabic();
    const shaped = shaper.encode('مرحبا', 'rtl');
    expect(shaped.codes).toHaveLength(5);
    const fromTheLeft = shaped.origins.map((origin) => origin.x);
    expect([...fromTheLeft].sort((a, b) => a - b)).toEqual(fromTheLeft);
    // The face gives the word an advance of 1976 units in 1000.
    expect(shaped.width).toBeCloseTo(1.976, 6);
  });

  it('draws a letter in the shape its neighbours ask for', async () => {
    const { shaper } = await carryingArabic();
    const alone = shaper.encode('ب', 'rtl').codes[0];
    const joined = shaper.encode('بب', 'rtl').codes;
    // From the left: the letter that ends the word, then the one that opens it.
    expect(joined).toHaveLength(2);
    expect(joined[0]).not.toBe(alone);
    expect(joined[1]).not.toBe(alone);
    expect(joined[0]).not.toBe(joined[1]);
  });

  it('keeps two letters apart at the sign that forbids joining, and draws nothing for it', async () => {
    const { shaper } = await carryingArabic();
    const alone = shaper.encode('ب', 'rtl').codes[0];
    const apart = shaper.encode('ا\u200cب', 'rtl').codes;
    expect(apart).toHaveLength(2);
    expect(apart[0]).toBe(alone);
  });

  it('joins two letters at the sign that asks for it', async () => {
    const { shaper } = await carryingArabic();
    const alone = shaper.encode('ب', 'rtl').codes[0];
    const joined = shaper.encode('ب\u200dب', 'rtl').codes;
    expect(joined).toHaveLength(2);
    expect(joined[0]).not.toBe(alone);
    expect(joined[1]).not.toBe(alone);
  });

  it('keeps a mark the face has no anchor for at the place the face gives it', async () => {
    const { shaper } = await carryingArabic();
    // A kasra under a letter the face has no anchor for: the face of the tree
    // answers for its marks itself and keeps an anchorless mark on the line.
    const shaped = shaper.encode('\u0674\u0650', 'rtl');
    expect(shaped.codes).toHaveLength(2);
    expect(shaped.origins[0]!.y).toBe(0);
  });

  it('measures a line with the glyphs it draws', async () => {
    const { shaper } = await carryingArabic();
    expect(shapedWidth(shaper, 'مرحبا', 12)).toBeCloseTo(23.712, 9);
  });
});

describe('the words a reader gets back', () => {
  it('speaks a line of the Arabic alphabet the way it was typed', async () => {
    const lines = ['مرحبا', 'السلام عليكم', 'نسخة 2026 من 3', 'عدد ١٢٣', 'صفحة 12 من 30'];
    expect(await spoken(lines)).toEqual(lines);
  });

  it('keeps two letters of one glyph, and the marks, with their word', async () => {
    const lines = ['لا', 'إلا', 'مُحَمَّد', 'مُسْتَشْفًى', 'شُكْرًا'];
    expect((await spoken(lines)).map(canonical)).toEqual(lines.map(canonical));
  });

  it('speaks a piece of the Arabic alphabet inside a Latin line as it was typed', async () => {
    // The engine of the reader takes a line for a line read from the right
    // when nearly a third of its signs belong to the alphabet that joins, and
    // speaks it backwards. Every piece of a Latin line is written on its own,
    // so that the engine reads every one in its own direction.
    const lines = ['Unterschrift: أحمد محمد', 'Signed by أحمد محمد on 2026-05-01', 'a b ١٢٣ c'];
    expect(await spoken(lines)).toEqual(lines);
  });

  it('speaks a Latin line with a word of the Arabic alphabet the way it stands on the page', async () => {
    // A number that follows the word stands before it on the page, the way
    // every browser shows the typed line.
    expect(await spoken(['Page 1 من 3'])).toEqual(['Page 1 3 من']);
  });

  it('keeps the typed line for a reader that honours the actual text', async () => {
    const { document, shaper } = await carryingArabic();
    const page = document.addPage();
    drawShaped(page, shaper, 'نسخة 2026 من 3', INK);
    drawShaped(page, shaper, 'Unterschrift: أحمد محمد', { ...INK, y: 700 });
    const written = await PDFDocument.load(await document.save());
    const texts = actualTexts(written, 0);
    // A line read from the right is one span; a Latin line one span per piece.
    expect(texts[0]).toBe('نسخة 2026 من 3');
    expect(texts.slice(1).join('')).toBe('Unterschrift: أحمد محمد');
  });

  it('draws a line turned and see-through like any other', async () => {
    expect((await spoken(['مُحَمَّد'], { angle: 45, opacity: 0.5 })).map(canonical)).toEqual([
      canonical('مُحَمَّد'),
    ]);
    const { document, shaper } = await carryingArabic();
    const page = document.addPage();
    drawShaped(page, shaper, 'مُحَمَّد', { ...INK, angle: 45, opacity: 0.5 });
    const written = await PDFDocument.load(await document.save());
    expect(pageOpacities(written, 0)).toEqual([0.5]);
  });
});
