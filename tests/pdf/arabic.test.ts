/**
 * The alphabet whose letters join.
 *
 * A letter of the Arabic alphabet takes another shape for every neighbour it
 * has, and the line runs from the right. These tests go through the export
 * the workbench really writes — the gate, the faces and the page — because a
 * word is only carried when the reader gets it back the way it was typed.
 */
import { PDFBool, PDFDocument, PDFName } from '@cantoo/pdf-lib';
import { describe, expect, it } from 'vitest';

import {
  actualText,
  burned,
  filledForm,
  flattenedForm,
  fontNames,
  marked,
  spokenText,
} from './inkSupport';
import { pageContent } from './support';

/** Where the glyphs of a page are set: the place of every text matrix a glyph follows. */
function glyphPlaces(content: string): { x: number; y: number }[] {
  const places: { x: number; y: number }[] = [];
  const pattern = /(-?[\d.]+) (-?[\d.]+) (-?[\d.]+) (-?[\d.]+) (-?[\d.]+) (-?[\d.]+) Tm\s+<[0-9A-F]+> Tj/g;
  for (const match of content.matchAll(pattern)) {
    places.push({ x: Number(match[5]), y: Number(match[6]) });
  }
  return places;
}

describe('the alphabet whose letters join', () => {
  it('AT-X58 a watermark of the Arabic alphabet is drawn and read back', async () => {
    const bytes = await marked({ text: 'وثيقة سرية' });
    const written = await PDFDocument.load(bytes);
    expect(fontNames(written).some((name) => name.includes('OpenPDFArabic'))).toBe(true);
    // The words stand in the file the engine reads, shaped and joined.
    expect(await spokenText(bytes)).toContain('وثيقة سرية');
  });

  it('AT-X59 a line of two alphabets is drawn with one face', async () => {
    const bytes = await burned('Unterschrift أحمد');
    const spoken = await spokenText(bytes);
    expect(spoken).toContain('Unterschrift');
    expect(spoken).toContain('أحمد');
    // The Arabic face carries the Latin signs as well, so one face draws the line.
    const written = await PDFDocument.load(bytes);
    expect(fontNames(written).some((name) => name.includes('OpenPDFArabic'))).toBe(true);
  });

  it('AT-X60 the typed line stands as the actual text of the drawing', async () => {
    const bytes = await burned('مُحَمَّد');
    expect(actualText(await PDFDocument.load(bytes), 0)).toBe('مُحَمَّد');
  });

  it('AT-X61 an Arabic form value keeps its value and asks the reader to draw it', async () => {
    const bytes = await filledForm({ 'invoice.recipient': 'أحمد' });
    const written = await PDFDocument.load(bytes);
    expect(written.getForm().getTextField('invoice.recipient').getText()).toBe('أحمد');
    // The look of a widget is one run of glyphs; a shaped line is not one run,
    // so the form asks the reader to draw the value rather than lie about it.
    expect(
      written.getForm().acroForm.dict.lookupMaybe(PDFName.of('NeedAppearances'), PDFBool),
    ).toBe(PDFBool.True);
  });

  it('AT-X62 a value of the form is baked into its page when the form is flattened', async () => {
    const { bytes, losses } = await flattenedForm({ 'invoice.recipient': 'أحمد' });

    const written = await PDFDocument.load(bytes);
    // The export has no field left: the value is part of the page, as ink is.
    expect(written.getForm().getFields()).toHaveLength(0);
    expect(losses).toEqual([]);
    // The words stand in the file the engine reads, shaped and with the face that joins.
    expect(await spokenText(bytes)).toContain('أحمد');
    expect(fontNames(written).some((name) => name.includes('OpenPDFArabic'))).toBe(true);
  });

  it('AT-X65 the baked line stands inside its widget and starts from its right', async () => {
    const { bytes } = await flattenedForm({ 'invoice.recipient': 'أحمد' });
    const written = await PDFDocument.load(bytes);
    const content = pageContent(written, 0);

    // The field was placed at 72..272 × 700..720. pdf-lib grows a widget that
    // has a border by half of it, so the widget is half a point larger on every
    // side: every glyph is set inside the box the field was placed in.
    const places = glyphPlaces(content);
    expect(places.length).toBeGreaterThan(0);
    for (const { x, y } of places) {
      expect(x).toBeGreaterThanOrEqual(72);
      expect(x).toBeLessThanOrEqual(272);
      expect(y).toBeGreaterThanOrEqual(700);
      expect(y).toBeLessThanOrEqual(720);
    }
    // The line runs from the right: its first glyphs stand at the right end of the widget.
    expect(Math.max(...places.map((place) => place.x))).toBeGreaterThan(250);
    // And it is cut off at its widget, not drawn over the page.
    expect(content).toMatch(/71\.5 699\.5 201 21 re\s+W\s+n/);
  });
});
