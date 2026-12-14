/**
 * The places the words of a line stand at, when the cut walks a page.
 *
 * A line written as consecutive text-showing runs moves the text matrix by
 * the advance of every run (ISO 32000-1, 9.4.4); a form XObject shows its
 * text with the text state of the page that draws it. A cut that measured
 * the runs at one origin, or a form at size zero, left words under a black
 * box while reporting success. These are the fixtures of the veto's C14/C15:
 * red first, and the cut repairs them without touching the words beside the
 * box.
 */
import { PDFDocument, PDFName, PDFRawStream, StandardFonts } from '@cantoo/pdf-lib';
import { describe, expect, it } from 'vitest';

import { cutRedactedText } from '../../src/pdf/redact';
import { loadPdf } from '../../src/pdf/document';
import { openDocument } from '../engine';
import { decodedFile } from './objectModel';

/** A one-page document whose line is written the way a producer wrote it. */
async function pageWithLine(content: string): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Courier);
  const page = doc.addPage([595, 842]);
  page.node.set(PDFName.of('Contents'), doc.context.stream(content));
  const resources = page.node.Resources()!;
  resources.set(PDFName.of('Font'), doc.context.obj({ F1: font.ref }));
  return doc.save();
}

/** A one-page document whose words stand in a form that has no font of its own. */
async function pageWithInheritedForm(withOwnFont: boolean): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Courier);
  const page = doc.addPage([595, 842]);
  const context = doc.context;
  const text = withOwnFont
    ? 'BT /F1 12 Tf 1 0 0 1 10 20 Tm (SECRET) Tj ET'
    : 'BT 1 0 0 1 10 20 Tm (SECRET) Tj ET';
  const form = PDFRawStream.of(
    context.obj({
      Type: 'XObject',
      Subtype: 'Form',
      BBox: [0, 0, 200, 100],
      Resources: withOwnFont ? { Font: { F1: font.ref } } : {},
    }),
    new TextEncoder().encode(text),
  );
  const resources = page.node.Resources()!;
  resources.set(PDFName.of('XObject'), context.obj({ Fm0: context.register(form) }));
  resources.set(PDFName.of('Font'), doc.context.obj({ F1: font.ref }));
  page.node.set(PDFName.of('Contents'), context.stream('BT /F1 12 Tf ET q /Fm0 Do Q\n'));
  return doc.save();
}

/** The words of the page after the cut, read out of the rewritten file. */
async function wordsAfter(
  bytes: Uint8Array,
  box: { x: number; y: number; width: number; height: number },
): Promise<string> {
  const source = await loadPdf(bytes);
  const page = source.getPages()[0]!;
  cutRedactedText(page, [box]);
  const written = await source.save();
  return decodedFile(written);
}

/**
 * One item of the text layer: its string, the corner it starts at, and how
 * far its glyphs run.
 */
interface Placed {
  str: string;
  x: number;
  y: number;
  width: number;
}

/** The page with the box cut out of it, saved. */
async function cutFile(
  bytes: Uint8Array,
  box: { x: number; y: number; width: number; height: number },
): Promise<Uint8Array> {
  const source = await loadPdf(bytes);
  cutRedactedText(source.getPages()[0]!, [box]);
  return source.save();
}

/**
 * The words of the page as the engine reads them back, with their places.
 *
 * The place is measured, not read out of the stream: a word that the cut left
 * in the file and moved under the box is as good as gone to the eye, and the
 * box beside it covers words nobody wanted to take. Courier moves 0.6 em per
 * glyph, 7.2 at the size of 12 the lines are written with.
 */
async function wordsAt(bytes: Uint8Array): Promise<Placed[]> {
  const viewer = await openDocument(bytes);
  try {
    const page = await viewer.getPage(1);
    const content = await page.getTextContent();
    const items = content.items as { str: string; transform: number[]; width: number }[];
    const round = (value: number): number => Math.round(value * 1000) / 1000;
    return items
      .filter((item) => item.str.trim())
      .map((item) => ({
        str: item.str,
        x: round(item.transform[4]!),
        y: round(item.transform[5]!),
        width: round(item.width),
      }));
  } finally {
    await viewer.loadingTask.destroy();
  }
}

/** The words of a page with the place each starts at. */
const places = (words: Placed[]): Pick<Placed, 'str' | 'x' | 'y'>[] =>
  words.map(({ str, x, y }) => ({ str, x, y }));

describe('the written page keeps the words beside the box where they stood (AT-P2-B19)', () => {
  it('a cut Tj run leaves the runs after it at their places', async () => {
    // The runs stand at 10, 31.6 and 53.2. A cut that only emptied the first
    // string would pull the other two back by its advance, under the box.
    const line = 'BT /F1 12 Tf 10 700 Td (AAA) Tj (BBB) Tj (CCC) Tj ET';
    const box = { x: 12, y: 696, width: 18, height: 15 };
    const after = await wordsAt(await cutFile(await pageWithLine(line), box));
    expect(after).toEqual([{ str: 'BBBCCC', x: 31.6, y: 700, width: 43.2 }]);
  });

  it('a cut string of a TJ array leaves the strings after it at their places', async () => {
    // The box lies inside the glyphs of the second string, 31.6..53.2.
    const line = 'BT /F1 12 Tf 10 700 Td [(AAA) (BBB) (CCC)] TJ ET';
    const box = { x: 40, y: 696, width: 10, height: 15 };
    const after = await wordsAt(await cutFile(await pageWithLine(line), box));
    expect(after).toEqual([
      { str: 'AAA', x: 10, y: 700, width: 21.6 },
      { str: 'CCC', x: 53.2, y: 700, width: 21.6 },
    ]);
  });

  it('a cut run measured with a spacing and a scale leaves the next run at its place', async () => {
    // Half the width and 2 of character spacing move each glyph by 4.6: the
    // spacing is scaled like the glyph (ISO 32000-1, 9.4.4). AAA ends at 23.8.
    const line = 'BT /F1 12 Tf 10 700 Td 2 Tc 50 Tz (AAA) Tj (CCC) Tj ET';
    const box = { x: 11, y: 696, width: 11, height: 15 };
    const after = await wordsAt(await cutFile(await pageWithLine(line), box));
    expect(places(after)).toEqual([{ str: 'CCC', x: 23.8, y: 700 }]);
  });
});

describe('a lone kerning is read without the character spacing (AT-P2-B19)', () => {
  // 3 of character spacing part the glyphs of a run: 10.2 for each, 30.6 for
  // a run of three. The text layer of pdf.js gives a lone kerning the spacing
  // as well, as it would give a glyph: the cut takes the spacing away from the
  // kerning and gives it back after, and the run after it stands where the
  // page draws it.
  it('a cut string after a kerning leaves the strings around it at their places', async () => {
    // The kerning of -500 moves BBB on by 6: the strings stand at 10, 46.6
    // and 77.2. The number the cut writes follows another number, and stands
    // alone with it.
    const line = 'BT /F1 12 Tf 10 700 Td 3 Tc [(AAA) -500 (BBB) (CCC)] TJ ET';
    const box = { x: 52, y: 696, width: 24, height: 15 };
    const source = await pageWithLine(line);
    expect(await wordsAfter(source, box)).toContain('[(AAA) -500] TJ 0 Tc [-2550] TJ 3 Tc [(CCC)] TJ');
    const after = await wordsAt(await cutFile(source, box));
    expect(places(after)).toEqual([
      { str: 'A A A', x: 10, y: 700 },
      { str: 'C C C', x: 77.2, y: 700 },
    ]);
  });

  it('a cut string between kernings is a part of the array of its own', async () => {
    // Each kerning of -1500 moves the next string on by 18: the strings stand
    // at 10, 58.6 and 107.2.
    const line = 'BT /F1 12 Tf 10 700 Td 3 Tc [(AAA) -1500 (BBB) -1500 (CCC)] TJ ET';
    const box = { x: 60, y: 696, width: 36, height: 15 };
    const source = await pageWithLine(line);
    const words = await wordsAfter(source, box);
    expect(words).toContain('[(AAA) -1500] TJ 0 Tc [-2550 -1500] TJ 3 Tc [(CCC)] TJ');
    const after = await wordsAt(await cutFile(source, box));
    expect(places(after).filter((word) => word.str.startsWith('C'))).toEqual([
      { str: 'C C C', x: 107.2, y: 700 },
    ]);
  });
});

describe("the lines after a cut start where they started (AT-P2-B19)", () => {
  // The first line of each fixture stands at (10, 700) or, with a leading set
  // before the cut run, at (10, 680).
  const onFirstLine = { x: 12, y: 696, width: 18, height: 15 };
  const onLowerLine = { x: 12, y: 676, width: 18, height: 15 };

  it('a T* after a cut run begins its line at the line origin', async () => {
    const line = 'BT /F1 12 Tf 10 700 Td (AAA) Tj 20 TL (BBB) Tj T* (CCC) Tj ET';
    const after = await wordsAt(await cutFile(await pageWithLine(line), onFirstLine));
    expect(after).toEqual([
      { str: 'BBB', x: 31.6, y: 700, width: 21.6 },
      { str: 'CCC', x: 10, y: 680, width: 21.6 },
    ]);
  });

  it("a cut `'` operator keeps the new line it began", async () => {
    const line = "BT /F1 12 Tf 10 700 Td 20 TL (AAA) ' (CCC) Tj ET";
    const after = await wordsAt(await cutFile(await pageWithLine(line), onLowerLine));
    expect(places(after)).toEqual([{ str: 'CCC', x: 31.6, y: 680 }]);
  });

  it('a cut `"` operator keeps its new line and its spacings', async () => {
    // Each glyph moves by 7.2 and 3 of character spacing: 30.6 for the run.
    const line = 'BT /F1 12 Tf 10 700 Td 20 TL 2 3 (AAA) " (CCC) Tj ET';
    const after = await wordsAt(await cutFile(await pageWithLine(line), onLowerLine));
    expect(places(after)).toEqual([{ str: 'C C C', x: 40.6, y: 680 }]);
  });
});

describe('the cut places consecutive runs where they stand (AT-P2-B19)', () => {
  it('a box over the last of three Tj runs takes only it', async () => {
    // The line starts at x 10; the runs stand at 10, 31.6 and 53.2. The box
    // lies inside the glyphs of the third run, past the tail of the second.
    const bytes = await pageWithLine('BT /F1 12 Tf 10 700 Td (AAA) Tj (BBB) Tj (CCC) Tj ET');
    const box = { x: 60, y: 696, width: 13, height: 15 };
    const words = await wordsAfter(bytes, box);
    expect(words).not.toContain('CCC');
    expect(words).toContain('AAA');
    expect(words).toContain('BBB');
  });

  it('a box over the first of three Tj runs leaves the public words beside it', async () => {
    const bytes = await pageWithLine('BT /F1 12 Tf 10 700 Td (AAA) Tj (BBB) Tj (CCC) Tj ET');
    const box = { x: 12, y: 696, width: 18, height: 15 };
    const words = await wordsAfter(bytes, box);
    expect(words).not.toContain('AAA');
    expect(words).toContain('BBB');
    expect(words).toContain('CCC');
  });

  it('a narrow box over a later item of a TJ array finds it at its true place', async () => {
    // The line starts at x 10; the kerning of -1500/1000 em pulls the
    // second item to 49.6, past the band of the first. The box lies over
    // its first glyphs and ends before 55.6, where the drifted walk would
    // place the item, one tail of 0.5 em too far right (C16).
    const bytes = await pageWithLine('BT /F1 12 Tf 10 700 Td [(AAA) -1500 (BBB)] TJ ET');
    const box = { x: 50, y: 696, width: 4, height: 15 };
    const words = await wordsAfter(bytes, box);
    expect(words).not.toContain('BBB');
    expect(words).toContain('AAA');
  });
});

describe('the cut reads a form with the text state of its page (AT-P2-B20)', () => {
  it('a form without a Tf of its own is cut where the page placed its words', async () => {
    const bytes = await pageWithInheritedForm(false);
    // The form shows SECRET at (10, 20), drawn at the page origin.
    const box = { x: 20, y: 16, width: 30, height: 10 };
    const words = await wordsAfter(bytes, box);
    expect(words).not.toContain('SECRET');
  });

  it('a form with a Tf of its own is still cut (the control)', async () => {
    const bytes = await pageWithInheritedForm(true);
    const box = { x: 20, y: 16, width: 30, height: 10 };
    const words = await wordsAfter(bytes, box);
    expect(words).not.toContain('SECRET');
  });
});

describe('the tail stays on the band and leaves the positions (AT-P2-B19/C16)', () => {
  it('a box that reaches into a run takes no word of the run before it', async () => {
    // The glyphs of BBB stand at 31.6..53.2; the box starts past the band of
    // AAA and stops inside the glyphs of BBB.
    const bytes = await pageWithLine('BT /F1 12 Tf 10 700 Td (AAA) Tj (BBB) Tj ET');
    const box = { x: 38, y: 696, width: 14, height: 15 };
    const words = await wordsAfter(bytes, box);
    expect(words).not.toContain('BBB');
    expect(words).toContain('AAA');
  });
});
